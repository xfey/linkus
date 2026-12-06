import { describe, expect, it } from 'vitest';
import type { GeoPoint } from '../../../shared/contracts';
import { gcj02ToWgs84, wgs84ToGcj02 } from './geo';

const metres = (a: GeoPoint, b: GeoPoint) => Math.hypot((a.lat - b.lat) * 111320,
  (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
const landmarks = [
  ['武康大楼', { lng: 121.433729, lat: 31.206256 }],
  ['漕河泾开发区', { lng: 121.4005, lat: 31.1695 }],
  ['外白渡桥', { lng: 121.4904, lat: 31.2455 }],
  ['西岸艺术中心', { lng: 121.457005, lat: 31.169319 }],
] as const;

describe('WGS84 / GCJ-02 at Shanghai landmarks', () => {
  it.each(landmarks)('%s shifts east/south by hundreds of metres and round-trips within one metre', (_name, point) => {
    const saved = { ...point };
    const gcj = wgs84ToGcj02(point);
    expect(gcj.lng).toBeGreaterThan(point.lng);
    expect(gcj.lat).toBeLessThan(point.lat);
    expect(metres(point, gcj)).toBeGreaterThan(350);
    expect(metres(point, gcj)).toBeLessThan(650);
    expect(metres(gcj02ToWgs84(gcj), point)).toBeLessThan(1);
    // A clicked GCJ-02 point must also survive saving and displaying again.
    expect(metres(wgs84ToGcj02(gcj02ToWgs84(point)), point)).toBeLessThan(1);
    expect(point).toEqual(saved);
  });
  it('keeps points outside China unchanged in either direction', () => {
    for (const point of [{ lng: -0.1276, lat: 51.5072 }, { lng: 151.2093, lat: -33.8688 }]) {
      expect(wgs84ToGcj02(point)).toEqual(point);
      expect(gcj02ToWgs84(point)).toEqual(point);
    }
  });
  it('is accurate across the whole Shanghai map viewport, not just the seed coordinates', () => {
    for (let lat = 30.6; lat <= 31.9; lat += .1) for (let lng = 120.8; lng <= 122.1; lng += .1) {
      const point = { lng, lat };
      expect(metres(gcj02ToWgs84(wgs84ToGcj02(point)), point)).toBeLessThan(1);
    }
  });
});
