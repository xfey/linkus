import { randomUUID } from 'node:crypto';
import type { CheckIn, CheckInRequest, CompleteResultDTO, CompleteRoomRequest, CreateRoomRequest, FeedDTO, FeedQuery, RoomMember, RoomFeedItem } from '../shared/contracts';
import { Cursors, compare } from './cursors';
import { DAY, eventId, insertCheckIn, insertFeed, iso, present } from './db';
import { fail } from './errors';
import { validateImages } from './images';
import { refreshLocalMemory } from './memory';
import type { Store } from './store';

export class Rooms {
  constructor(private store: Store) {}
  access(roomId: string, userId: string): RoomMember {
    this.store.room(roomId);
    return this.store.member(roomId, userId) ?? fail(403, 'FORBIDDEN', '加入这个小队后再来看吧');
  }
  private writable(roomId: string, userId: string, unfinished = false) {
    const room = this.store.room(roomId), me = this.store.member(roomId, userId);
    if (room.status === 'closed') fail(409, 'ROOM_CLOSED', '这个小队已经归档了');
    if (me?.status === 'removed') fail(403, 'MEMBER_REMOVED', '你已离开这个小队，可以加入其他小队');
    if (!present(me?.status)) fail(403, 'FORBIDDEN', '加入这个小队后再来吧');
    if (unfinished && me!.completedAt) fail(409, 'ALREADY_COMPLETED', '你的票根已经收好啦');
    return { room, me: me! };
  }
  create(userId: string, input: CreateRoomRequest) {
    const task = this.store.task(input.taskId), start = Date.parse(input.startTime);
    if (!Number.isFinite(start) || start < Date.now()) fail(400, 'VALIDATION_ERROR', '开始时间要选在现在之后');
    if (input.capacity < task.capacityRange[0] || input.capacity > task.capacityRange[1]) fail(400, 'VALIDATION_ERROR', '人数要在任务建议范围内');
    const id = `room_${randomUUID()}`, now = iso();
    this.store.db.prepare('INSERT INTO rooms VALUES (?,?,?,?,?,?,?,NULL,NULL)').run(id, task.id, userId, iso(start), input.capacity, input.meetupNote ?? '', start <= Date.now() ? 'active' : 'recruiting');
    this.store.db.prepare("INSERT INTO room_members VALUES (?,?,'host','joined',?,NULL)").run(id, userId, now);
    this.store.system(id, userId, 'joined', `${this.store.user(userId).nickname} 开好了小队`);
    return this.store.detail(id, userId);
  }
  join(roomId: string, userId: string) {
    const room = this.store.room(roomId), me = this.store.member(roomId, userId);
    if (room.status === 'closed') fail(409, 'ROOM_CLOSED', '这个小队已经归档了');
    if (me?.status === 'removed') fail(403, 'MEMBER_REMOVED', '可以挑一个其他小队一起玩');
    if (present(me?.status)) return this.store.detail(roomId, userId);
    if (this.store.members(roomId).length >= room.capacity) fail(409, 'ROOM_FULL', '这间已经满啦，看看其他小队吧');
    this.store.db.prepare(`INSERT INTO room_members VALUES (?,?,'member','joined',?,NULL)
      ON CONFLICT(roomId,userId) DO UPDATE SET role='member',status=CASE WHEN completedAt IS NULL THEN 'joined' ELSE 'completed' END,joinedAt=excluded.joinedAt`)
      .run(roomId, userId, iso());
    this.store.system(roomId, userId, 'joined', `${this.store.user(userId).nickname} 加入了小队`);
    return this.store.detail(roomId, userId);
  }
  leave(roomId: string, userId: string) {
    const me = this.access(roomId, userId), room = this.store.room(roomId);
    if (!present(me.status)) return this.store.detail(roomId, userId);
    this.store.db.prepare("UPDATE room_members SET status = 'left',role = 'member' WHERE roomId = ? AND userId = ?").run(roomId, userId);
    this.store.system(roomId, userId, 'left', `${this.store.user(userId).nickname} 离开了小队`);
    if (room.hostUserId === userId) {
      const next = this.store.members(roomId)[0];
      if (next) {
        this.store.db.prepare('UPDATE rooms SET hostUserId = ? WHERE id = ?').run(next.member.userId, roomId);
        this.store.db.prepare("UPDATE room_members SET role = 'host' WHERE roomId = ? AND userId = ?").run(roomId, next.member.userId);
        this.store.system(roomId, next.member.userId, 'host_changed', `${next.user.nickname} 接过了房主的小旗子`);
      } else {
        // Set host and status together to satisfy the empty-room invariant.
        this.store.db.prepare("UPDATE rooms SET hostUserId = NULL,status = 'closed' WHERE id = ?").run(roomId);
        if (room.status !== 'closed') this.store.system(roomId, null, 'closed', '大家都离开了，这次小队已归档');
      }
    }
    return this.store.detail(roomId, userId);
  }
  remove(roomId: string, userId: string, targetId: string) {
    const { room } = this.writable(roomId, userId);
    if (room.hostUserId !== userId || targetId === userId) fail(403, 'FORBIDDEN', '只有房主可以移出其他未完成的成员');
    const target = this.store.member(roomId, targetId);
    if (!target) fail(404, 'NOT_FOUND', '这位朋友不在小队里');
    if (target.completedAt) fail(403, 'FORBIDDEN', '已经完成的朋友会留在共同票根里');
    if (target.status === 'removed') return this.store.detail(roomId, userId);
    if (!present(target.status)) fail(403, 'FORBIDDEN', '这位朋友已经离开了');
    this.store.db.prepare("UPDATE room_members SET status = 'removed' WHERE roomId = ? AND userId = ?").run(roomId, targetId);
    this.store.system(roomId, targetId, 'removed', `${this.store.user(targetId).nickname} 已移出小队`);
    return this.store.detail(roomId, userId);
  }
  message(roomId: string, userId: string, content: string) {
    this.writable(roomId, userId);
    const item: RoomFeedItem = { id: eventId(this.store.db, 'feed'), roomId, userId, kind: 'text', content, images: [], stepIndex: null, createdAt: this.store.eventTime(roomId) };
    insertFeed(this.store.db, item);
    return this.store.feed(item.id);
  }
  checkIn(roomId: string, userId: string, input: CheckInRequest) {
    const { room } = this.writable(roomId, userId, true), task = this.store.task(room.taskId);
    if (task.type === 'anywhere' ? input.stepIndex !== null : input.stepIndex === null || input.stepIndex < 0 || input.stepIndex >= task.steps.length) fail(400, 'VALIDATION_ERROR', '请选择这个任务里的站点');
    validateImages(this.store, userId, input.images);
    const item: CheckIn = { ...input, id: eventId(this.store.db, 'checkin'), roomId, userId, createdAt: this.store.eventTime(roomId) };
    insertCheckIn(this.store.db, item);
    const feedId = eventId(this.store.db, 'feed');
    insertFeed(this.store.db, { id: feedId, roomId, userId, kind: 'checkin_card', checkInId: item.id, content: item.note, images: item.images, stepIndex: item.stepIndex, createdAt: item.createdAt });
    return { checkIn: item, feedItem: this.store.feed(feedId) };
  }
  complete(roomId: string, userId: string, input: CompleteRoomRequest): CompleteResultDTO {
    const member = this.access(roomId, userId);
    if (member.completedAt) return { ticket: this.store.ticket(roomId), member,
      feedItem: this.store.feed(this.store.one<{ id: string }>("SELECT id FROM feed WHERE roomId = ? AND userId = ? AND kind = 'complete_notice'", roomId, userId)!.id) };
    this.writable(roomId, userId, true);
    if (input.checkIn) this.checkIn(roomId, userId, input.checkIn);
    if (!this.store.checkIns(roomId, userId).length) fail(400, 'EMPTY_COMPLETION', '拍一张，或顺手记一句再收票根');
    const now = Date.now(), completedAt = iso(now);
    this.store.db.prepare("UPDATE room_members SET status = 'completed',completedAt = ? WHERE roomId = ? AND userId = ?").run(completedAt, roomId, userId);
    this.store.db.prepare('UPDATE rooms SET firstCompletedAt = ?, autoCloseAt = ? WHERE id = ? AND firstCompletedAt IS NULL').run(completedAt, iso(now + DAY), roomId);
    const id = eventId(this.store.db, 'feed');
    insertFeed(this.store.db, { id, roomId, userId, kind: 'complete_notice', ticketRoomId: roomId, content: `${this.store.user(userId).nickname} 完成了任务，一起收好这张票根`, images: [], stepIndex: null, createdAt: this.store.eventTime(roomId, now) });
    refreshLocalMemory(this.store, roomId);
    return { ticket: this.store.ticket(roomId), member: this.store.member(roomId, userId)!, feedItem: this.store.feed(id) };
  }
  feed(roomId: string, userId: string, query: FeedQuery): FeedDTO {
    this.access(roomId, userId);
    const cursors = new Cursors(this.store.cursorSecret), scope = { kind: 'feed', roomId, userId };
    const all = this.store.feedRows(roomId), limit = query.limit ?? 50;
    const after = query.after ? cursors.decode(query.after, scope) : null;
    const remaining = after ? all.filter(item => (compare(item.createdAt, after[0]!) || compare(item.id, after[1]!)) > 0) : all;
    const items = after ? remaining.slice(0, limit) : remaining.slice(-limit);
    const last = items.at(-1);
    return { items, nextAfter: last ? cursors.encode(scope, [last.createdAt, last.id]) : query.after ?? null,
      hasMore: after !== null && remaining.length > items.length };
  }
}
