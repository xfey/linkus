import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, MessageCircle } from 'lucide-react';
import type { RoomFeedItemDTO } from '../../../shared/contracts';
import { api } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { routes } from '../../shared/navigation/routes';
import { useSession } from '../../shared/session/SessionProvider';
import { EmptyState, PillButton } from '../../shared/ui';
import { useSessionRecovery } from './room-data';
import { RoomError, RoomLoading, startLabel, typeLabels } from './room-ui';
import styles from './rooms.module.css';

function summary(item: RoomFeedItemDTO | null) {
  if (!item) return '和小队打个招呼吧';
  const who = item.user?.nickname;
  if (item.kind === 'checkin_card') return `${who ?? '队友'}打卡了${item.stepIndex === null ? '' : `第 ${item.stepIndex + 1} 站`}${item.content ? ` · ${item.content}` : ''}`;
  if (item.kind === 'complete_notice') return `${who ?? '队友'}留下了一张票根`;
  return `${item.kind === 'text' && who ? `${who}：` : ''}${item.content}`;
}
export function ActiveRoomsPage() {
  const { user, status, error, refresh } = useSession();
  const navigate = useNavigate();
  const rooms = useQuery({ queryKey: queryKeys.myRooms(user?.id ?? null), queryFn: ({ signal }) => api.rooms.mine({ signal }), enabled: status === 'ready' });
  useSessionRecovery(rooms.error);
  if (status === 'unavailable') return <RoomError error={error} retry={() => { void refresh(); }} />;
  if (rooms.isError && !rooms.data) return <RoomError error={rooms.error} retry={() => { void rooms.refetch(); }} />;
  const items = rooms.data?.items.filter(({ room }) => room.status !== 'closed') ?? [];
  return <section className="page" aria-label="进行中的小队">
    <header className="page-header"><h1>进行中</h1>{items.length > 0 && <span className="meta">{items.length} 个小队</span>}</header>
    {rooms.isPending ? <RoomLoading /> : items.length === 0 ? <EmptyState title="还没加入小队，去挑一件想做的小事吧" icon={<MessageCircle size={28} />} action={<PillButton onClick={() => navigate(routes.discover)}>去发现页逛逛</PillButton>} /> :
      <ul className={styles.roomList}>{items.map(({ room, task, memberCount, latestFeedItem }) => <li key={room.id}>
        <Link className={styles.roomCard} to={routes.room(room.id)}>
          <img className={styles.roomThumbnail} src={task.coverImage} alt="" />
          <div className={styles.roomWords}><h2>{task.title}</h2><p className={styles.roomMeta}>{typeLabels[task.type]} · {memberCount} 人同房</p><p className={styles.roomMeta}>{startLabel(room.startTime)}</p><p className={styles.roomSummary}>{summary(latestFeedItem)}</p></div>
          <ChevronRight className={styles.roomChevron} size={17} />
        </Link>
      </li>)}</ul>}
  </section>;
}
