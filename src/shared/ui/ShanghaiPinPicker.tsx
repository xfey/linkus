import { useRef } from 'react';
import type { PointerEvent } from 'react';
import { Plus, X } from 'lucide-react';
import type { GeoPoint } from '../../../shared/contracts';
import { nearestShanghaiPlace } from '../../../shared/contracts/shanghai';
import { mutationKey } from '../api/client';
import { ShanghaiMapCanvas } from './ShanghaiMapCanvas';
import { localProjection } from './shanghai-geometry';
import styles from './shanghai-map.module.css';

export interface PinStep { id: string; name: string; coordinate: GeoPoint; nameEdited: boolean }
export function newPin(coordinate: GeoPoint): PinStep {
  return { id: mutationKey(), coordinate, name: nearestShanghaiPlace(coordinate).name.replace(' / ', '·'), nameEdited: false };
}
// A fixed viewport keeps the ground still while dragging. Check-in can later fit the saved route.
const projection = localProjection([{ lng: 121.415, lat: 31.173 }, { lng: 121.515, lat: 31.269 }], 360, 240, 16);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export function ShanghaiPinPicker({ steps, onChange, route, disabled = false }: {
  steps: PinStep[]; onChange: (steps: PinStep[]) => void; route: boolean; disabled?: boolean;
}) {
  const selected = useRef(steps[0]?.id);
  // Parent changes rerender both the names and the selected pin without a second source of coordinates.
  const active = steps.findIndex(step => step.id === selected.current);
  const selectedIndex = active < 0 ? 0 : active;
  const drag = useRef<{ pointer: number; index: number | null; x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  const select = (index: number) => { selected.current = steps[index]!.id; onChange([...steps]); };
  const move = (index: number, coordinate: GeoPoint) => {
    selected.current = steps[index]!.id;
    onChange(steps.map((step, i) => i !== index ? step : { ...step, coordinate,
      name: step.nameEdited ? step.name : nearestShanghaiPlace(coordinate).name.replace(' / ', '·') }));
  };
  const position = (event: PointerEvent<SVGSVGElement>) => {
    const matrix = event.currentTarget.getScreenCTM();
    return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : { x: 180, y: 120 };
  };
  const location = (event: PointerEvent<SVGSVGElement>, dx = 0, dy = 0) => {
    const p = position(event);
    const coordinate = projection.unproject(clamp(p.x - dx, 24, 336), clamp(p.y - dy, 54, 216));
    return { lng: Number(coordinate.lng.toFixed(6)), lat: Number(coordinate.lat.toFixed(6)) };
  };
  const add = (coordinate?: GeoPoint) => {
    if (disabled || steps.length >= 4) return;
    const last = projection.project(steps.at(-1)!.coordinate);
    const pin = newPin(coordinate ?? projection.unproject(clamp(last.x + (last.x > 240 ? -55 : 55), 32, 328), clamp(last.y + (last.y > 155 ? -45 : 45), 54, 208)));
    selected.current = pin.id; onChange([...steps, pin]);
  };
  const nodes = steps.map(step => projection.project(step.coordinate));
  return <div className={styles.picker}>
    <ShanghaiMapCanvas projection={projection} districts className={styles.pickerMap} role="group" aria-label={route ? '拖动编号大头钉选择路线' : '拖动大头钉选择地点'} data-testid="shanghai-pin-picker"
      onPointerDown={event => {
        if (disabled || !event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        const pin = (event.target as Element).closest('[data-pin-index]');
        const index = pin ? Number(pin.getAttribute('data-pin-index')) : null;
        const p = position(event), node = index === null ? p : nodes[index]!;
        drag.current = { pointer: event.pointerId, index, x: event.clientX, y: event.clientY, dx: p.x - node.x, dy: p.y - node.y, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
        if (index !== null) select(index);
      }}
      onPointerMove={event => {
        const current = drag.current;
        if (!current || current.pointer !== event.pointerId) return;
        if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > 3) current.moved = true;
        if (current.index !== null && current.moved) move(current.index, location(event, current.dx, current.dy));
      }}
      onPointerUp={event => {
        const current = drag.current;
        if (!current || current.pointer !== event.pointerId) return;
        if (current.index === null && !current.moved) { if (route) add(location(event)); else move(0, location(event)); }
        drag.current = null;
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
      {route && <polyline points={nodes.map(p => `${p.x},${p.y}`).join(' ')} className={styles.route} />}
      {nodes.map((p, index) => <g key={steps[index]!.id} transform={`translate(${p.x} ${p.y})`} data-pin-index={index}
        data-lng={steps[index]!.coordinate.lng} data-lat={steps[index]!.coordinate.lat}
        className={styles.pin} data-selected={index === selectedIndex} role="button" tabIndex={disabled ? -1 : 0}
        aria-label={`${index + 1} ${steps[index]!.name}`} aria-pressed={index === selectedIndex} aria-disabled={disabled}
        onFocus={() => select(index)} onKeyDown={event => {
          if (disabled) return;
          const offsets: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] };
          const offset = offsets[event.key];
          if (offset) { event.preventDefault(); move(index, projection.unproject(clamp(p.x + offset[0], 24, 336), clamp(p.y + offset[1], 54, 216))); }
          else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(index); }
        }}>
        <circle cy="-16" r="26" fill="transparent" />
        <ellipse className={styles.pinShadow} cy="3" rx="10" ry="3" />
        <g className={styles.pinShape}><path d="M0 0C-5-8-17-15-17-27a17 17 0 0 1 34 0C17-15 5-8 0 0Z" />
          <text y="-22" textAnchor="middle">{route ? index + 1 : '•'}</text></g>
      </g>)}
    </ShanghaiMapCanvas>
    <div className={styles.stationNames}>{steps.map((step, index) => <div key={step.id} className={styles.stationRow} data-selected={index === selectedIndex}>
      <label><span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
        <input aria-label={route ? `第 ${index + 1} 站名称` : '地点名称'} value={step.name} maxLength={24} required disabled={disabled}
          onFocus={() => select(index)} onChange={event => onChange(steps.map((s, i) => i === index ? { ...s, name: event.target.value, nameEdited: true } : s))} />
      </label>
      {route && <button type="button" className="icon-button" aria-label={`删除第 ${index + 1} 站`} disabled={disabled || steps.length <= 2}
        onClick={() => onChange(steps.filter(s => s.id !== step.id))}><X size={15} /></button>}
    </div>)}</div>
    {route && steps.length < 4 && <button type="button" className={styles.addStation} onClick={() => add()} disabled={disabled}><Plus size={15} />加一站</button>}
  </div>;
}
