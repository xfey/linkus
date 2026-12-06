import type { BadgeProgressDTO, TicketCard } from '../shared/contracts';

/** Pure projection of tickets the user personally completed; never grants shared seed history. */
export function calculateBadges(userId: string, tickets: readonly TicketCard[], completedHostedRoomCount: number): BadgeProgressDTO[] {
  const completed = [...new Map(tickets.filter(ticket => ticket.completedMembers.some(member => member.user.id === userId && member.completedAt))
    .map(ticket => [ticket.roomId, ticket])).values()];
  const tasks = new Set(completed.map(ticket => ticket.task.id));
  const companions = new Set(completed.flatMap(ticket => ticket.completedMembers.map(member => member.user.id)));
  companions.delete(userId);
  const tags = new Set(completed.flatMap(ticket => ticket.task.tags));

  // This array is also the stable tie-break order, including locked badges.
  const badges: Omit<BadgeProgressDTO, 'tier'>[] = [
    { id: 'early-explorer', name: '最初的同行者', icon: 'sparkle.png', condition: '早期加入「碰头」的同行者', targets: null, current: 1 },
    { id: 'places', name: '城市足迹', icon: 'shoeprints.fill.png', condition: '完成不同的微任务', targets: [1, 3, 8], current: tasks.size },
    { id: 'routes', name: '漫游路线', icon: 'map.png', condition: '完成路线类任务', targets: [1, 3, 6], current: completed.filter(ticket => ticket.task.type === 'route').length },
    { id: 'photo-places', name: '留影时刻', icon: 'camera.png', condition: '在完成的任务中留下实拍照片', targets: [1, 5, 12],
      current: completed.reduce((sum, ticket) => sum + ticket.timelineCheckIns.reduce((photos, checkIn) => photos + checkIn.images.length, 0), 0) },
    { id: 'anywhere', name: '天涯共此时', icon: 'globe.europe.africa.png', condition: '完成不限地点共时任务', targets: [1, 3, 6], current: completed.filter(ticket => ticket.task.type === 'anywhere').length },
    { id: 'companions', name: '一路同行', icon: 'person.2.png', condition: '与不同队友共同完成任务', targets: [2, 6, 15], current: companions.size },
    { id: 'creator', name: '新玩法发起人', icon: 'paperplane.png', condition: '发起新玩法或发起新队伍', targets: [1, 3, 6], current: completedHostedRoomCount },
    { id: 'categories', name: '多面视角', icon: 'square.grid.2x2.png', condition: '体验不同兴趣主题的微任务', targets: [2, 4, 6], current: tags.size },
  ];
  return badges.map(badge => ({ ...badge,
    tier: (badge.targets === null ? 1 : badge.targets.filter(target => badge.current >= target).length) as BadgeProgressDTO['tier'],
  })).sort((a, b) => b.tier - a.tier);
}
