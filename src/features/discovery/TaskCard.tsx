import { useState } from 'react';
import type { TaskDiscoveryDTO } from '../../../shared/contracts';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { Avatar, PillButton } from '../../shared/ui';
import { TaskMeta } from './components';
import styles from './discovery.module.css';

export function TaskCard({ item, eager = false }: { item: TaskDiscoveryDTO; eager?: boolean }) {
  const { openSquad } = useOverlays();
  const { task, activity } = item;
  const [imageFailed, setImageFailed] = useState(false);
  return <article className={styles.taskCard} data-testid="discovery-task-card">
    <button type="button" className={styles.cover} aria-label={`参加：${task.title}`} onClick={() => openSquad(task.id)}>
      {!imageFailed && <img src={task.coverImage} alt="" loading={eager ? 'eager' : 'lazy'} onError={() => setImageFailed(true)} />}
    </button>
    <div className={styles.taskContent}>
      <h2>{task.title}</h2>
      <div className={styles.taskFooter} data-testid="task-footer">
        <div className={styles.footerInfo} data-testid="task-footer-info">
          <div className={styles.squadStatus}>
            {activity.recruitingRoomCount > 0 ? <>
              {activity.nextRoom && <span className={styles.tickerAvatars} aria-hidden="true">{activity.nextRoom.members.slice(0, 2).map(({ user }) => <Avatar key={user.id} user={user} size={18} />)}</span>}
              <span aria-hidden="true">·</span><span>{activity.recruitingRoomCount} 个小队组队中</span>
            </> : <span className={styles.noSquad}>暂无组队</span>}
          </div>
          <TaskMeta task={task} />
        </div>
        <PillButton variant="tinted" size="small" onClick={() => openSquad(task.id)}>参加</PillButton>
      </div>
    </div>
  </article>;
}
