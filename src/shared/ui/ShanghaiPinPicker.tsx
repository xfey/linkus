import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { GeoPoint } from '../../../shared/contracts';
import { nearestShanghaiPlace } from '../../../shared/contracts/shanghai';
import { mutationKey } from '../api/client';
import { ShanghaiMapView } from './ShanghaiMapView';
import styles from './shanghai-map.module.css';

export interface PinStep { id: string; name: string; coordinate: GeoPoint; nameEdited: boolean }
export function newPin(coordinate: GeoPoint): PinStep {
  return { id: mutationKey(), coordinate, name: nearestShanghaiPlace(coordinate).name.replace(' / ', '·'), nameEdited: false };
}
export function ShanghaiPinPicker({ steps, onChange, route, disabled = false }: {
  steps: PinStep[]; onChange: (steps: PinStep[]) => void; route: boolean; disabled?: boolean;
}) {
  const [selected, setSelected] = useState(steps[0]?.id);
  const active = steps.findIndex(step => step.id === selected);
  const selectedIndex = active < 0 ? 0 : active;
  const select = (index: number) => setSelected(steps[index]?.id);
  const move = (index: number, coordinate: GeoPoint) => {
    select(index);
    onChange(steps.map((step, i) => i !== index ? step : { ...step, coordinate,
      name: step.nameEdited ? step.name : nearestShanghaiPlace(coordinate).name.replace(' / ', '·') }));
  };
  const add = (coordinate?: GeoPoint) => {
    if (disabled || steps.length >= 4) return;
    const last = steps.at(-1)!.coordinate;
    const pin = newPin(coordinate ?? { lng: last.lng + .004, lat: last.lat - .002 });
    setSelected(pin.id); onChange([...steps, pin]);
  };
  return <div className={styles.picker}>
    <ShanghaiMapView key={route ? 'route' : 'landmark'} mode="pick" steps={steps} selected={selectedIndex} disabled={disabled}
      onSelect={select} onMove={move} onMapClick={point => { if (route) add(point); else move(0, point); }} />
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
