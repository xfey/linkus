import { describe, expect, it } from 'vitest';
import type { RoomFeedItemDTO } from '../../../shared/contracts';
import { feedGrouping, mergeFeed } from './room-data';

const message = (id: string, createdAt: string, content = id): Extract<RoomFeedItemDTO, { kind: 'text' }> => ({ id, roomId: 'river', kind: 'text', userId: 'me', user: null, content, images: [], stepIndex: null, createdAt });
describe('room feed reconciliation', () => {
  it('groups adjacent messages from one author and starts a time group after five minutes', () => {
    const first = message('a', '2026-12-06T09:00:00Z');
    expect(feedGrouping(first)).toEqual({ showTime: true, grouped: false });
    expect(feedGrouping(message('b', '2026-12-06T09:01:00Z'), first)).toEqual({ showTime: false, grouped: true });
    expect(feedGrouping({ ...message('c', '2026-12-06T09:01:00Z'), userId: 'friend' }, first)).toEqual({ showTime: false, grouped: false });
    expect(feedGrouping({ ...message('assistant', '2026-12-06T09:01:00Z'), kind: 'assistant', userId: null, user: null }, first)).toEqual({ showTime: false, grouped: false });
    expect(feedGrouping(message('d', '2026-12-06T09:05:00Z'), first)).toEqual({ showTime: true, grouped: false });
  });
  it('keeps a just-sent message when an overlapping poll completes, without duplicating broadcasts', () => {
    const before = [message('a', '2026-12-06T09:00:00Z'), message('c', '2026-12-06T09:00:02Z')];
    const incoming = [message('b', '2026-12-06T09:00:01Z'), message('c', '2026-12-06T09:00:02Z', '服务器确认的短句')];
    const merged = mergeFeed(before, incoming);
    expect(merged.map(item => [item.id, item.content])).toEqual([['a', 'a'], ['b', 'b'], ['c', '服务器确认的短句']]);
    expect(before.map(item => item.content)).toEqual(['a', 'c']);
  });
  it('uses the ID to retain a deterministic order for simultaneous messages', () => {
    const time = '2026-12-06T09:00:00Z';
    expect(mergeFeed([message('c', time)], [message('b', time), message('a', time)]).map(item => item.id)).toEqual(['a', 'b', 'c']);
  });
});
