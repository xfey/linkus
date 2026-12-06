import { describe, expect, it } from 'vitest';
import type { TicketCard, User } from '../shared/contracts';
import { INTEREST_IDS } from '../shared/contracts';
import { calculateBadges } from './badges';

const user = (id: string): User => ({ id, nickname: id, avatar: '', interestTags: [], joinedAt: '2026-01-01T00:00:00.000Z' });
const ticket = (index: number): TicketCard => ({
  roomId: `room-${index}`,
  task: { id: `task-${index}`, type: index < 6 ? 'route' : 'anywhere', title: '', tags: [...INTEREST_IDS], district: null, coverImage: 'cover.webp' },
  heroImage: 'photo.webp', aiMemoryTitle: '', memorySource: 'local', memoryStatus: 'ready', completedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  completedMembers: ['me', ...Array.from({ length: 15 }, (_, n) => `friend-${n}`)].map(id => ({ user: user(id), completedAt: '2026-01-01T00:00:00.000Z' })),
  timelineCheckIns: [{ id: `check-${index}`, roomId: `room-${index}`, userId: 'me', user: user('me'), images: ['photo.webp'], note: '', stepIndex: null, step: null, createdAt: '2026-01-01T00:00:00.000Z' }],
});

describe('badge projection', () => {
  it('grants only the single early-explorer tier when there are no completed tickets or hosted rooms', () => {
    const badges = calculateBadges('me', [], 0);
    expect(badges.map(badge => badge.id)).toEqual(['early-explorer', 'places', 'routes', 'photo-places', 'anywhere', 'companions', 'creator', 'categories']);
    expect(badges.map(badge => badge.tier)).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('caps every series at three tiers, preserves same-tier order and deduplicates rooms, companions and tags', () => {
    const tickets = Array.from({ length: 12 }, (_, index) => ticket(index));
    const before = structuredClone(tickets);
    const badges = calculateBadges('me', [...tickets, tickets[0]!], 8);
    expect(badges.map(({ id, current, tier }) => [id, current, tier])).toEqual([
      ['places', 12, 3], ['routes', 6, 3], ['photo-places', 12, 3], ['anywhere', 6, 3],
      ['companions', 15, 3], ['creator', 8, 3], ['categories', 8, 3], ['early-explorer', 1, 1],
    ]);
    expect(tickets).toEqual(before);
  });

  it('ignores tickets where only other people completed, even if accidentally supplied by a caller', () => {
    const otherTicket = ticket(0);
    otherTicket.completedMembers = otherTicket.completedMembers.filter(member => member.user.id !== 'me');
    expect(calculateBadges('me', [otherTicket], 0)).toEqual(calculateBadges('me', [], 0));
  });
});
