import type { InterestTag, PageQuery, Room, RoomSummaryDTO, Task, TaskDiscoveryDTO, TaskFilters, TaskListDTO, TaskListQuery, TicketSummaryDTO, User } from '../shared/contracts';
import { INTEREST_IDS } from '../shared/contracts';
import { Cursors, compare } from './cursors';
import type { Store } from './store';

const featuredTaskRank = new Map<string, number>([
  ['wukang-leaves', 0], ['sinan-clue', 1], ['new-year-eve', 2], ['anfu-gems', 3],
]);

export class Discovery {
  readonly cursors: Cursors;
  constructor(private store: Store) { this.cursors = new Cursors(store.cursorSecret); }
  openRooms(taskId: string, userId: string | null) {
    return this.store.all<Room>("SELECT * FROM rooms WHERE taskId = ? AND status != 'closed' ORDER BY startTime,id", taskId)
      .map(room => this.store.summary(room, userId));
  }
  activity(task: Task, userId: string | null): TaskDiscoveryDTO {
    const rooms = this.openRooms(task.id, userId);
    const latest = this.store.one<{ userId: string; completedAt: string; roomId: string }>(`SELECT m.userId,m.completedAt,m.roomId FROM room_members m
      JOIN rooms r ON r.id = m.roomId WHERE r.taskId = ? AND m.completedAt IS NOT NULL ORDER BY m.completedAt DESC,m.roomId DESC,m.userId DESC LIMIT 1`, task.id);
    const footprintCount = this.store.one<{ count: number }>('SELECT count(*) AS count FROM rooms WHERE taskId = ? AND firstCompletedAt IS NOT NULL', task.id)!.count;
    const next = rooms[0];
    return { task, activity: { recruitingRoomCount: rooms.length,
      nextRoom: next ? { room: next.room, members: next.members, seatsLeft: next.seatsLeft } : null,
      footprintCount, latestCompletion: latest ? { user: this.store.user(latest.userId), completedAt: latest.completedAt, ticketRoomId: latest.roomId } : null } };
  }
  tasks(query: TaskListQuery, user: User | null): TaskListDTO {
    const all = this.store.tasks().map(task => this.activity(task, user?.id ?? null));
    const matches = ({ task, activity }: TaskDiscoveryDTO, exclude?: keyof TaskFilters) =>
      (exclude === 'types' || !query.types?.length || query.types.includes(task.type)) &&
      (exclude === 'tags' || !query.tags?.length || task.tags.some(tag => query.tags!.includes(tag))) &&
      (!query.participation || (query.participation === 'solo' ? task.capacityRange[0] <= 1 : task.capacityRange[1] >= 2)) &&
      (!query.duration || (query.duration === 'under45' ? task.durationMin <= 45 : query.duration === 'under60' ? task.durationMin <= 60 : task.durationMin > 60)) &&
      (!query.recruitingOnly || activity.recruitingRoomCount > 0);
    const historyTags = Object.fromEntries(INTEREST_IDS.map(tag => [tag, 0])) as Record<InterestTag, number>;
    if (user) {
      const recent = this.store.all<{ taskId: string }>(`SELECT r.taskId FROM room_members m JOIN rooms r ON r.id = m.roomId
        WHERE m.userId = ? AND m.completedAt IS NOT NULL ORDER BY m.completedAt DESC,m.roomId DESC LIMIT 20`, user.id);
      for (const row of recent) for (const tag of this.store.task(row.taskId).tags) historyTags[tag] = Math.min(5, historyTags[tag] + 1);
    }
    const score = (task: Task) => task.tags.reduce((sum, tag) => sum + (user?.interestTags.includes(tag) ? 3 : 0) + historyTags[tag], 0);
    const scope = { kind: 'tasks', order: 'featured-v1', userId: user?.id ?? null,
      filters: { types: [...new Set(query.types ?? [])].sort(), tags: [...new Set(query.tags ?? [])].sort(), participation: query.participation ?? null, duration: query.duration ?? null, recruitingOnly: query.recruitingOnly ?? false } };
    const page = this.cursors.page(all.filter(item => matches(item)), query, scope,
      item => [featuredTaskRank.get(item.task.id) ?? featuredTaskRank.size, score(item.task), item.activity.recruitingRoomCount > 0 ? 1 : 0, item.task.id],
      (a, b) => compare(a[0]!, b[0]!) || compare(b[1]!, a[1]!) || compare(b[2]!, a[2]!) || compare(a[3]!, b[3]!));
    return { ...page, facets: {
      types: Object.fromEntries(['route', 'landmark', 'anywhere'].map(type => [type, all.filter(item => matches(item, 'types') && item.task.type === type).length])) as TaskListDTO['facets']['types'],
      tags: Object.fromEntries(INTEREST_IDS.map(tag => [tag, all.filter(item => matches(item, 'tags') && item.task.tags.includes(tag)).length])) as TaskListDTO['facets']['tags'],
    } };
  }
  rooms(taskId: string, query: PageQuery, userId: string | null) {
    this.store.task(taskId);
    return this.cursors.page(this.openRooms(taskId, userId), query, { kind: 'rooms', taskId, userId },
      (item: RoomSummaryDTO) => [item.room.startTime, item.room.id], (a, b) => compare(a[0]!, b[0]!) || compare(a[1]!, b[1]!));
  }
  tickets(kind: 'task' | 'user', id: string, query: PageQuery, userId: string | null) {
    if (kind === 'task') this.store.task(id); else this.store.user(id);
    const rows = kind === 'task'
      ? this.store.all<{ id: string }>('SELECT id FROM rooms WHERE taskId = ? AND firstCompletedAt IS NOT NULL', id)
      : this.store.userTicketRooms(id);
    const items = rows.map(row => {
      const { timelineCheckIns: _timeline, ...summary } = this.store.ticket(row.id);
      return summary;
    });
    return this.cursors.page<TicketSummaryDTO>(items, query, { kind: `${kind}-tickets`, id, userId }, item => [item.completedAt, item.roomId],
      (a, b) => compare(b[0]!, a[0]!) || compare(b[1]!, a[1]!));
  }
}
