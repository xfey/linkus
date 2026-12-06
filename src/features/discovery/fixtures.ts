/** Browser-smoke data only. Production pages never import this module. */
import type { CatalogDTO, CreateRoomRequest, RoomDetailDTO, RoomSummaryDTO, Task, TaskDiscoveryDTO, TaskFilters, TaskListDTO, TicketSummaryDTO, User } from '../../../shared/contracts';

export const catalog: CatalogDTO = {
  interests: [
    { id: 'walk', label: '压马路', subtitle: '城市漫步', icon: 'Footprints' },
    { id: 'photo', label: '随手拍', subtitle: '街头摄影', icon: 'Camera' },
    { id: 'shops', label: '逛小店', subtitle: '独立好物', icon: 'Store' },
    { id: 'books', label: '翻翻书', subtitle: '独立书屋', icon: 'BookOpen' },
    { id: 'coffee', label: '喝一杯', subtitle: '咖啡微醺', icon: 'Coffee' },
    { id: 'nature', label: '看花草', subtitle: '自然观察', icon: 'Leaf' },
    { id: 'breeze', label: '吹吹风', subtitle: '江边放空', icon: 'Wind' },
    { id: 'night', label: '夜猫子', subtitle: '深夜同行', icon: 'Moon' },
  ],
  avatars: ['阿满', '小陈', '林夕', '阿若'].map((label, index) => ({ id: `avatar-${index}`, label, url: `/seed/b-fixture/avatar-${index}.svg` })),
};
const now = Date.now();
const past = new Date(now - 600_000).toISOString();
export const friend: User = { id: 'friend', nickname: '小陈', avatar: catalog.avatars[1]!.url, interestTags: ['walk', 'photo'], joinedAt: new Date(now - 12 * 86400_000).toISOString() };
const companion: User = { ...friend, id: 'companion', nickname: '林夕', avatar: catalog.avatars[2]!.url };
const routeTask: Task = {
  id: 'river', title: '苏州河傍晚追落日 3 站', hook: '趁天还没黑，找三个刚好接住晚霞的角落。',
  type: 'route', tags: ['walk', 'photo', 'coffee'], district: '虹口', durationMin: 75, capacityRange: [2, 4], coverImage: '/seed/b-fixture/river.webp', suggestedStartLabel: '傍晚',
  icebreakerPrompt: '沿河走走，交换今天路上最开心的小事。', submissionPrompt: '拍一张晚霞，顺手记一句。',
  steps: [
    { id: 'bridge', name: '外白渡桥', coordinate: { lng: 121.485, lat: 31.245 }, prompt: '拍一张江面', icebreakerPrompt: '今天的心情像什么天气？' },
    { id: 'museum', name: '邮政博物馆', coordinate: { lng: 121.481, lat: 31.246 }, prompt: '找一处倒影', icebreakerPrompt: '最喜欢上海的哪个角落？' },
    { id: 'valley', name: '樱花谷', coordinate: { lng: 121.475, lat: 31.247 }, prompt: '等路灯亮起来', icebreakerPrompt: '今天最开心的小事？' },
  ],
};
const landmarkTask: Task = {
  ...routeTask, id: 'leaves', title: '武康路凑齐 5 种颜色的落叶', hook: '低头捡五种颜色的秋天，拼张色卡。', type: 'landmark', tags: ['nature', 'walk', 'photo'], district: '徐汇', durationMin: 45, coverImage: '/seed/b-fixture/street.webp',
  steps: [{ ...routeTask.steps[0], id: 'wukang', name: '武康路', coordinate: { lng: 121.438, lat: 31.206 } }],
};
const anywhereTask: Task = {
  ...routeTask, id: 'night', title: '今晚，拍张身边的城市角落', hook: '不用出门，留住今晚最合心境的一角。', type: 'anywhere', tags: ['night', 'photo', 'breeze'], district: null, durationMin: 20, capacityRange: [2, 6], steps: [],
};
export const tasks = [routeTask, landmarkTask, anywhereTask];
export const rooms: RoomSummaryDTO[] = ['open', 'full'].map((id, index) => ({
  room: { id, taskId: routeTask.id, hostUserId: friend.id, startTime: new Date(now + (index + 1) * 3600_000).toISOString(), capacity: index === 0 ? 3 : 2, meetupNote: index === 0 ? '桥北口碰头，手里拿着咖啡' : '', status: 'recruiting', firstCompletedAt: null, autoCloseAt: null },
  task: routeTask,
  members: [friend, companion].map((user, memberIndex) => ({ user, member: { roomId: id, userId: user.id, role: memberIndex === 0 ? 'host' : 'member', status: 'joined', joinedAt: past, completedAt: null } })),
  memberCount: 2, seatsLeft: index === 0 ? 1 : 0, myMembership: null, latestFeedItem: null,
}));
export const ticket: TicketSummaryDTO = {
  roomId: 'history', task: routeTask, heroImage: routeTask.coverImage, aiMemoryTitle: '晚霞落在外白渡桥的第七分钟',
  completedAt: past, updatedAt: past, memorySource: 'local', memoryStatus: 'ready', completedMembers: [{ user: friend, completedAt: past }, { user: companion, completedAt: past }],
};
export function taskList(filters: TaskFilters = {}): TaskListDTO {
  const entries: TaskDiscoveryDTO[] = tasks.map(task => ({ task, activity: {
    recruitingRoomCount: task.id === routeTask.id ? 1 : 0,
    nextRoom: task.id === routeTask.id ? rooms[0]! : null,
    footprintCount: task.id === routeTask.id ? 1 : 0,
    latestCompletion: task.id === routeTask.id ? { user: friend, completedAt: past, ticketRoomId: ticket.roomId } : null,
  } }));
  const matches = ({ task, activity }: TaskDiscoveryDTO, omit?: 'types' | 'tags') =>
    (omit === 'types' || !filters.types?.length || filters.types.includes(task.type)) &&
    (omit === 'tags' || !filters.tags?.length || filters.tags.some(tag => task.tags.includes(tag))) &&
    (!filters.recruitingOnly || activity.recruitingRoomCount > 0) &&
    (!filters.duration || (filters.duration === 'under45' ? task.durationMin <= 45 : filters.duration === 'under60' ? task.durationMin <= 60 : task.durationMin > 60)) &&
    (!filters.participation || (filters.participation === 'solo' ? task.capacityRange[0] <= 1 : task.capacityRange[1] >= 2));
  const items = entries.filter(item => matches(item));
  return { items, total: items.length, nextCursor: null, facets: {
    types: { route: 0, landmark: 0, anywhere: 0, ...Object.fromEntries(['route', 'landmark', 'anywhere'].map(type => [type, entries.filter(item => matches(item, 'types') && item.task.type === type).length])) },
    tags: Object.fromEntries(catalog.interests.map(tag => [tag.id, entries.filter(item => matches(item, 'tags') && item.task.tags.includes(tag.id)).length])) as TaskListDTO['facets']['tags'],
  } };
}
export function roomDetail(user: User, input?: CreateRoomRequest): RoomDetailDTO {
  const room = input ? { ...rooms[0]!.room, ...input, id: 'created', hostUserId: user.id, meetupNote: input.meetupNote ?? '' } : rooms[0]!.room;
  const membership = { roomId: room.id, userId: user.id, role: input ? 'host' as const : 'member' as const, status: 'joined' as const, joinedAt: new Date().toISOString(), completedAt: null };
  return { room, task: tasks.find(task => task.id === room.taskId)!, members: [...(input ? [] : rooms[0]!.members), { user, member: membership }], myMembership: membership, myCheckIns: [], ticketRoomId: null,
    permissions: { canJoin: false, canChat: true, canCheckIn: true, canComplete: false, canLeave: true, removableUserIds: [] } };
}
