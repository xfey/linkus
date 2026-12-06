import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useReducedMotion } from 'motion/react';
import { ArrowDown, CalendarDays, ChevronDown, Footprints } from 'lucide-react';
import type { CreateRoomRequest, RoomDetailDTO, RoomSummaryDTO, Task } from '../../../shared/contracts';
import type { RequestOptions } from '../../shared/api/client';
import type { OverlayIntent } from '../../shared/navigation/OverlayProvider';
import { api, ApiError, mutationKey } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { useSession } from '../../shared/session/SessionProvider';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { routes } from '../../shared/navigation/routes';
import { AvatarStack, BottomSheet, EmptyState, PillButton, TicketStubCard } from '../../shared/ui';
import { formatStartTime, shanghaiInputToISO } from '../../shared/utils/format';
import { InlineError, LoadingCards, TaskMeta } from './components';
import { nextShanghaiStart, useRefreshSessionOnError } from './discovery-data';
import { CreateTaskSheet } from './CreateTaskSheet';
import styles from './sheets.module.css';

type DiscoveryIntent = Exclude<OverlayIntent, { kind: 'user' }>;

export function DiscoveryOverlays() {
  const { active } = useOverlays();
  const [retained, setRetained] = useState<DiscoveryIntent | null>(null);
  useEffect(() => {
    if (!active) setRetained(null);
    else if (active.kind !== 'user') setRetained(active);
  }, [active]);
  // Keep the feature host (and its draft) alive beneath a profile in the overlay stack.
  const intent = active?.kind === 'user' ? retained : active;
  if (!intent) return null;
  if (intent.kind === 'createTask') return <CreateTaskSheet open={active?.kind === 'createTask'} />;
  return intent.kind === 'squad'
    ? <SquadSheet key={`squad-${intent.taskId}`} taskId={intent.taskId} open={active?.kind === 'squad'} />
    : <FootprintsSheet key={`footprints-${intent.taskId}`} taskId={intent.taskId} open={active?.kind === 'footprints'} />;
}

function useTask(taskId: string, open: boolean) {
  const { user, isChangingIdentity } = useSession();
  return useQuery({ queryKey: queryKeys.task(user?.id ?? null, taskId), queryFn: ({ signal }) => api.tasks.get(taskId, { signal }), enabled: open && !isChangingIdentity });
}

function startLabel(value: string): string {
  if (!value) return '开始时间';
  try { return formatStartTime(shanghaiInputToISO(value)); } catch { return '开始时间'; }
}

function RoomCard({ summary, pending, disabled, onJoin, onUser, error }: {
  summary: RoomSummaryDTO; pending: boolean; disabled: boolean; onJoin: () => void; onUser: (id: string) => void; error?: unknown;
}) {
  const { room, myMembership } = summary;
  const present = myMembership?.status === 'joined' || myMembership?.status === 'completed';
  const blocked = myMembership?.status === 'removed';
  const full = summary.seatsLeft <= 0;
  const closed = room.status === 'closed';
  return <article className={styles.roomCard} data-testid="public-room-card">
    <div className={styles.actionRow}>
      <div className={styles.roomInfo}>
        <p className={styles.roomTime}><time dateTime={room.startTime}>{formatStartTime(room.startTime)}</time> 开始</p>
        <div className={styles.roomPeople}>
          <AvatarStack users={summary.members.map(member => member.user)} max={6} size={26} onUserClick={onUser} className={styles.roomAvatars} />
          <span className={styles.seats}>{!full && !closed && <i aria-hidden="true" />}{full ? `${summary.memberCount}人` : `差 ${summary.seatsLeft} 人`}</span>
        </div>
      </div>
      <PillButton size="small" busy={pending} disabled={disabled || (!present && (blocked || full || closed))} onClick={onJoin}>
        {present ? '进入' : closed ? '已结束' : blocked ? '无法加入' : full ? '已满' : '加入'}
      </PillButton>
    </div>
    {room.meetupNote && <p className={styles.meetupNote} title={room.meetupNote}>{room.meetupNote}</p>}
    {error != null && <InlineError error={error} />}
  </article>;
}

