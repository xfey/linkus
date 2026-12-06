import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { GeoPoint } from '../../../shared/contracts';
import 'leaflet/dist/leaflet.css';
import styles from './shanghai-map.module.css';

type MapStep = { id: string; name: string; coordinate: GeoPoint };
type MapProps = {
  steps: readonly MapStep[];
  mode?: 'preview' | 'checkin' | 'pick';
  selected?: number;
  completed?: ReadonlySet<number | null>;
  disabled?: boolean;
  onSelect?: (index: number) => void;
  onMove?: (index: number, coordinate: GeoPoint) => void;
  onMapClick?: (coordinate: GeoPoint) => void;
};
const attribution = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
const cartoAttribution = `${attribution} · <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>`;
let retryCartoAt = 0;
const position = ({ lat, lng }: GeoPoint): L.LatLngTuple => [lat, lng];
const coordinate = ({ lat, lng }: L.LatLng): GeoPoint => ({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });

function pinIcon(index: number, selected: boolean, done: boolean, single: boolean) {
  const body = selected
    ? '<path d="M22 46C17 38 7 31 7 21a15 15 0 0 1 30 0c0 10-10 17-15 25Z" />'
    : '<circle cx="22" cy="46" r="15" />';
  const y = selected ? 22 : 47;
  return L.divIcon({ className: `${styles.marker} ${selected ? styles.selectedMarker : ''} ${done ? styles.doneMarker : ''}`,
    iconSize: [44, 56], iconAnchor: [22, 46],
    html: `<svg viewBox="0 0 44 56" aria-hidden="true">${body}${done ? `<path class="${styles.tick}" d="m16 ${y} 4 4 8-8" />` : `<text x="22" y="${y}" dominant-baseline="central" text-anchor="middle">${single ? '•' : index + 1}</text>`}</svg>` });
}

