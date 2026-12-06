// The small SDK surface used by this component; no loader/type package is needed.
export type AMapPosition = [number, number];
export interface AMapLngLat { getLng(): number; getLat(): number }
interface AMapPixel { getX(): number; getY(): number }
type MapEvent = { lnglat: AMapLngLat };
interface AMapEvents { on(name: string, listener: (event: MapEvent) => void): void }
export interface AMapMarker extends AMapEvents {
  getPosition(): AMapLngLat;
  setPosition(point: AMapPosition): void;
  setDraggable(draggable: boolean): void;
  setzIndex(index: number): void;
}
export interface AMapPolyline { setPath(points: AMapPosition[]): void }
export interface AMapInstance extends AMapEvents {
  add(overlays: AMapMarker | AMapPolyline): void;
  remove(overlay: AMapMarker | AMapPolyline): void;
  setFitView(overlays: AMapMarker[], immediately: boolean, padding: number[], maxZoom: number): void;
  setZoomAndCenter(zoom: number, center: AMapPosition, immediately?: boolean): void;
  lngLatToContainer(point: AMapLngLat): AMapPixel;
  containerToLngLat(point: AMapPixel): AMapLngLat;
  resize(): void;
  destroy(): void;
}
export interface AMapSDK {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => AMapInstance;
  Marker: new (options: Record<string, unknown>) => AMapMarker;
  Polyline: new (options: Record<string, unknown>) => AMapPolyline;
  Pixel: new (x: number, y: number) => AMapPixel;
}
declare global {
  interface Window {
    AMap?: AMapSDK;
    _AMapSecurityConfig?: { serviceHost: string };
  }
}
export type AMapConfig = { provider: 'amap'; key: string; serviceHost: string; style: string; hasSecurityProxy: boolean };
type MapConfig = AMapConfig | { provider: 'osm' };
let configPromise: Promise<MapConfig> | undefined;
let sdkPromise: Promise<AMapSDK> | undefined;

/** Lazy, shared by preview/check-in/picker, and never blocks the OSM fallback indefinitely. */
export function loadMapConfig(): Promise<MapConfig> {
  return configPromise ??= (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch('/api/map-config', { credentials: 'same-origin', signal: controller.signal });
      if (!response.ok) return { provider: 'osm' };
      const config: unknown = await response.json();
      if (typeof config !== 'object' || config === null || !('provider' in config) || config.provider !== 'amap'
        || !('key' in config) || typeof config.key !== 'string' || !config.key.trim()
        || !('serviceHost' in config) || config.serviceHost !== '/_AMapService') return { provider: 'osm' };
      return { provider: 'amap', key: config.key, serviceHost: config.serviceHost,
        style: 'style' in config && typeof config.style === 'string' && config.style ? config.style : 'amap://styles/whitesmoke',
        hasSecurityProxy: 'hasSecurityProxy' in config && config.hasSecurityProxy === true };
    } catch { return { provider: 'osm' }; }
    finally { clearTimeout(timer); }
  })();
}

export function loadAMap(config: AMapConfig): Promise<AMapSDK> {
  return sdkPromise ??= new Promise<AMapSDK>((resolve, reject) => {
    // Must precede inserting the SDK script. The secret never reaches this global.
    window._AMapSecurityConfig = { serviceHost: new URL(config.serviceHost, window.location.origin).toString() };
    const script = document.createElement('script');
    let settled = false;
    const finish = (sdk?: AMapSDK) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.onload = null; script.onerror = null;
      if (sdk) resolve(sdk);
      else { script.remove(); reject(new Error('AMap unavailable')); }
    };
    const timer = setTimeout(() => finish(), 6000);
    script.async = true;
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(config.key)}`;
    script.onload = () => finish(window.AMap);
    script.onerror = () => finish();
    document.head.append(script);
  });
}
