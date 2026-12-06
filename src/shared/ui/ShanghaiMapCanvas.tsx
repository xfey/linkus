import type { SVGProps } from 'react';
import { SHANGHAI_PLACES } from '../../../shared/contracts/shanghai';
import { localProjection, rivers, roads } from './shanghai-geometry';
import styles from './shanghai-map.module.css';

export function ShanghaiMapCanvas({ projection, children, districts = false, ...props }: SVGProps<SVGSVGElement> & {
  projection: ReturnType<typeof localProjection>; districts?: boolean;
}) {
  const { project, scale } = projection;
  const line = (points: readonly [number, number][]) => points.map(([lng, lat]) => { const p = project({ lng, lat }); return `${p.x},${p.y}`; }).join(' ');
  return <svg viewBox="0 0 360 240" {...props}>
    <rect width="360" height="240" fill="#eeefeb" />
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {roads.map((points, i) => <polyline key={i} points={line(points)} stroke="#fff" strokeWidth={Math.max(3, 18 * scale)} />)}
      {rivers.map((river, i) => <polyline key={i} points={line(river.points)} stroke="#d9e2e3" strokeWidth={Math.max(i === 0 ? 4 : 12, river.width * scale)} />)}
    </g>
    {districts && <g className={styles.districts} aria-hidden="true">{SHANGHAI_PLACES.map(place => {
      const p = project(place.coordinate);
      return <text key={place.name} x={p.x} y={p.y + 17} textAnchor="middle">{place.name}</text>;
    })}</g>}
    <g className={styles.north} aria-hidden="true"><path d="M338 30v-12m-3 4 3-4 3 4" /><text x="338" y="44">北</text></g>
    {children}
  </svg>;
}
