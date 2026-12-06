import path from 'node:path';
import type Database from 'better-sqlite3';
import type { CheckIn, MemberDTO, Room, RoomDetailDTO, RoomFeedItem, RoomFeedItemDTO, RoomMember, RoomSummaryDTO, Task, TicketCard, User } from '../shared/contracts';
import { eventId, insertFeed, iso, openDatabase, present } from './db';
import { required } from './errors';
import { seedDatabase } from './seed/data';

type UserRow = Omit<User, 'interestTags'> & { interestTags: string; demo: number };
type CheckInRow = Omit<CheckIn, 'images'> & { images: string };
type FeedRow = { id: string; roomId: string; userId: string | null; kind: RoomFeedItem['kind']; content: string;
  images: string; stepIndex: number | null; createdAt: string; event: 'joined' | 'left' | 'removed' | 'host_changed' | 'closed'; checkInId: string; ticketRoomId: string };
export interface MemoryRow { roomId: string; title: string; source: 'local' | 'ai'; status: 'ready' | 'pending'; revision: number; updatedAt: string }

export class Store {
  readonly db: Database.Database;
  readonly cursorSecret: string;
  readonly timer: ReturnType<typeof setInterval>;
  readonly onClose = new Set<() => void>();
  private lastSweepAt = 0;
  closed = false;
  constructor(readonly dataDir: string) {
    this.db = openDatabase(dataDir);
    try { seedDatabase(this.db); } catch (error) { this.db.close(); throw error; }
    this.cursorSecret = this.one<{ value: string }>("SELECT value FROM metadata WHERE key = 'cursorSecret'")!.value;
    // A crashed process cannot finish its old AI jobs; the immediately usable local title survives.
    this.db.prepare("UPDATE ticket_memories SET status = 'ready' WHERE status = 'pending'").run();
    this.sweep();
    this.timer = setInterval(() => {
      try { this.sweep(); } catch (error) { console.error('Room archive scan failed', error); }
    }, 60_000);
    this.timer.unref();
  }
  one<T>(sql: string, ...args: (string | number | null)[]) { return this.db.prepare(sql).get(...args) as T | undefined; }
  all<T>(sql: string, ...args: (string | number | null)[]) { return this.db.prepare(sql).all(...args) as T[]; }
  atomic<T>(fn: () => T): T {
    return this.db.transaction(() => { this.sweepInside(); return fn(); }).immediate();
  }
  sweep(now = Date.now()) { this.db.transaction(() => this.sweepInside(now)).immediate(); }
  maybeSweep(minIntervalMs = 10_000) {
    if (Date.now() - this.lastSweepAt < minIntervalMs) return;
    this.sweep();
  }
  private sweepInside(now = Date.now()) {
    const time = iso(now);
    for (const room of this.all<Room>("SELECT * FROM rooms WHERE status != 'closed' AND autoCloseAt <= ?", time)) {
      this.db.prepare("UPDATE rooms SET status = 'closed' WHERE id = ?").run(room.id);
      this.system(room.id, null, 'closed', '这次小队已归档，回忆留在票根里', now);
    }
    this.db.prepare("UPDATE rooms SET status = 'active' WHERE status = 'recruiting' AND startTime <= ?").run(time);
    this.db.prepare('DELETE FROM sessions WHERE expiresAt <= ?').run(time);
    this.lastSweepAt = Date.now();
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    for (const callback of this.onClose) callback();
    this.db.close();
  }
  user(id: string) {
    const row = required(this.one<UserRow>('SELECT * FROM users WHERE id = ?', id), '没找到这位朋友');
    return { id: row.id, nickname: row.nickname, avatar: row.avatar, interestTags: JSON.parse(row.interestTags) as User['interestTags'], joinedAt: row.joinedAt } satisfies User;
  }
  task(id: string) { return JSON.parse(required(this.one<{ data: string }>('SELECT data FROM tasks WHERE id = ?', id), '没找到这个任务').data) as Task; }
  tasks() { return this.all<{ data: string }>('SELECT data FROM tasks ORDER BY id').map(row => JSON.parse(row.data) as Task); }
  room(id: string) { return required(this.one<Room>('SELECT * FROM rooms WHERE id = ?', id), '没找到这个房间'); }
  member(roomId: string, userId: string | null) {
    return userId ? this.one<RoomMember>('SELECT * FROM room_members WHERE roomId = ? AND userId = ?', roomId, userId) ?? null : null;
  }
  members(roomId: string): MemberDTO[] {
    return this.all<RoomMember>("SELECT * FROM room_members WHERE roomId = ? AND status IN ('joined','completed') ORDER BY joinedAt,userId", roomId)
      .map(member => ({ member, user: this.user(member.userId) }));
  }
  checkIns(roomId: string, userId?: string): CheckIn[] {
    return this.all<CheckInRow>(`SELECT * FROM check_ins WHERE roomId = ?${userId ? ' AND userId = ?' : ''} ORDER BY createdAt,id`, ...userId ? [roomId, userId] : [roomId])
      .map(row => ({ ...row, images: JSON.parse(row.images) as string[] }));
  }
  feedItem(row: FeedRow): RoomFeedItemDTO {
    const base = { id: row.id, roomId: row.roomId, userId: row.userId, content: row.content, images: JSON.parse(row.images) as string[], stepIndex: row.stepIndex, createdAt: row.createdAt };
    let item: RoomFeedItem;
    switch (row.kind) {
      case 'system': item = { ...base, kind: row.kind, event: row.event }; break;
      case 'text': item = { ...base, userId: row.userId!, kind: row.kind }; break;
      case 'assistant': return { ...base, kind: 'assistant', userId: null, user: null };
      case 'checkin_card': item = { ...base, userId: row.userId!, kind: row.kind, checkInId: row.checkInId }; break;
      case 'complete_notice': item = { ...base, userId: row.userId!, kind: row.kind, ticketRoomId: row.ticketRoomId }; break;
    }
    return { ...item, user: row.userId ? this.user(row.userId) : null };
  }
  feed(id: string) { return this.feedItem(required(this.one<FeedRow>('SELECT * FROM feed WHERE id = ?', id))); }
  feedRows(roomId: string) {
    return this.all<FeedRow>('SELECT * FROM feed WHERE roomId = ? ORDER BY createdAt,id', roomId).map(row => this.feedItem(row));
  }
  /** Clock rollback cannot put a newly written message behind an issued feed cursor. */
  eventTime(roomId: string, now = Date.now()) {
    const last = this.one<{ createdAt: string }>('SELECT createdAt FROM feed WHERE roomId = ? ORDER BY createdAt DESC,id DESC LIMIT 1', roomId);
    return iso(Math.max(now, last ? Date.parse(last.createdAt) : 0));
  }
  system(roomId: string, userId: string | null, event: Extract<RoomFeedItem, { kind: 'system' }>['event'], content: string, now = Date.now()) {
    insertFeed(this.db, { id: eventId(this.db, 'feed'), roomId, userId, kind: 'system', event, content, images: [], stepIndex: null, createdAt: this.eventTime(roomId, now) });
  }
  summary(room: Room, userId: string | null): RoomSummaryDTO {
    const task = this.task(room.taskId);
    const members = this.members(room.id);
    const latest = this.one<FeedRow>('SELECT * FROM feed WHERE roomId = ? ORDER BY createdAt DESC,id DESC LIMIT 1', room.id);
    return { room, task: { id: task.id, title: task.title, type: task.type, coverImage: task.coverImage, district: task.district },
      members, memberCount: members.length, seatsLeft: Math.max(0, room.capacity - members.length),
      myMembership: this.member(room.id, userId), latestFeedItem: latest ? this.feedItem(latest) : null };
  }
  detail(roomId: string, userId: string): RoomDetailDTO {
    const room = this.room(roomId), task = this.task(room.taskId), members = this.members(roomId), me = this.member(roomId, userId);
    const open = room.status !== 'closed', here = present(me?.status), unfinished = here && me?.completedAt === null;
    return { room, task, members, myMembership: me, myCheckIns: this.checkIns(roomId, userId),
      ticketRoomId: room.firstCompletedAt ? room.id : null,
      permissions: { canJoin: open && !here && me?.status !== 'removed',
        canChat: open && here, canCheckIn: open && unfinished, canComplete: open && unfinished,
        canLeave: here, removableUserIds: open && here && room.hostUserId === userId
          ? members.filter(m => m.member.userId !== userId && m.member.completedAt === null).map(m => m.member.userId) : [] } };
  }
  memory(roomId: string) { return required(this.one<MemoryRow>('SELECT * FROM ticket_memories WHERE roomId = ?', roomId), '这次小队还没有票根'); }
  /** Personal tickets belong only to members who actually completed the room. */
  userTicketRooms(userId: string) {
    return this.all<{ id: string }>(`SELECT r.id FROM rooms r JOIN ticket_memories t ON t.roomId = r.id
      WHERE r.firstCompletedAt IS NOT NULL AND
        EXISTS (SELECT 1 FROM room_members m WHERE m.roomId = r.id AND m.userId = ? AND m.completedAt IS NOT NULL)`, userId);
  }
  ticket(roomId: string): TicketCard {
    const room = this.room(roomId), task = this.task(room.taskId), memory = this.memory(roomId);
    const completedMembers = this.all<RoomMember>('SELECT * FROM room_members WHERE roomId = ? AND completedAt IS NOT NULL ORDER BY completedAt,userId', roomId)
      .map(member => ({ user: this.user(member.userId), completedAt: member.completedAt! }));
    const users = new Map(completedMembers.map(member => [member.user.id, member.user]));
    const timelineCheckIns = this.checkIns(roomId).filter(check => users.has(check.userId))
      .map(check => ({ ...check, user: users.get(check.userId)!, step: check.stepIndex === null ? null : task.steps[check.stepIndex] ?? null }));
    const heroImage = completedMembers.flatMap(member => timelineCheckIns.filter(check => check.userId === member.user.id).flatMap(check => check.images))[0] ?? task.coverImage;
    return { roomId, task: { id: task.id, title: task.title, type: task.type, tags: task.tags, district: task.district, coverImage: task.coverImage },
      heroImage, aiMemoryTitle: memory.title, memorySource: memory.source, memoryStatus: memory.status,
      completedAt: room.firstCompletedAt!, updatedAt: memory.updatedAt, completedMembers, timelineCheckIns };
  }
}
const stores = new Map<string, Store>();
export function getStore(dataDir = path.resolve(process.env.LINKUS_DATA_DIR ?? '.data')) {
  const root = path.resolve(dataDir);
  let store = stores.get(root);
  if (!store || store.closed) { store = new Store(root); stores.set(root, store); }
  return store;
}
export function closeStores() {
  for (const store of stores.values()) store.close();
  stores.clear();
}
