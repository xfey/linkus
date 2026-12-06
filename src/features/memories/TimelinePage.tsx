import { useState } from 'react';
import { motion } from 'motion/react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { heroIds, routes } from '../../shared/navigation/routes';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { useSession } from '../../shared/session/SessionProvider';
import { Avatar, BottomSheet, LiquidGlass, PillButton, springs } from '../../shared/ui';
import { formatDate } from '../../shared/utils/format';
import { timelineGroups, useTicket } from './data';
import { LoadingNote, RequestError } from './components';
import styles from './memories.module.css';

export function TimelinePage() {
  const { roomId = '' } = useParams();
  const location = useLocation();
  // A different ticket must not inherit the previous ticket's image preview.
  return <Timeline key={`${roomId}-${location.key}`} roomId={roomId} />;
}

function Timeline({ roomId }: { roomId: string }) {
  const query = useTicket(roomId);
  const { user } = useSession();
  const { openUser, openSquad } = useOverlays();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  const showJoin = from === 'footprints' || from === 'profile';
  const [preview, setPreview] = useState<{ images: string[]; index: number; author: string } | null>(null);
  const ticket = query.data;
  const groups = ticket ? timelineGroups(ticket) : [];
  const multipleDays = new Set(groups.map(group => group.date)).size > 1;
  const back = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else if (from === 'completion') navigate(routes.settlement(roomId), { replace: true, state: { ticket } });
    else if (from === 'chat') navigate(routes.room(roomId), { replace: true });
    else navigate(from === 'mine' ? routes.me : routes.discover, { replace: true });
  };
  return <section className={`${styles.timelinePage} ${showJoin ? styles.withJoin : ''}`} aria-label="票根时间线">
    <header className={styles.timelineHeader}>
      <button type="button" className="icon-button" aria-label="返回" onClick={back}><ChevronLeft size={22} /></button>
      <motion.h1 layoutId={ticket ? heroIds.title(roomId) : undefined} transition={springs.page}>{ticket?.task.title ?? '一起走过'}</motion.h1>
      {ticket && <time className="meta" dateTime={ticket.completedAt}>{formatDate(ticket.completedAt).slice(5)}</time>}
    </header>
    {!ticket ? query.isError ? <RequestError error={query.error} retry={() => { void query.refetch(); }} /> : <LoadingNote /> : <>
      <motion.img className={styles.timelineHero} src={ticket.heroImage} alt={ticket.task.title} layoutId={heroIds.image(roomId)} transition={springs.page} />
      <ol className={styles.timeline} aria-label="同行打卡记录">
        {groups.map((group, groupIndex) => <li key={`${group.key}-${groupIndex}`} className={styles.timelineGroup}>
          <h2 className={styles.nodeHeading}><time dateTime={group.items[0]!.createdAt}>{multipleDays ? `${group.date.slice(5)} · ` : ''}{group.time}</time>{group.station && <span> · {group.station}</span>}</h2>
          <div className={styles.nodeCards}>{group.items.map(item => <article className={styles.checkIn} key={item.id} aria-label={`${item.user.nickname}的打卡`}>
            <div className={styles.author}><button type="button" className="icon-button" aria-label={`查看${item.user.nickname}的档案`} onClick={() => openUser(item.userId)}><Avatar user={item.user} size={32} /></button><span>{item.user.nickname}{item.userId === user?.id && <span className={styles.self}> · 我</span>}</span></div>
            {item.images.length > 0 && <div className={styles.photoGrid} data-count={item.images.length}>{item.images.map((src, index) => <button type="button" key={`${src}-${index}`} onClick={() => setPreview({ images: item.images, index, author: item.user.nickname })} aria-label={`放大${item.user.nickname}的第 ${index + 1} 张照片`}><img src={src} alt={`${item.user.nickname}拍下的${item.step?.name ?? '这一刻'}`} loading="lazy" /></button>)}</div>}
            {item.note && <p className={styles.note}>{item.note}</p>}
          </article>)}</div>
        </li>)}
      </ol>
      {query.isError && <RequestError error={query.error} retry={() => { void query.refetch(); }} />}
      {showJoin && <div className={styles.joinPosition}><LiquidGlass density="light"><PillButton variant="quiet" size="small" onClick={() => openSquad(ticket.task.id)}>我也想玩这个任务 <ChevronRight size={16} /></PillButton></LiquidGlass></div>}
    </>}
    <BottomSheet open={preview !== null} onClose={() => setPreview(null)} title={preview ? `${preview.author}的照片` : '照片'} size="tall">
      {preview && <div className={styles.photoPreview}><img src={preview.images[preview.index]} alt={`${preview.author}的第 ${preview.index + 1} 张照片`} />{preview.images.length > 1 && <div className={styles.previewControls}>
        <button type="button" className="icon-button" aria-label="上一张照片" disabled={preview.index === 0} onClick={() => setPreview({ ...preview, index: preview.index - 1 })}><ChevronLeft size={20} /></button>
        <span className="meta">{preview.index + 1} / {preview.images.length}</span>
        <button type="button" className="icon-button" aria-label="下一张照片" disabled={preview.index === preview.images.length - 1} onClick={() => setPreview({ ...preview, index: preview.index + 1 })}><ChevronRight size={20} /></button>
      </div>}</div>}
    </BottomSheet>
  </section>;
}
