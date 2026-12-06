import { Fragment, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUp, Camera, Check, ChevronLeft, ChevronRight, Globe2, MoreHorizontal, Ticket } from 'lucide-react';
import type { FeedDTO, RoomDetailDTO, RoomFeedItemDTO } from '../../../shared/contracts';
import { LIMITS } from '../../../shared/contracts';
import { api } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { heroIds, routes } from '../../shared/navigation/routes';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { useSession } from '../../shared/session/SessionProvider';
import { Avatar, AvatarStack, BottomSheet, BrandMark, LiquidGlass, PillButton, springs } from '../../shared/ui';
import { feedGrouping, mergeFeed, useRoom, useRoomAction, useRoomFeed } from './room-data';
import { clockTime, InlineError, RoomError, RoomLoading, startLabel } from './room-ui';
import styles from './rooms.module.css';

function TaskFloat({ detail }: { detail: RoomDetailDTO }) {
  const { task, room, myCheckIns, myMembership, members } = detail;
  const reduce = useReducedMotion();
  const checked = new Set(myCheckIns.map(item => item.stepIndex));
  const next = task.steps.findIndex((_, i) => !checked.has(i));
  const index = next < 0 ? Math.max(0, task.steps.length - 1) : next;
  const step = task.steps[index];
  const completed = Boolean(myMembership?.completedAt);
  const compact = task.type === 'anywhere' && !task.hook.trim();
  return <motion.div data-room-hero className={styles.taskDock} layoutId={heroIds.task(room.id)} transition={reduce ? { duration: 0 } : springs.page}>
    <LiquidGlass shape="card" density="light" className={styles.taskGlass} data-testid="task-float">
      <Link className={styles.taskLink} data-anywhere={task.type === 'anywhere'} data-compact={compact} to={completed ? routes.ticket(room.id, 'chat') : routes.checkIn(room.id)}>
        <div className={styles.taskWords}>
          {task.type === 'anywhere' ? <><p className={styles.taskMeta}><Globe2 size={13} />不限地点 · {startLabel(room.startTime)} · {members.length} 人在队伍中</p>{!compact && <p className={styles.taskTitle}>{task.hook}</p>}</> :
            <><p className={styles.taskTitle}><span className={styles.pineDot} />{step?.name ?? task.title}</p>
              <div className={styles.taskProgress}>{task.type === 'route' && <div className={styles.progressDots} aria-label={`已打卡 ${checked.size} / ${task.steps.length} 站`}>{task.steps.map((s, i) => <span key={s.id} data-done={checked.has(i)} data-current={i === index}>{checked.has(i) ? <Check size={10} /> : i + 1}</span>)}</div>}<span>{startLabel(room.startTime)}</span></div></>}
        </div>
        <span className={styles.taskCta}><AnimatePresence mode="wait" initial={false}><motion.span key={String(completed)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : .15 }}>{completed ? '看票根' : '打卡'}</motion.span></AnimatePresence><ChevronRight size={14} /></span>
      </Link>
    </LiquidGlass>
  </motion.div>;
}

function FeedItem({ item, detail, mine, grouped }: { item: RoomFeedItemDTO; detail: RoomDetailDTO; mine: boolean; grouped: boolean }) {
  const { openUser } = useOverlays();
  const author = item.user;
  if (item.kind === 'system') return <div className={styles.systemLine}><span>{item.content}</span></div>;
  if (item.kind === 'complete_notice') return <Link className={styles.completeNotice} to={routes.ticket(item.ticketRoomId, 'chat')}><Ticket size={18} /><span>{author?.nickname ?? '队友'}留下了一张票根</span><ChevronRight size={15} /></Link>;
  if (item.kind === 'checkin_card') {
    const step = item.stepIndex === null ? null : detail.task.steps[item.stepIndex];
    return <article className={styles.checkInBroadcast}>
      <header className={styles.broadcastHeader}>{author && <button className={styles.feedAvatar} type="button" aria-label={`查看${author.nickname}的档案`} onClick={() => openUser(author.id)}><Avatar user={author} size={26} /></button>}<div><strong>{author?.nickname ?? '队友'}</strong><p>{step?.name ?? detail.task.title}</p></div></header>
      {item.images.length > 0 && <div className={styles.broadcastPhotos} data-count={item.images.length}>{item.images.map((url, i) => <img key={`${url}-${i}`} src={url} alt={`${step?.name ?? '此刻'}的打卡照片 ${i + 1}`} loading="lazy" />)}</div>}
      {item.content && <p className={styles.broadcastNote}>{item.content}</p>}
    </article>;
  }
  const assistant = item.kind === 'assistant';
  return <div className={styles.textRow} data-mine={mine} data-grouped={grouped} data-testid={assistant ? 'assistant-message' : undefined}>
    {!mine && !grouped && (assistant
      ? <span className={styles.feedAvatar}><span className={styles.assistantAvatar} role="img" aria-label="碰头头像"><BrandMark size={18} /></span></span>
      : author && <button className={styles.feedAvatar} type="button" onClick={() => openUser(author.id)} aria-label={`查看${author.nickname}的档案`}><Avatar user={author} size={30} /></button>)}
    <div className={styles.messageBody}>{!mine && !grouped && <span className={styles.messageAuthor}>{assistant ? '碰头' : author?.nickname ?? '队友'}</span>}<p className={styles.bubble} title={clockTime(item.createdAt)}>{item.content}</p></div>
  </div>;
}