/** One WGS84 map for room previews, check-in and publishing; no routing/geocoding requests. */
export function ShanghaiMapView(props: MapProps) {
  const { steps, mode = 'checkin', selected = 0, completed, disabled = false } = props;
  const element = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const line = useRef<L.Polyline | null>(null);
  const latest = useRef(props); latest.current = props;
  const fitted = useRef(false);
  const dragging = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [tiles, setTiles] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [source, setSource] = useState('carto');

  useEffect(() => {
    if (!element.current) return;
    const readonly = mode === 'preview';
    const map = L.map(element.current, { zoomControl: false, attributionControl: true,
      dragging: !readonly, touchZoom: !readonly, doubleClickZoom: !readonly, scrollWheelZoom: false,
      boxZoom: false, keyboard: !readonly, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false,
      minZoom: 10, maxZoom: 19, maxBounds: [[30.6, 120.8], [31.9, 122.1]], maxBoundsViscosity: .9 });
    map.attributionControl.setPrefix(false);
    mapRef.current = map;
    let active = true, fallback = Date.now() < retryCartoAt, timer: ReturnType<typeof setTimeout>;
    let tileLayer: L.TileLayer;
    const load = (standard: boolean) => {
      let failed = false;
      const layer = L.tileLayer(standard ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png', {
        attribution: standard ? attribution : cartoAttribution, subdomains: 'abcd', maxZoom: 19,
        keepBuffer: 1, updateWhenIdle: true, referrerPolicy: 'strict-origin-when-cross-origin',
      });
      tileLayer = layer;
      const useFallback = () => {
        if (!active || tileLayer !== layer || fallback) return;
        fallback = true; retryCartoAt = Date.now() + 5 * 60_000;
        clearTimeout(timer);
        // Let Leaflet finish its current tile callback before detaching that layer.
        queueMicrotask(() => {
          if (!active || tileLayer !== layer) return;
          layer.remove(); setSource('osm'); setTiles('loading'); load(true);
        });
      };
      layer.on('loading', () => { if (active && tileLayer === layer) setTiles('loading'); });
      layer.on('load', () => { if (active && tileLayer === layer && (standard || !fallback)) { clearTimeout(timer); setTiles(failed ? 'unavailable' : 'ready'); } });
      // Carto can return a 256px API-key notice with HTTP 200 for an @2x URL.
      // A valid retina tile is 512px; never treat the notice as a usable basemap.
      if (!standard) layer.on('tileload', event => {
        if ((event.tile as HTMLImageElement).naturalWidth !== 512) useFallback();
      });
      layer.on('tileerror', () => {
        if (!active || tileLayer !== layer) return;
        failed = true;
        if (!fallback) useFallback(); else setTiles('unavailable');
      });
      layer.addTo(map);
    };
    setSource(fallback ? 'osm' : 'carto'); setTiles('loading');
    load(fallback);
    timer = setTimeout(() => {
      if (active && tileLayer.isLoading() && !fallback) {
        fallback = true; retryCartoAt = Date.now() + 5 * 60_000;
        tileLayer.remove(); setSource('osm'); setTiles('loading'); load(true);
      }
    }, 10_000);
    map.on('click', event => { if (mode === 'pick' && !latest.current.disabled) latest.current.onMapClick?.(coordinate(event.latlng)); });
    const resize = new ResizeObserver(() => { map.invalidateSize({ pan: false }); });
    resize.observe(element.current);
    setReady(true);
    return () => {
      active = false; clearTimeout(timer); resize.disconnect();
      markers.current.clear(); line.current = null; fitted.current = false;
      map.remove(); mapRef.current = null;
    };
  }, [mode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !steps.length) return;
    const points = steps.map(step => position(step.coordinate));
    if (!fitted.current) {
      if (points.length === 1) map.setView(points[0]!, mode === 'pick' ? 14 : 16);
      else map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [32, 52], paddingBottomRight: [32, 30], maxZoom: 16, animate: false });
      fitted.current = true;
    }
    if (!line.current) line.current = L.polyline([], { color: 'var(--color-map-route)', weight: 3, opacity: .8, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
    line.current.setLatLngs(points.length > 1 ? points : []);
    for (const [id, marker] of markers.current) if (!steps.some(step => step.id === id)) { marker.remove(); markers.current.delete(id); }
    steps.forEach((step, index) => {
      let marker = markers.current.get(step.id);
      if (!marker) {
        marker = L.marker(position(step.coordinate), { icon: pinIcon(index, index === selected, Boolean(completed?.has(index)), steps.length === 1),
          draggable: mode === 'pick' && !disabled, keyboard: mode !== 'preview', autoPan: mode === 'pick', bubblingMouseEvents: false }).addTo(map);
        markers.current.set(step.id, marker);
        const currentIndex = () => latest.current.steps.findIndex(s => s.id === step.id);
        marker.on('click', () => { if (!latest.current.disabled) latest.current.onSelect?.(currentIndex()); });
        marker.on('dragstart', () => { dragging.current = step.id; });
        marker.on('drag', () => {
          line.current?.setLatLngs(latest.current.steps.map(s => position(s.id === step.id ? coordinate(marker!.getLatLng()) : s.coordinate)));
        });
        marker.on('dragend', () => {
          dragging.current = null;
          const index = currentIndex();
          if (index >= 0 && !latest.current.disabled) latest.current.onMove?.(index, coordinate(marker!.getLatLng()));
        });
      }
      if (dragging.current !== step.id) {
        marker.setLatLng(position(step.coordinate));
        marker.setIcon(pinIcon(index, index === selected, Boolean(completed?.has(index)), steps.length === 1));
      }
      if (mode === 'pick' && !disabled) marker.dragging?.enable(); else marker.dragging?.disable();
      marker.setZIndexOffset(index === selected ? 1000 : 0);
      const node = marker.getElement();
      if (node) {
        node.setAttribute('role', mode === 'preview' ? 'img' : 'button');
        node.setAttribute('aria-label', `${index + 1} ${step.name}${completed?.has(index) ? '，已打卡' : ''}`);
        node.setAttribute('aria-pressed', String(index === selected));
        node.dataset.completed = String(Boolean(completed?.has(index))); node.dataset.pinIndex = String(index); node.dataset.lng = String(step.coordinate.lng); node.dataset.lat = String(step.coordinate.lat);
        node.tabIndex = mode === 'preview' || disabled ? -1 : 0;
        node.onkeydown = event => {
          if (disabled) return;
          if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); props.onSelect?.(index); }
          const offset = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key];
          if (mode === 'pick' && offset) {
            event.preventDefault(); event.stopPropagation();
            const point = map.latLngToContainerPoint(marker!.getLatLng()).add(L.point(offset[0]!, offset[1]!));
            props.onMove?.(index, coordinate(map.containerPointToLatLng(point)));
          }
        };
      }
    });
  }, [ready, steps, selected, completed, mode, disabled, props]);

  return <div className={styles.mapFrame} data-mode={mode} data-tiles={tiles} data-source={source} data-testid={mode === 'pick' ? 'shanghai-pin-picker' : mode === 'preview' ? 'squad-map' : 'shanghai-map'}>
    <div ref={element} className={styles.map} role="group" aria-label={mode === 'pick' ? '拖动大头钉选择地点与路线' : '上海任务地图'} />
    {tiles === 'unavailable' && <span className={styles.mapNotice}>底图暂未载入</span>}
  </div>;
}
