import { describe, expect, it } from 'vitest';
import type { RoomFeedItemDTO } from '../../../shared/contracts';
import { mergeFeed } from './room-data';
import { localProjection } from './ShanghaiMap';

const message = (id: string, createdAt: string, content = id): RoomFeedItemDTO => ({ id, roomId: 'river', kind: 'text', userId: 'me', user: null, content, images: [], stepIndex: null, createdAt });
describe('room feed reconciliation', () => {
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
describe('Shanghai local map', () => {
  it('preserves east/north orientation and fits the full route with touch space at the edges', () => {
    const points = [{ lng: 121.4849, lat: 31.2419 }, { lng: 121.4795, lat: 31.2436 }, { lng: 121.4745, lat: 31.2446 }];
    const projection = localProjection(points);
    const mapped = points.map(projection.project);
    expect(mapped[0]!.x).toBeGreaterThan(mapped[2]!.x);
    expect(mapped[0]!.y).toBeGreaterThan(mapped[2]!.y);
    expect(mapped.every(point => point.x >= 44 - 1e-6 && point.x <= 316 + 1e-6 && point.y >= 44 - 1e-6 && point.y <= 196 + 1e-6)).toBe(true);
  });
  it('centers one landmark without dividing by a zero-size bounding box', () => {
    const point = { lng: 121.432, lat: 31.207 };
    expect(localProjection([point]).project(point)).toEqual({ x: 180, y: 120 });
  });
});
