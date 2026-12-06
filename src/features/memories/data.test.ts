import { afterEach, describe, expect, it, vi } from 'vitest';
import { joinedDays, timelineGroups } from './data';
import { newcomer, ticket } from './smoke/fixtures';

afterEach(() => vi.useRealTimers());

describe('ticket timeline semantics', () => {
  it('orders by time/id and excludes records without a completed participant', () => {
    const first = ticket.timelineCheckIns[2]!;
    const result = timelineGroups({ ...ticket, timelineCheckIns: [
      ...ticket.timelineCheckIns,
      { ...first, id: 'z', userId: newcomer.id, user: newcomer },
      { ...first, id: 'aa' },
    ] });
    expect(result.map(group => ({ time: group.time, station: group.station, ids: group.items.map(item => item.id) }))).toEqual([
      { time: '17:42', station: '站 1 外白渡桥北口', ids: ['a', 'aa', 'b'] },
      { time: '18:18', station: '站 2 邮政博物馆对面河岸', ids: ['c'] },
    ]);
  });

  it('keeps separate Shanghai dates and omits route labels for other task shapes', () => {
    const first = ticket.timelineCheckIns[2]!;
    for (const type of ['landmark', 'anywhere'] as const) {
      const groups = timelineGroups({ ...ticket, task: { ...ticket.task, type }, timelineCheckIns: [
        { ...first, id: 'next', createdAt: '2026-12-07T09:42:00Z' }, first,
      ] });
      expect(groups.map(group => [group.date, group.time, group.station])).toEqual([
        ['2026.12.06', '17:42', null], ['2026.12.07', '17:42', null],
      ]);
    }
  });

  it('counts joining days at Shanghai midnight, with day one as the minimum', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T16:00:00Z'));
    expect(joinedDays('2026-12-06T15:59:00Z')).toBe(2);
    expect(joinedDays('2026-12-06T16:00:00Z')).toBe(1);
    expect(joinedDays('2026-12-08T00:00:00Z')).toBe(1);
  });
});
