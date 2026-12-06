import type { TaskStep } from '../../../shared/contracts';
import styles from './rooms.module.css';

import { localProjection } from '../../shared/ui/shanghai-geometry';
import { ShanghaiMapCanvas } from '../../shared/ui/ShanghaiMapCanvas';
export { localProjection } from '../../shared/ui/shanghai-geometry';

export function ShanghaiMap({ steps, selected, completed, onSelect, landmark = false }: {
  steps: readonly TaskStep[]; selected: number; completed: ReadonlySet<number | null>; onSelect: (index: number) => void; landmark?: boolean;
}) {
  const projection = localProjection(steps.map(step => step.coordinate));
  const { project } = projection;
  const nodes = steps.map(step => project(step.coordinate));
  const labels = stationLabels(nodes, steps.map(step => step.name));
  return <ShanghaiMapCanvas projection={projection} className={styles.localMap} role="group" aria-label={landmark ? '上海打卡地点地图' : '上海任务路线地图'} data-testid="shanghai-map">
    <title>{landmark ? steps[0]?.name : '沿着小路，去下一站'}</title>
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {!landmark && <><polyline points={nodes.map(p => `${p.x},${p.y}`).join(' ')} className={styles.mapRouteHalo} /><polyline points={nodes.map(p => `${p.x},${p.y}`).join(' ')} className={styles.mapRoute} /></>}
    </g>
    {nodes.map((p, i) => <g key={steps[i]!.id} transform={`translate(${p.x} ${p.y})`} className={styles.mapNode} data-selected={selected === i} data-completed={completed.has(i)} role="button" tabIndex={0} aria-label={`${i + 1} ${steps[i]!.name}${completed.has(i) ? '，已打卡' : ''}`} aria-pressed={selected === i} onClick={() => onSelect(i)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(i); } }}>
      <circle r="28" fill="transparent" />
      {selected === i && <circle r="26" className={styles.mapSelection} />}
      {landmark && <path d="M-12 10 0 29 12 10" className={styles.mapPinTail} />}
      <circle r="18" className={styles.mapMarker} />
      {completed.has(i) ? <path d="m-7 0 5 5 10-10" className={styles.mapCheck} /> : <text textAnchor="middle" dy=".35em">{landmark ? '•' : i + 1}</text>}
    </g>)}
    <g className={styles.mapLabels} aria-hidden="true">{labels.map((label, i) => <text key={steps[i]!.id} x={label.x} y={label.y} textAnchor="middle">{label.text}</text>)}</g>
  </ShanghaiMapCanvas>;
}

// Place short names around markers, scoring candidates against every pin and label.
function stationLabels(nodes: { x: number; y: number }[], names: string[]) {
  const boxes: { x: number; y: number; width: number; height: number }[] = [];
  return nodes.map((point, index) => {
    const name = names[index]!.replace(/(?:对面河岸|沿线|北口|街边)$/, '');
    const text = name.length > 7 ? `${name.slice(0, 6)}…` : name;
    const width = text.length * 10 + 8;
    const candidates = [[0, 40], [0, -32], [width / 2 + 28, 4], [-width / 2 - 28, 4], [0, 58], [0, -50]];
    const options = candidates.map(([dx = 0, dy = 0]) => {
      const x = Math.max(width / 2 + 8, Math.min(352 - width / 2, point.x + dx));
      const y = Math.max(16, Math.min(228, point.y + dy));
      const box = { x: x - width / 2, y: y - 11, width, height: 15 };
      const collisions = nodes.filter(p => p.x + 23 > box.x && p.x - 23 < box.x + width && p.y + 25 > box.y && p.y - 25 < box.y + 15).length
        + boxes.filter(b => b.x < box.x + width && b.x + b.width > box.x && b.y < box.y + 15 && b.y + b.height > box.y).length;
      return { x, y, text, box, collisions };
    });
    options.sort((a, b) => a.collisions - b.collisions);
    const best = options[0]!; boxes.push(best.box); return best;
  });
}
