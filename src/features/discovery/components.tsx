import { BookOpen, Camera, Clock3, Coffee, Earth, Footprints, Leaf, MapPin, Moon, Route, Store, Users, Wind } from 'lucide-react';
import type { Task } from '../../../shared/contracts';
import { PillButton } from '../../shared/ui';
import { errorText } from './discovery-data';
import styles from './discovery.module.css';

export const interestIcons = { Footprints, Camera, Store, BookOpen, Coffee, Leaf, Wind, Moon };

export function InlineError({ error, retry, busy = false }: { error: unknown; retry?: () => void; busy?: boolean }) {
  return <div className={styles.inlineError} role="alert">
    <p>{errorText(error)}</p>
    {retry && <PillButton variant="quiet" size="small" busy={busy} onClick={retry}>再试一次</PillButton>}
  </div>;
}

export function TaskMeta({ task, footprintCount, onFootprints }: { task: Task; footprintCount?: number; onFootprints?: () => void }) {
  const PlaceIcon = task.type === 'anywhere' ? Earth : task.type === 'route' ? Route : MapPin;
  const place = task.type === 'anywhere' ? '不限地点' : task.type === 'route' ? `${task.steps.length}站` : task.district ?? '单地标';
  const [min, max] = task.capacityRange;
  const people = min === max ? `${max}` : `${min}–${max}`;
  return <div className={styles.taskMeta} aria-label="任务信息">
    <span className={`${styles.metaItem} ${styles.metaPlace}`} title={task.type === 'route' ? `${task.district ?? ''} · 路线${task.steps.length}站` : place}>
      <PlaceIcon size={12} aria-hidden="true" /><span className="truncate">{place}</span>
    </span>
    <span className={styles.metaItem} aria-label={`${task.durationMin}分钟`}><Clock3 size={12} aria-hidden="true" />{task.durationMin}m</span>
    <span className={styles.metaItem} aria-label={`${people}人`}><Users size={12} aria-hidden="true" />{people}</span>
    {onFootprints && <button type="button" className={styles.footprintLink} onClick={onFootprints} aria-label={`查看${task.title}的任务足迹，${footprintCount ?? 0}份`}>
      <span aria-hidden="true">·</span><span>{footprintCount ?? 0} 份足迹</span><span aria-hidden="true">›</span>
    </button>}
  </div>;
}

export function LoadingCards({ compact = false }: { compact?: boolean }) {
  return <div className={styles.cardList} role="status" aria-label="正在载入">
    {[0, 1].map(key => <div key={key} aria-hidden="true" className={`${styles.skeleton} ${compact ? styles.compactSkeleton : styles.taskSkeleton}`}>
      {!compact && <div className={styles.skeletonCover} />}
      <div className={styles.skeletonLine} /><div className={styles.skeletonLine} />
    </div>)}
  </div>;
}