function RoomMenu({ detail, open, close }: { detail: RoomDetailDTO; open: boolean; close: () => void }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { openUser } = useOverlays();
  const action = useRoomAction(detail.room.id);
  const [removing, setRemoving] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { if (!open) { setRemoving(null); setLeaving(false); action.clearError(); } }, [open, action.clearError]);
  const leave = () => void action.run('leave', {}, options => api.rooms.leave(detail.room.id, options), (result, scope) => {
    cache.setQueryData(queryKeys.room(scope, detail.room.id), result);
    void cache.invalidateQueries({ queryKey: queryKeys.scope(scope) });
    close();
    navigate(routes.active, { replace: true });
  });
  const remove = (userId: string) => void action.run('remove', userId, options => api.rooms.removeMember(detail.room.id, userId, options), (result, scope) => {
    cache.setQueryData(queryKeys.room(scope, detail.room.id), result);
    void cache.invalidateQueries({ queryKey: queryKeys.scope(scope) });
    setRemoving(null);
  });
  return <BottomSheet open={open} onClose={close} title="小队里的朋友" description={`${startLabel(detail.room.startTime)} · ${detail.members.length} 人在队伍中`}>
    {detail.room.meetupNote && <p className={styles.meetupNote}>{detail.room.meetupNote}</p>}
    <ul className={styles.memberList}>{detail.members.map(({ member, user }) => <li key={user.id}>
      <button type="button" className={styles.memberProfile} onClick={() => { close(); openUser(user.id); }}><Avatar user={user} size={40} /><span>{user.nickname}<small>{member.role === 'host' ? '房主' : member.completedAt ? '已留下票根' : '同行中'}</small></span></button>
      {detail.permissions.removableUserIds.includes(user.id) && <PillButton size="small" variant="quiet" disabled={Boolean(action.busy)} onClick={() => setRemoving(user.id)}>移出</PillButton>}
    </li>)}</ul>
    {removing && <div className={styles.memberConfirm}><p>将{detail.members.find(item => item.user.id === removing)?.user.nickname}移出小队？</p><div><PillButton size="small" variant="quiet" disabled={Boolean(action.busy)} onClick={() => setRemoving(null)}>取消</PillButton><PillButton size="small" busy={action.busy === 'remove'} onClick={() => remove(removing)}>确认移出</PillButton></div></div>}
    {detail.permissions.canLeave && <div className={styles.leaveArea}>{leaving ? <><p>退出后，已经留下的票根会保留。</p><div><PillButton variant="quiet" size="small" disabled={Boolean(action.busy)} onClick={() => setLeaving(false)}>再待一会儿</PillButton><PillButton size="small" busy={action.busy === 'leave'} onClick={leave}>确认退出</PillButton></div></> : <PillButton variant="secondary" disabled={Boolean(action.busy)} onClick={() => setLeaving(true)}>退出房间</PillButton>}</div>}
    <InlineError>{action.error}</InlineError>
  </BottomSheet>;
}

