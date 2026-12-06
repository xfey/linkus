import { motion, useReducedMotion } from 'motion/react';
import { useNavigate, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { routes, heroIds } from '../../shared/navigation/routes';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { AvatarStack, LiquidGlass, PillButton, springs } from '../../shared/ui';
import { formatDate } from '../../shared/utils/format';
import { useTicket } from './data';
import { LoadingNote, RequestError } from './components';
import styles from './memories.module.css';

export function SettlementPage() {
  const { roomId = '' } = useParams();
  const navigate = useNavigate();
  const { openUser } = useOverlays();
  const query = useTicket(roomId);
  const reduce = useReducedMotion();
  const ticket = query.data;
  const members = ticket?.completedMembers.filter(member => member.completedAt).map(member => member.user) ?? [];
  const label = ticket?.task.type === 'anywhere' ? '不限地点 · 共时完成' : ticket?.task.type === 'route' ? '上海 · 路线完成' : '上海 · 打卡完成';
  return <section className={styles.settlement} aria-label="完成票根">
    <div className={styles.closeRow}><button type="button" className={`icon-button ${styles.roundButton}`} aria-label="关闭结算" onClick={() => navigate(routes.me)}><X size={20} /></button></div>
    {!ticket ? query.isError ? <RequestError error={query.error} retry={() => { void query.refetch(); }} /> : <LoadingNote /> : <>
      <motion.div className={styles.heroShadow} initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={springs.page}>
        <article className={styles.heroTicket}>
          <div className={styles.heroPhoto}>
            <motion.img src={ticket.heroImage} alt={ticket.task.title} layoutId={heroIds.image(roomId)} transition={springs.page} />
            <span className={styles.completionBadge}>{label}</span>
          </div>
          <div className={styles.heroWords}>
            <h1 aria-live="polite">{ticket.aiMemoryTitle || '把这一刻，留在票根里'}</h1>
            <motion.p layoutId={heroIds.title(roomId)} transition={springs.page}>{ticket.task.title}</motion.p>
          </div>
          <footer className={styles.heroFooter}>
            <div className={styles.heroMeta}><time dateTime={ticket.completedAt}>{formatDate(ticket.completedAt)}</time><p>{ticket.task.type === 'anywhere' ? '不限地点' : ticket.task.district ?? '上海'}</p></div>
            <div className={styles.companions}><AvatarStack users={members} onUserClick={openUser} max={3} size={28} /><span>{members.length} 人同行</span></div>
          </footer>
        </article>
      </motion.div>
      <div className={styles.settlementActions}>
        <LiquidGlass><PillButton variant="quiet" onClick={() => navigate(routes.ticket(roomId, 'completion'), { state: { ticket } })}>看时间线详情</PillButton></LiquidGlass>
        <PillButton onClick={() => navigate(routes.me)}>收进我的票根</PillButton>
      </div>
    </>}
  </section>;
}
