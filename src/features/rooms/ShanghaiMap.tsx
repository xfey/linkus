import type { GeoPoint, TaskStep } from '../../../shared/contracts';
import styles from './rooms.module.css';

// Hand-simplified central Shanghai geography in WGS84. The map is a local
// orientation sketch, never a tile service or a claimed walking navigation path.
const rivers: { width: number; points: [number, number][] }[] = [
  { width: 62, points: [[121.414, 31.246], [121.428, 31.251], [121.439, 31.247], [121.447, 31.241], [121.453, 31.240], [121.459, 31.242], [121.466, 31.244], [121.474, 31.246], [121.480, 31.245], [121.486, 31.242], [121.488, 31.241]] },
  { width: 480, points: [[121.463, 31.157], [121.470, 31.172], [121.486, 31.187], [121.498, 31.198], [121.506, 31.213], [121.504, 31.225], [121.492, 31.237], [121.489, 31.246], [121.501, 31.257], [121.523, 31.267]] },
];
const roads: [number, number][][] = [
  [[121.437, 31.244], [121.450, 31.246], [121.463, 31.248], [121.478, 31.249], [121.488, 31.246]],
  [[121.447, 31.237], [121.459, 31.239], [121.472, 31.241], [121.482, 31.243], [121.487, 31.242]],
  [[121.467, 31.234], [121.472, 31.243], [121.478, 31.253]],
  [[121.477, 31.232], [121.479, 31.239], [121.483, 31.247], [121.487, 31.253]],
  [[121.488, 31.231], [121.485, 31.238], [121.485, 31.246], [121.486, 31.254]],
  [[121.423, 31.209], [121.430, 31.211], [121.439, 31.213], [121.448, 31.216]],
  [[121.421, 31.205], [121.432, 31.207], [121.445, 31.211], [121.458, 31.215]],
  [[121.429, 31.201], [121.431, 31.207], [121.434, 31.212], [121.436, 31.220]],
  [[121.439, 31.202], [121.441, 31.210], [121.443, 31.217], [121.446, 31.227]],
  [[121.424, 31.214], [121.434, 31.217], [121.444, 31.220], [121.455, 31.224]],
  [[121.454, 31.163], [121.458, 31.175], [121.468, 31.185], [121.481, 31.195]],
  [[121.449, 31.175], [121.459, 31.179], [121.471, 31.184]],
  [[121.457, 31.191], [121.466, 31.195], [121.481, 31.200]],
];

export function localProjection(points: readonly GeoPoint[], width = 360, height = 240) {
  const centerLat = points.reduce((sum, point) => sum + point.lat, 0) / Math.max(points.length, 1);
  const longitudeScale = Math.cos(centerLat * Math.PI / 180) * 111_320;
  const raw = ({ lng, lat }: GeoPoint) => ({ x: lng * longitudeScale, y: -lat * 111_320 });
  const coordinates = points.map(raw);
  const xs = coordinates.map(p => p.x), ys = coordinates.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((width - 88) / Math.max(maxX - minX, 750), (height - 88) / Math.max(maxY - minY, 500));
  return {
    scale,
    project(point: GeoPoint) { const p = raw(point); return { x: width / 2 + (p.x - (minX + maxX) / 2) * scale, y: height / 2 + (p.y - (minY + maxY) / 2) * scale }; },
  };
}

export function ShanghaiMap({ steps, selected, completed, onSelect, landmark = false }: {
  steps: readonly TaskStep[]; selected: number; completed: ReadonlySet<number | null>; onSelect: (index: number) => void; landmark?: boolean;
}) {
  const { project, scale } = localProjection(steps.map(step => step.coordinate));
  const line = (points: readonly [number, number][]) => points.map(([lng, lat]) => { const p = project({ lng, lat }); return `${p.x},${p.y}`; }).join(' ');
  const nodes = steps.map(step => project(step.coordinate));
  return <svg viewBox="0 0 360 240" className={styles.localMap} role="group" aria-label={landmark ? '上海打卡地点地图' : '上海任务路线地图'} data-testid="shanghai-map">
    <title>{landmark ? steps[0]?.name : '沿着小路，去下一站'}</title>
    <rect width="360" height="240" className={styles.mapGround} />
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {roads.map((points, i) => <polyline key={i} points={line(points)} className={styles.mapRoad} strokeWidth={Math.max(4, 18 * scale)} />)}
      {rivers.map((river, i) => <polyline key={i} points={line(river.points)} className={styles.mapRiver} strokeWidth={Math.max(14, river.width * scale)} />)}
      {!landmark && <><polyline points={nodes.map(p => `${p.x},${p.y}`).join(' ')} className={styles.mapRouteHalo} /><polyline points={nodes.map(p => `${p.x},${p.y}`).join(' ')} className={styles.mapRoute} /></>}
    </g>
    <g className={styles.mapNorth} aria-hidden="true"><path d="M334 33v-14m-4 5 4-5 4 5" /><text x="334" y="47">北</text></g>
    {nodes.map((p, i) => <g key={steps[i]!.id} transform={`translate(${p.x} ${p.y})`} className={styles.mapNode} data-selected={selected === i} data-completed={completed.has(i)} role="button" tabIndex={0} aria-label={`${i + 1} ${steps[i]!.name}${completed.has(i) ? '，已打卡' : ''}`} aria-pressed={selected === i} onClick={() => onSelect(i)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(i); } }}>
      <circle r="28" fill="transparent" />
      {selected === i && <circle r="26" className={styles.mapSelection} />}
      {landmark && <path d="M-12 10 0 29 12 10" className={styles.mapPinTail} />}
      <circle r="18" className={styles.mapMarker} />
      {completed.has(i) ? <path d="m-7 0 5 5 10-10" className={styles.mapCheck} /> : <text textAnchor="middle" dy=".35em">{landmark ? '•' : i + 1}</text>}
    </g>)}
  </svg>;
}