function ChatRoom({ roomId }: { roomId: string }) {
  const { user, error: sessionError, status, refresh } = useSession();
  const { openUser } = useOverlays();
  const cache = useQueryClient();
  const detail = useRoom(roomId);
  const feed = useRoomFeed(roomId, detail.data);
  const action = useRoomAction(roomId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [content, setContent] = useState('');
  const feedEnd = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const [unread, setUnread] = useState(false);
  const scrollDown = () => {
    const main = feedEnd.current?.closest('main');
    main?.scrollTo({ top: main.scrollHeight });
    nearBottom.current = true;
    setUnread(false);
  };
  useEffect(() => {
    const main = feedEnd.current?.closest('main');
    if (!main) return;
    const onScroll = () => {
      nearBottom.current = main.scrollHeight - main.scrollTop - main.clientHeight < 100;
      if (nearBottom.current) setUnread(false);
    };
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, [Boolean(detail.data)]);
  const lastId = feed.data?.items.at(-1)?.id;
  useEffect(() => {
    if (!lastId) return;
    if (nearBottom.current) scrollDown();
    else setUnread(true);
  }, [lastId]);
  const send = (event: FormEvent) => {
    event.preventDefault();
    const text = content.trim();
    if (!text || !detail.data?.permissions.canChat) return;
    void action.run('message', { content: text }, options => api.rooms.sendMessage(roomId, { content: text }, options), (item, scope) => {
      setContent('');
      nearBottom.current = true;
      const key = queryKeys.feed(scope, roomId);
      cache.setQueryData<FeedDTO>(key, old => ({ items: mergeFeed(old?.items ?? [], [item]), nextAfter: old?.nextAfter ?? null, hasMore: false }));
      void cache.invalidateQueries({ queryKey: queryKeys.myRooms(scope) });
      void cache.invalidateQueries({ queryKey: key });
    });
  };
  if (status === 'unavailable') return <RoomError error={sessionError} retry={() => { void refresh(); }} />;
  if (!detail.data) return detail.isError ? <RoomError error={detail.error} retry={() => { void detail.refetch(); }} /> : <RoomLoading />;
  const room = detail.data;
  const closed = room.room.status === 'closed';
  return <section className={styles.chatPage} aria-label="小队聊天室">
    <header className={styles.chatHeader}><Link to={routes.active} className="icon-button" aria-label="返回进行中"><ChevronLeft size={22} /></Link><h1 title={room.task.title}>{room.task.title}</h1><AvatarStack users={room.members.map(item => item.user)} max={2} size={24} onUserClick={openUser} /><button className="icon-button" type="button" aria-label="小队菜单" onClick={() => setMenuOpen(true)}><MoreHorizontal size={22} /></button></header>
    <TaskFloat detail={room} />
    <div className={styles.feed} role="log" aria-label="小队消息" aria-live="polite" aria-relevant="additions">
      {feed.isPending && <p className={styles.feedStatus}>正在接上聊天…</p>}
      {feed.isError && <button type="button" className={styles.feedRetry} onClick={() => { void feed.refetch(); }}>消息暂时没连上，点这里再试一次</button>}
      {feed.data?.items.length === 0 && <p className={styles.feedStatus}>碰头前，先和小队打个招呼吧</p>}
      {feed.data?.items.map((item, index, items) => {
        const { showTime, grouped } = feedGrouping(item, items[index - 1]);
        return <Fragment key={item.id}>{showTime && <time className={styles.messageTime} dateTime={item.createdAt}>{clockTime(item.createdAt)}</time>}<FeedItem item={item} detail={room} mine={item.userId === user?.id} grouped={grouped} /></Fragment>;
      })}
      <div ref={feedEnd} />
    </div>
    <div className={styles.composerPosition}>
      {unread && <button className={styles.newMessages} type="button" onClick={scrollDown}>新消息 ↓</button>}
      <InlineError>{action.error}</InlineError>
      {!room.permissions.canChat && <p className={styles.archived} role="status">{closed ? '房间已归档，留下的记录还在' : '你已离开小队，留下的记录还在'}</p>}
      <LiquidGlass className={styles.composer}><form onSubmit={send}>
        <Link to={routes.checkIn(roomId)} className={styles.cameraButton} aria-label="拍照或去打卡"><Camera size={20} /></Link>
        <input aria-label="发一句话" placeholder="说点什么…" value={content} onChange={event => setContent(event.target.value)} maxLength={LIMITS.messageLength} disabled={!room.permissions.canChat || Boolean(action.busy)} />
        <button className={styles.sendButton} type="submit" aria-label="发送消息" disabled={!room.permissions.canChat || !content.trim() || Boolean(action.busy)}><ArrowUp size={22} /></button>
      </form></LiquidGlass>
    </div>
    <RoomMenu detail={room} open={menuOpen} close={() => setMenuOpen(false)} />
  </section>;
}
export function ChatRoomPage() {
  const { roomId = '' } = useParams();
  const { user } = useSession();
  return <ChatRoom key={`${user?.id}:${roomId}`} roomId={roomId} />;
}
