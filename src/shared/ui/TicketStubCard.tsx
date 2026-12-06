import { motion, useReducedMotion } from 'motion/react';
import type { TicketSummaryDTO } from '../../../shared/contracts';
import { AvatarStack } from './AvatarStack';
import { springs } from './motion';
import { heroIds } from '../navigation/routes';
import { formatDate } from '../utils/format';
import styles from './primitives.module.css';

export interface TicketStubCardProps {
  ticket: TicketSummaryDTO;
  onOpen?: (roomId: string) => void;
  onUserClick?: (userId: string) => void;
  /** Enable only for the selected ticket participating in a hero transition. */
  sharedTransition?: boolean;
}
export function TicketStubCard({ ticket, onOpen, onUserClick, sharedTransition = false }: TicketStubCardProps) {
  const reduce = useReducedMotion();
  const { roomId, task } = ticket;
  return <motion.article className={styles.ticketShadow} whileTap={onOpen && !reduce ? { scale: .985 } : undefined} transition={springs.press}>
    <div className={styles.ticket}>
      <div className={styles.ticketMain}>
        <motion.img className={styles.ticketImage} src={ticket.heroImage} alt={task.title} loading="lazy" layoutId={sharedTransition ? heroIds.image(roomId) : undefined} />
        <div className={styles.ticketWords}>
          <motion.h3 layoutId={sharedTransition ? heroIds.title(roomId) : undefined}>{task.title}</motion.h3>
          {ticket.aiMemoryTitle.trim() && ticket.aiMemoryTitle !== task.title && <p>{ticket.aiMemoryTitle}</p>}
        </div>
      </div>
      <div className={styles.ticketFooter}>
        <div className={styles.ticketMeta}><time dateTime={ticket.completedAt}>{formatDate(ticket.completedAt)}</time><span>{task.district ?? '不限地点'}</span></div>
        <div className={styles.ticketAvatars}><AvatarStack users={ticket.completedMembers.map(member => member.user)} onUserClick={onUserClick} size={24} /></div>
      </div>
      {onOpen && <button type="button" className={styles.ticketHitArea} onClick={() => onOpen(roomId)} aria-label={`查看${task.title}的时间线`} />}
    </div>
  </motion.article>;
}
