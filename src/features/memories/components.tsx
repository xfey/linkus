import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Ticket } from 'lucide-react';
import type { CatalogDTO, InterestTag } from '../../../shared/contracts';
import type { TicketSource } from '../../shared/navigation/routes';
import { routes } from '../../shared/navigation/routes';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { EmptyState, PillButton, TicketStubCard } from '../../shared/ui';
import { ApiError } from '../../shared/api/client';
import { useUserTickets } from './data';
import styles from './memories.module.css';

export function LoadingNote({ children = '正在翻开票根…' }: { children?: string }) {
  return <p role="status" className={styles.loading}>{children}</p>;
}

export function RequestError({ error, retry }: { error: Error | null; retry: () => void }) {
  const message = error instanceof ApiError && error.code === 'NOT_IMPLEMENTED'
    ? '这部分还在准备中，稍后再来看看' : error?.message ?? '暂时没能读到，再试一次吧';
  return <div className={styles.error} role="alert"><p>{message}</p><PillButton size="small" variant="secondary" onClick={retry}>再试一次</PillButton></div>;
}

export function InterestTags({ ids, catalog }: { ids: InterestTag[]; catalog?: CatalogDTO }) {
  return <div className={styles.tags}>{ids.map(id => {
    const label = catalog?.interests.find(interest => interest.id === id)?.label;
    return label ? <span className={styles.tag} key={id}>{label}</span> : null;
  })}</div>;
}

export function TicketWall({ userId, source, count, title = '我的票根', onOpen }: {
  userId: string; source: TicketSource; count?: number; title?: string; onOpen?: () => void;
}) {
  const query = useUserTickets(userId);
  const { openUser } = useOverlays();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<string | null>(null);
  const tickets = [...new Map(query.data?.pages.flatMap(page => page.items).map(ticket => [ticket.roomId, ticket])).values()];
  const total = query.data?.pages[0]?.total ?? count;
  return <section className={styles.wall} aria-label={title}>
    <div className={styles.wallHeading}><h2>{title}</h2>{total !== undefined && <span className={styles.count} aria-label={`${total} 张票根`}>{total}</span>}</div>
    {!query.data && (query.isError ? <RequestError error={query.error} retry={() => { void query.refetch(); }} /> : <LoadingNote />)}
    {query.data && tickets.length === 0 && <EmptyState icon={<Ticket size={28} />} title="还没有收集到票根" description="完成第一个任务就会出现在这里" />}
    <div className={styles.ticketList}>{tickets.map(ticket => <TicketStubCard key={ticket.roomId}
      ticket={{ ...ticket, completedMembers: ticket.completedMembers.filter(member => member.completedAt) }}
      sharedTransition={selected === ticket.roomId}
      onOpen={roomId => {
        // Attach the shared ID to just the selected card before the route changes.
        flushSync(() => setSelected(roomId));
        onOpen?.();
        navigate(routes.ticket(roomId, source));
      }} onUserClick={openUser} />)}</div>
    {query.data && query.isError && <RequestError error={query.error} retry={() => { void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()); }} />}
    {query.hasNextPage && !query.isFetchNextPageError && <div className={styles.loadMore}><PillButton variant="secondary" size="small" busy={query.isFetchingNextPage} onClick={() => { void query.fetchNextPage(); }}>加载更多</PillButton></div>}
  </section>;
}
