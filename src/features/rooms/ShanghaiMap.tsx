import type { TaskStep } from '../../../shared/contracts';
import { ShanghaiMapView } from '../../shared/ui/ShanghaiMapView';

export function ShanghaiMap({ steps, selected, completed, onSelect }: {
  steps: readonly TaskStep[]; selected: number; completed: ReadonlySet<number | null>; onSelect: (index: number) => void; landmark?: boolean;
}) {
  return <ShanghaiMapView steps={steps} selected={selected} completed={completed} onSelect={onSelect} />;
}
