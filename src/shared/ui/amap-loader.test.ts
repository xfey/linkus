import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AMapConfig, AMapSDK } from './amap-loader';

const config: AMapConfig = { provider: 'amap', key: 'public/key', serviceHost: '/_AMapService', style: 'amap://styles/whitesmoke', hasSecurityProxy: true };
let scripts: { src: string; onload: (() => void) | null; onerror: (() => void) | null; remove: ReturnType<typeof vi.fn> }[];
beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); scripts = [];
  vi.stubGlobal('window', { location: { origin: 'https://linkus.example' } });
  vi.stubGlobal('document', {
    createElement: () => ({ src: '', onload: null, onerror: null, remove: vi.fn() }),
    head: { append: (script: typeof scripts[number]) => {
      expect(window._AMapSecurityConfig).toEqual({ serviceHost: 'https://linkus.example/_AMapService' });
      scripts.push(script);
    } },
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('shares configuration requests and does not load any SDK for OSM', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{"provider":"osm"}'));
  vi.stubGlobal('fetch', fetch);
  const { loadMapConfig } = await import('./amap-loader');
  expect(await Promise.all([loadMapConfig(), loadMapConfig()])).toEqual([{ provider: 'osm' }, { provider: 'osm' }]);
  expect(fetch).toHaveBeenCalledTimes(1); expect(scripts).toHaveLength(0);
});
it('treats invalid configuration and a network timeout as OSM', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...config, serviceHost: 'https://untrusted.example' }))));
  expect(await (await import('./amap-loader')).loadMapConfig()).toEqual({ provider: 'osm' });
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(new Error('timeout')));
  })));
  const pending = (await import('./amap-loader')).loadMapConfig();
  await vi.advanceTimersByTimeAsync(2500);
  expect(await pending).toEqual({ provider: 'osm' });
});
it('sets the security proxy before inserting one SDK script and shares the resolved SDK', async () => {
  const { loadAMap } = await import('./amap-loader');
  const first = loadAMap(config), second = loadAMap(config);
  expect(first).toBe(second); expect(scripts).toHaveLength(1);
  expect(scripts[0]!.src).toBe('https://webapi.amap.com/maps?v=2.0&key=public%2Fkey');
  const sdk = {} as AMapSDK;
  window.AMap = sdk; scripts[0]!.onload!();
  expect(await first).toBe(sdk); expect(await loadAMap(config)).toBe(sdk);
  expect(vi.getTimerCount()).toBe(0);
});
it.each(['error', 'timeout', 'missing namespace'])('rejects %s once so every map can fall back without repeated SDK requests', async failure => {
  const { loadAMap } = await import('./amap-loader');
  const pending = loadAMap(config);
  const rejection = expect(pending).rejects.toThrow('AMap unavailable');
  if (failure === 'error') scripts[0]!.onerror!();
  else if (failure === 'timeout') await vi.advanceTimersByTimeAsync(6000);
  else scripts[0]!.onload!();
  await rejection;
  expect(loadAMap(config)).toBe(pending); expect(scripts).toHaveLength(1);
  expect(scripts[0]!.remove).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
