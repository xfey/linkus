import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import type { TaskDiscoveryDTO } from '../../../shared/contracts';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { Avatar, PillButton } from '../../shared/ui';
import { TaskMeta } from './components';
import { relativeCompletion } from './discovery-data';
import styles from './discovery.module.css';

function ActivityTicker({ item }: { item: TaskDiscoveryDTO }) {
  const { openFootprints, openSquad } = useOverlays();
  const { task, activity } = item;
  const reduce = useReducedMotion();
  const ticker = useRef<HTMLDivElement>(null);
  const inView = useInView(ticker);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const entries: { kind: 'squad' | 'footprints'; text: string }[] = [];
  if (activity.recruitingRoomCount > 0) entries.push({ kind: 'squad', text: `${activity.recruitingRoomCount} 个小队组队中${activity.nextRoom ? ` · 差 ${activity.nextRoom.seatsLeft} 人` : ''}` });
  if (activity.footprintCount > 0) {
    const last = activity.latestCompletion;
    entries.push({ kind: 'footprints', text: `${last ? `@${last.user.nickname} ${relativeCompletion(last.completedAt)}完成 · ` : ''}${activity.footprintCount} 份足迹 ›` });
  }
  if (!entries.length) entries.push({ kind: 'squad', text: '还没有人开房，做第一个发起人' });
  const currentIndex = index % entries.length;
  const current = entries[currentIndex]!;

  useEffect(() => {
    if (entries.length < 2 || reduce || !inView || paused) return;
    const interval = window.setInterval(() => {
      if (!document.hidden && !ticker.current?.contains(document.activeElement)) setIndex(value => value + 1);
    }, 5200);
    return () => window.clearInterval(interval);
  }, [entries.length, reduce, inView, paused]);

  return <div ref={ticker} className={styles.ticker} data-kind={current.kind}
    onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
    onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
    {entries.length > 1 && <span className={styles.tickerDots} aria-hidden="true">{entries.map((entry, i) => <i key={entry.kind} data-active={i === currentIndex} />)}</span>}
    <button type="button" className={styles.tickerButton} title={current.text} aria-label={current.text}
      onClick={() => current.kind === 'footprints' ? openFootprints(task.id) : openSquad(task.id)}>
      <AnimatePresence mode="wait" initial={false}><motion.span key={current.kind} className={styles.tickerText}
        initial={{ opacity: reduce ? 1 : 0, y: reduce ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: reduce ? 1 : 0, y: reduce ? 0 : -8 }} transition={{ duration: reduce ? 0 : .3 }}>
        {current.kind === 'squad' && activity.nextRoom && <span className={styles.tickerAvatars} aria-hidden="true">{activity.nextRoom.members.slice(0, 2).map(({ user }) => <Avatar key={user.id} user={user} size={18} />)}</span>}
        {current.kind === 'squad' && activity.recruitingRoomCount > 0 && <i className={styles.statusDot} aria-hidden="true" />}<span className="truncate">{current.text}</span>
      </motion.span></AnimatePresence>
    </button>
  </div>;
}

export function TaskCard({ item, eager = false }: { item: TaskDiscoveryDTO; eager?: boolean }) {
  const { openSquad, openFootprints } = useOverlays();
  const { task, activity } = item;
  const [imageFailed, setImageFailed] = useState(false);
  return <article className={styles.taskCard} data-testid="discovery-task-card">
    <button type="button" className={styles.cover} aria-label={`去组队：${task.title}`} onClick={() => openSquad(task.id)}>
      {!imageFailed && <img src={task.coverImage} alt="" loading={eager ? 'eager' : 'lazy'} onError={() => setImageFailed(true)} />}
      <div className={styles.coverWords}><h2>{task.title}</h2><p>{task.hook}</p></div>
    </button>
    <div className={styles.taskFooter} data-testid="task-footer">
      <div className={styles.footerInfo} data-testid="task-footer-info">
        <ActivityTicker item={item} />
        <TaskMeta task={task} footprintCount={activity.footprintCount} onFootprints={() => openFootprints(task.id)} />
      </div>
      <PillButton size="small" onClick={() => openSquad(task.id)}>去组队</PillButton>
    </div>
  </article>;
}
