import type { ReactNode } from 'react';
import { Compass } from 'lucide-react';
import styles from './primitives.module.css';

export function EmptyState({ title, description, icon = <Compass size={28} />, action }: { title: string; description?: string; icon?: ReactNode; action?: ReactNode }) {
  return <div className={styles.empty} role="status">
    <span className={styles.emptyIcon} aria-hidden="true">{icon}</span>
    <p>{title}</p>{description && <p className="meta">{description}</p>}{action && <div className={styles.emptyAction}>{action}</div>}
  </div>;
}