function SquadSheet({ taskId, open }: { taskId: string; open: boolean }) {
  const session = useSession();
  const scope = session.user?.id ?? null;
  const task = useTask(taskId, open);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const { close, closeAll, openUser } = useOverlays();
  const reduce = useReducedMotion();
  const [startTime, setStartTime] = useState(nextShanghaiStart);
  const [capacity, setCapacity] = useState<number | null>(null);
  const [meetupNote, setMeetupNote] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ target: string; error: unknown } | null>(null);
  const [timeError, setTimeError] = useState('');
  const timeInput = useRef<HTMLInputElement>(null);
  const creation = useRef<HTMLFormElement>(null);
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const write = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const latestIdentity = useRef({ scope, revision: session.revision, changing: session.isChangingIdentity });
  latestIdentity.current = { scope, revision: session.revision, changing: session.isChangingIdentity };
  const rooms = useInfiniteQuery({
    queryKey: [...queryKeys.taskRooms(scope, taskId), 'pages'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => api.tasks.rooms(taskId, { cursor: pageParam }, { signal }),
    getNextPageParam: page => page.nextCursor ?? undefined,
    enabled: open && !session.isChangingIdentity,
    refetchInterval: open ? 20_000 : false,
  });
  useRefreshSessionOnError(task.error ?? rooms.error);
  const roomItems = [...new Map(rooms.data?.pages.flatMap(page => page.items).map(room => [room.room.id, room])).values()];
  const busy = pending !== null || session.isChangingIdentity;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; write.current?.abort(); };
  }, []);

  function enterRoom(roomId: string) {
    closeAll();
    navigate(routes.room(roomId));
  }

  async function run(target: string, operation: (options: RequestOptions) => Promise<RoomDetailDTO>) {
    if (write.current || session.isChangingIdentity) return;
    if (!session.user) { closeAll(); navigate(routes.onboarding); return; }
    const identity = { ...latestIdentity.current };
    const controller = new AbortController();
    write.current = controller;
    setPending(target);
    setFailure(null);
    const stillCurrent = () => mounted.current && !controller.signal.aborted && latestIdentity.current.scope === identity.scope
      && latestIdentity.current.revision === identity.revision && !latestIdentity.current.changing;
    try {
      const detail = await operation({ signal: controller.signal });
      if (!stillCurrent()) return;
      // Never let a late response refresh a different identity's aggregates.
      void cache.invalidateQueries({ queryKey: queryKeys.scope(identity.scope) });
      if (target === 'create') { attempt.current = null; setMeetupNote(''); }
      enterRoom(detail.room.id);
    } catch (error) {
      if (!stillCurrent()) return;
      setFailure({ target, error });
      if (error instanceof ApiError && error.status === 401) void session.refresh();
      if (error instanceof ApiError && error.status === 409) void cache.invalidateQueries({ queryKey: queryKeys.scope(identity.scope) });
    } finally {
      if (write.current === controller) write.current = null;
      if (mounted.current) setPending(null);
    }
  }

  function create(event: FormEvent<HTMLFormElement>, selectedTask: Task) {
    event.preventDefault();
    if (busy || write.current) return;
    let iso: string;
    try {
      iso = shanghaiInputToISO(startTime);
      if (Date.parse(iso) < Date.now()) throw new Error('past');
    } catch {
      setTimeError('选个还没到的开始时间吧');
      timeInput.current?.focus();
      return;
    }
    setTimeError('');
    const input: CreateRoomRequest = { taskId, startTime: iso, capacity: capacity ?? selectedTask.capacityRange[1], meetupNote: meetupNote.trim() };
    const payload = JSON.stringify(input);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: mutationKey() };
    const key = attempt.current.key;
    void run('create', options => api.rooms.create(input, { ...options, idempotencyKey: key }));
  }

  return <BottomSheet open={open} onClose={close} title={task.data?.title ?? '一起做件小事'}>
    {task.isPending && <LoadingCards compact />}
    {task.isError && <InlineError error={task.error} retry={() => { void task.refetch(); }} busy={task.isFetching} />}
    {task.data && <>
      <div className={styles.taskPreview}>
        <TaskMeta task={task.data} />
        <p>{task.data.hook}</p>
        {task.data.type === 'route' && <ol className={styles.routePreview} aria-label="路线站点">{task.data.steps.map((step, index) => <li key={step.id}>
          {index > 0 && <span className={styles.routeArrow} aria-hidden="true">→</span>}<span title={step.name}>{['①', '②', '③', '④', '⑤', '⑥'][index] ?? `${index + 1}.`} {step.name}</span>
        </li>)}</ol>}
      </div>
      <section className={styles.roomSection} aria-labelledby={`rooms-${taskId}`}>
        <h3 id={`rooms-${taskId}`} className={styles.sectionLabel}>正在组队</h3>
        {rooms.isPending && <LoadingCards compact />}
        {rooms.isError && <InlineError error={rooms.error} retry={() => { void (rooms.isFetchNextPageError ? rooms.fetchNextPage() : rooms.refetch()); }} busy={rooms.isFetching} />}
        <div className={styles.roomList}>{roomItems.map(summary => <RoomCard key={summary.room.id} summary={summary}
          pending={pending === summary.room.id} disabled={busy} onUser={openUser}
          error={failure?.target === summary.room.id ? failure.error : undefined}
          onJoin={() => {
            if (summary.myMembership?.status === 'joined' || summary.myMembership?.status === 'completed') enterRoom(summary.room.id);
            else void run(summary.room.id, options => api.rooms.join(summary.room.id, options));
          }} />)}</div>
        {rooms.isSuccess && roomItems.length === 0 && <div className={styles.noRooms}>
          <p>这会儿还没人开房</p>
          <PillButton variant="quiet" size="small" onClick={() => {
            creation.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'instant' : 'smooth' });
            timeInput.current?.focus({ preventScroll: true });
          }}>自己开一间<ArrowDown size={14} aria-hidden="true" /></PillButton>
        </div>}
        {rooms.hasNextPage && !rooms.isFetchNextPageError && <div className={styles.more}><PillButton size="small" variant="quiet" busy={rooms.isFetchingNextPage} onClick={() => { void rooms.fetchNextPage(); }}>更多小队</PillButton></div>}
      </section>
      <section className={styles.roomSection} aria-labelledby={`create-${taskId}`}>
        <h3 id={`create-${taskId}`} className={styles.sectionLabel}>自己开一间</h3>
        <form ref={creation} className={styles.roomCard} data-testid="create-room-card" onSubmit={event => create(event, task.data!)}>
          <div className={styles.actionRow}>
            <div className={styles.createFields}>
              <label className={styles.timeField}>
                <span className="sr-only">开始时间（上海时间）</span>
                <span className={styles.timeDisplay} aria-hidden="true"><CalendarDays size={13} /><span>{startLabel(startTime)}</span></span>
                <input ref={timeInput} type="datetime-local" name="startTime" value={startTime} required disabled={busy}
                  aria-invalid={Boolean(timeError)} aria-describedby={timeError ? `time-error-${taskId}` : undefined}
                  onChange={event => { setStartTime(event.target.value); setTimeError(''); }} />
              </label>
              <label className={styles.capacityField}><span className="sr-only">人数上限</span>
                <select value={capacity ?? task.data.capacityRange[1]} disabled={busy} onChange={event => setCapacity(Number(event.target.value))}>
                  {Array.from({ length: task.data.capacityRange[1] - task.data.capacityRange[0] + 1 }, (_, index) => task.data!.capacityRange[0] + index)
                    .map(value => <option key={value} value={value}>{value}人上限</option>)}
                </select><ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
              </label>
            </div>
            <PillButton type="submit" size="small" busy={pending === 'create'} disabled={busy}>创建</PillButton>
          </div>
          {timeError && <p className={styles.fieldError} id={`time-error-${taskId}`} role="alert">{timeError}</p>}
          <label className={styles.noteField}><span className="sr-only">碰头小提示（选填）</span>
            <input name="meetupNote" value={meetupNote} disabled={busy} maxLength={120} placeholder="碰头小提示，比如穿搭特征（选填）" onChange={event => setMeetupNote(event.target.value)} />
          </label>
          {failure?.target === 'create' && <InlineError error={failure.error} />}
        </form>
      </section>
    </>}
  </BottomSheet>;
}

