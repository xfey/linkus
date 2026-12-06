import type { GeoPoint } from '../../../shared/contracts';
import styles from './shanghai-map.module.css';

type MapStep = { id: string; name: string; coordinate: GeoPoint };
export type MapProps = {
  steps: readonly MapStep[];
  mode?: 'preview' | 'checkin' | 'pick';
  selected?: number;
  completed?: ReadonlySet<number | null>;
  disabled?: boolean;
  onSelect?: (index: number) => void;
  onMove?: (index: number, coordinate: GeoPoint) => void;
  onMapClick?: (coordinate: GeoPoint) => void;
};

/** Only fixed markup and numeric indices go into SVG; names always use DOM attributes. */
export function pinMarkup(index: number, selected: boolean, done: boolean, single: boolean) {
  const body = selected
    ? '<path d="M22 46C17 38 7 31 7 21a15 15 0 0 1 30 0c0 10-10 17-15 25Z" />'
    : '<circle cx="22" cy="46" r="15" />';
  const y = selected ? 22 : 47;
  return { className: `${styles.marker} ${selected ? styles.selectedMarker : ''} ${done ? styles.doneMarker : ''}`,
    html: `<svg viewBox="0 0 44 56" aria-hidden="true">${body}${done ? `<path class="${styles.tick}" d="m16 ${y} 4 4 8-8" />` : `<text x="22" y="${y}" dominant-baseline="central" text-anchor="middle">${single ? '•' : index + 1}</text>`}</svg>` };
}
