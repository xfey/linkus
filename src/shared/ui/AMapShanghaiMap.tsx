import { useEffect, useRef, useState } from 'react';
import type { GeoPoint } from '../../../shared/contracts';
import { loadAMap, type AMapConfig, type AMapInstance, type AMapLngLat, type AMapMarker, type AMapPolyline, type AMapPosition, type AMapSDK } from './amap-loader';
import { gcj02ToWgs84, wgs84ToGcj02 } from './geo';
import { pinMarkup, type MapProps } from './map-pin';
import styles from './shanghai-map.module.css';

const position = (point: GeoPoint): AMapPosition => {
  const { lng, lat } = wgs84ToGcj02(point);
  return [lng, lat];
};
const coordinate = (point: AMapLngLat): GeoPoint => {
  const { lng, lat } = gcj02ToWgs84({ lng: point.getLng(), lat: point.getLat() });
  return { lng: Number(lng.toFixed(6)), lat: Number(lat.toFixed(6)) };
};

export function AMapShanghaiMap(props: MapProps & { config: AMapConfig; onUnavailable: () => void }) {
  const { steps, mode = 'checkin', selected = 0, completed, disabled = false, config, onUnavailable } = props;
  const element = useRef<HTMLDivElement>(null);
  const mapRef = useRef<AMapInstance | null>(null);
  const markers = useRef(new Map<string, { marker: AMapMarker; node: HTMLDivElement }>());
  const line = useRef<AMapPolyline | null>(null);
  const latest = useRef(props); latest.current = props;
  const fitted = useRef(false);
  const dragging = useRef<string | null>(null);
  const [instance, setInstance] = useState<{ map: AMapInstance; sdk: AMapSDK } | null>(null);
  const [tiles, setTiles] = useState<'loading' | 'ready'>('loading');

  useEffect(() => {
    let active = true;
    let map: AMapInstance | null = null;
    let resize: ResizeObserver | undefined;
    let attribution: MutationObserver | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fail = () => { if (active) onUnavailable(); };
    setTiles('loading');
    void loadAMap(config).then(sdk => {
      if (!active || !element.current) return;
      const readonly = mode === 'preview';
      map = new sdk.Map(element.current, {
        viewMode: '2D', mapStyle: config.style, zoom: latest.current.steps.length === 1 && mode !== 'pick' ? 16 : 14,
        center: position(latest.current.steps[0]?.coordinate ?? { lng: 121.435, lat: 31.211 }),
        zooms: [10, 19], resizeEnable: true, animateEnable: false, jogEnable: false,
        dragEnable: !readonly, zoomEnable: !readonly, doubleClickZoom: !readonly,
        scrollWheel: false, keyboardEnable: !readonly, touchZoom: !readonly, rotateEnable: false, pitchEnable: false,
      });
      // Some SDK instances leave their native credit empty after remounting.
      // Repair that same node; keep the native logo and avoid a second attribution.
      const restoreAttribution = () => {
        const credit = element.current?.querySelector('.amap-copyright');
        if (credit && !credit.textContent?.trim()) credit.textContent = `© ${new Date().getFullYear()} AutoNavi`;
      };
      attribution = new MutationObserver(restoreAttribution);
      attribution.observe(element.current, { childList: true, subtree: true, characterData: true });
      restoreAttribution();
      mapRef.current = map;
      timer = setTimeout(fail, 6000);
      map.on('complete', () => { if (active) { clearTimeout(timer); setTiles('ready'); } });
      map.on('error', fail);
      map.on('click', event => {
        if (mode === 'pick' && !latest.current.disabled) latest.current.onMapClick?.(coordinate(event.lnglat));
      });
      resize = new ResizeObserver(() => {
        if (!active || !map) return;
        try { map.resize(); } catch { fail(); }
      });
      resize.observe(element.current);
      setInstance({ map, sdk });
    }).catch(fail);
    return () => {
      active = false; clearTimeout(timer); resize?.disconnect(); attribution?.disconnect();
      markers.current.clear(); line.current = null; fitted.current = false; dragging.current = null;
      mapRef.current = null;
      try { map?.destroy(); } catch { /* A failed SDK must not prevent the OSM fallback. */ }
    };
  }, [mode, config, onUnavailable]);

  useEffect(() => {
    if (!instance || instance.map !== mapRef.current) return;
    const { map, sdk } = instance;
    try {
      const points = steps.map(step => position(step.coordinate));
      // AMap rejects empty paths, including the single-landmark case.
      if (points.length > 1) {
        if (!line.current) {
          line.current = new sdk.Polyline({ path: points, strokeColor: '#91b6a1', strokeWeight: 3, strokeOpacity: .8,
            lineCap: 'round', lineJoin: 'round', bubble: false, zIndex: 40 });
          map.add(line.current);
        } else line.current.setPath(points);
      } else if (line.current) { map.remove(line.current); line.current = null; }
      for (const [id, { marker }] of markers.current) if (!steps.some(step => step.id === id)) { map.remove(marker); markers.current.delete(id); }
      steps.forEach((step, index) => {
        let entry = markers.current.get(step.id);
        if (!entry) {
          const node = document.createElement('div');
          const marker = new sdk.Marker({ position: points[index], content: node, anchor: 'top-left', offset: new sdk.Pixel(-22, -46),
            draggable: mode === 'pick' && !disabled, bubble: false });
          entry = { marker, node };
          markers.current.set(step.id, entry);
          map.add(marker);
          const currentIndex = () => latest.current.steps.findIndex(s => s.id === step.id);
          marker.on('click', () => {
            const index = currentIndex();
            if (mode !== 'preview' && index >= 0 && !latest.current.disabled) latest.current.onSelect?.(index);
          });
          marker.on('dragstart', () => { dragging.current = step.id; });
          marker.on('dragging', () => {
            const point = marker.getPosition();
            line.current?.setPath(latest.current.steps.map(s => s.id === step.id ? [point.getLng(), point.getLat()] : position(s.coordinate)));
          });
          marker.on('dragend', () => {
            dragging.current = null;
            const index = currentIndex();
            if (index >= 0 && !latest.current.disabled) latest.current.onMove?.(index, coordinate(marker.getPosition()));
          });
        }
        const { marker, node } = entry;
        if (dragging.current !== step.id) {
          marker.setPosition(points[index]!);
          const pin = pinMarkup(index, index === selected, Boolean(completed?.has(index)), steps.length === 1);
          node.className = pin.className; node.innerHTML = pin.html;
        }
        marker.setDraggable(mode === 'pick' && !disabled);
        marker.setzIndex(index === selected ? 1100 : 100);
        node.setAttribute('role', mode === 'preview' ? 'img' : 'button');
        node.setAttribute('aria-label', `${index + 1} ${step.name}${completed?.has(index) ? '，已打卡' : ''}`);
        node.setAttribute('aria-pressed', String(index === selected));
        node.dataset.completed = String(Boolean(completed?.has(index))); node.dataset.pinIndex = String(index);
        node.dataset.lng = String(step.coordinate.lng); node.dataset.lat = String(step.coordinate.lat);
        node.tabIndex = mode === 'preview' || disabled ? -1 : 0;
        node.onkeydown = event => {
          if (mode === 'preview' || disabled) return;
          if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); props.onSelect?.(index); }
          const offset = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key];
          if (mode === 'pick' && offset) {
            event.preventDefault(); event.stopPropagation();
            const point = map.lngLatToContainer(marker.getPosition());
            props.onMove?.(index, coordinate(map.containerToLngLat(new sdk.Pixel(point.getX() + offset[0]!, point.getY() + offset[1]!))));
          }
        };
      });
      if (!fitted.current && points.length) {
        if (points.length === 1) map.setZoomAndCenter(mode === 'pick' ? 14 : 16, points[0]!, true);
        else map.setFitView([...markers.current.values()].map(entry => entry.marker), true, [52, 30, 32, 32], 16);
        fitted.current = true;
      }
    } catch { onUnavailable(); }
  }, [instance, steps, selected, completed, mode, disabled, props, onUnavailable]);

  return <div className={styles.mapFrame} data-mode={mode} data-tiles={tiles} data-source="amap"
    data-testid={mode === 'pick' ? 'shanghai-pin-picker' : mode === 'preview' ? 'squad-map' : 'shanghai-map'}>
    <div ref={element} className={styles.map} role="group" aria-label={mode === 'pick' ? '拖动大头钉选择地点与路线' : '上海任务地图'} />
  </div>;
}