function FootprintsSheet({ taskId, open }: { taskId: string; open: boolean }) {
  const { user, isChangingIdentity } = useSession();
  const { close, closeAll, openUser } = useOverlays();
  const navigate = useNavigate();
  const task = useTask(taskId, open);
  const tickets = useInfiniteQuery({
    queryKey: [...queryKeys.taskTickets(user?.id ?? null, taskId), 'pages'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => api.tasks.tickets(taskId, { cursor: pageParam }, { signal }),
    getNextPageParam: page => page.nextCursor ?? undefined,
    enabled: open && !isChangingIdentity,
  });
  useRefreshSessionOnError(task.error ?? tickets.error);
  const total = tickets.data?.pages[0]?.total;
  const items = [...new Map(tickets.data?.pages.flatMap(page => page.items).map(ticket => [ticket.roomId, ticket])).values()];
  return <BottomSheet open={open} onClose={close} title="任务足迹" size="tall"
    description={task.data ? `${task.data.title}${total === undefined ? '' : ` · ${total} 份足迹`}` : undefined}>
    {(task.isPending || tickets.isPending) && <LoadingCards />}
    {task.isError && <InlineError error={task.error} retry={() => { void task.refetch(); }} busy={task.isFetching} />}
    {tickets.isError && <InlineError error={tickets.error} retry={() => { void (tickets.isFetchNextPageError ? tickets.fetchNextPage() : tickets.refetch()); }} busy={tickets.isFetching} />}
    {tickets.isSuccess && items.length === 0 && <EmptyState icon={<Footprints size={28} />} title="还没有人留下足迹，等你来写第一张票根" />}
    <div className={styles.ticketList}>{items.map(ticket => <TicketStubCard key={ticket.roomId} ticket={ticket} onUserClick={openUser}
      onOpen={roomId => { closeAll(); navigate(routes.ticket(roomId, 'footprints')); }} />)}</div>
    {tickets.hasNextPage && !tickets.isFetchNextPageError && <div className={styles.more}><PillButton variant="quiet" size="small" busy={tickets.isFetchingNextPage} onClick={() => { void tickets.fetchNextPage(); }}>再看看</PillButton></div>}
  </BottomSheet>;
}
