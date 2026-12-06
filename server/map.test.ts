import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from 'node:http';
import express from 'express';
import { createHttpApp } from '../tools/http';
import { createAMapServiceRouter, readMapSettings } from './map';
import { closeStores } from './store';

const httpFetch = globalThis.fetch;
let root: string;
let server: Server | undefined;
let origin: string;
const upstream = vi.fn<typeof fetch>();

async function serve(app = createHttpApp()) {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test listener');
  origin = `http://127.0.0.1:${address.port}`;
}
beforeEach(async () => {
  root = await mkdtemp(path.resolve('server/.test-map-'));
  for (const key of ['AMAP_KEY', 'AMAP_SK', 'AMAP_SECURITY_JS_CODE', 'AMAP_STYLE', 'AMAP_ENV_FILE']) vi.stubEnv(key, undefined);
  vi.stubEnv('LINKUS_DATA_DIR', root);
  vi.stubGlobal('fetch', upstream);
  upstream.mockReset().mockResolvedValue(new Response('{}', { headers: { 'content-type': 'application/json' } }));
});
afterEach(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    server = undefined;
  }
  closeStores();
  vi.unstubAllEnvs(); vi.unstubAllGlobals();
  await rm(root, { recursive: true, force: true });
});

describe('public map configuration and server-only secrets', () => {
  it('defaults to OSM without credentials, independently of the session', async () => {
    await serve();
    const response = await httpFetch(`${origin}/api/map-config`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ provider: 'osm' });
    expect(upstream).not.toHaveBeenCalled();
  });
  it.each(['AMAP_SK', 'AMAP_SECURITY_JS_CODE'])('publishes the JS key but never %s, with or without a session', async name => {
    vi.stubEnv('AMAP_KEY', 'public-js-key'); vi.stubEnv(name, 'server-only-secret');
    await serve();
    const session = await httpFetch(`${origin}/api/session`, { method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ nickname: '地图测试', avatar: '/seed/avatar_aman.webp', interestTags: ['walk', 'photo'] }) });
    expect(session.status).toBe(201);
    for (const cookie of ['', session.headers.get('set-cookie')!.split(';')[0]!]) {
      const response = await httpFetch(`${origin}/api/map-config`, { headers: { cookie } });
      const text = await response.text();
      expect(text).not.toContain('server-only-secret');
      expect(text).not.toMatch(/AMAP_SK|AMAP_SECURITY_JS_CODE|securityJsCode/);
      expect(JSON.parse(text)).toEqual({ provider: 'amap', key: 'public-js-key', serviceHost: '/_AMapService',
        style: 'amap://styles/whitesmoke', hasSecurityProxy: true });
    }
  });
  it('supports key-only configuration and a custom style', async () => {
    vi.stubEnv('AMAP_KEY', 'public-js-key'); vi.stubEnv('AMAP_STYLE', 'amap://styles/custom');
    await serve();
    expect(await (await httpFetch(`${origin}/api/map-config`)).json()).toMatchObject({ provider: 'amap', hasSecurityProxy: false, style: 'amap://styles/custom' });
    expect((await httpFetch(`${origin}/_AMapService/v3/place/text`)).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
  it('reads files on demand, honors an explicit path and env precedence, and isolates tests by default', async () => {
    const file = path.join(root, '.amap.env');
    await writeFile(file, 'AMAP_KEY=file-key\nAMAP_SK="file-secret"\nAMAP_STYLE=amap://styles/whitesmoke\n');
    expect(await readMapSettings({ root, env: { NODE_ENV: 'test', AMAP_ENV_FILE: file } })).toMatchObject({ key: '', securityJsCode: '' });
    expect(await readMapSettings({ root, env: { NODE_ENV: 'production' } })).toMatchObject({ key: 'file-key', securityJsCode: 'file-secret' });
    expect(await readMapSettings({ env: { NODE_ENV: 'production', AMAP_ENV_FILE: file, AMAP_KEY: 'env-key', AMAP_SECURITY_JS_CODE: 'env-secret' } }))
      .toMatchObject({ key: 'env-key', securityJsCode: 'env-secret' });
    expect(await readMapSettings({ root, env: { AMAP_SK: 'preferred', AMAP_SECURITY_JS_CODE: 'legacy' } })).toMatchObject({ securityJsCode: 'preferred' });
    await writeFile(file, 'AMAP_KEY=updated-key\nAMAP_SECURITY_JS_CODE=legacy-file-secret\n');
    expect(await readMapSettings({ env: { AMAP_ENV_FILE: file } })).toMatchObject({ key: 'updated-key', securityJsCode: 'legacy-file-secret' });
  });
});

describe('official AMap service proxy', () => {
  it('maps style and v3 requests, replaces jscode, and forwards only required headers', async () => {
    vi.stubEnv('AMAP_SK', 'secret+with&symbols');
    await serve();
    for (const [pathname, host] of [['/v4/map/styles', 'webapi.amap.com'], ['/v3/place/text', 'restapi.amap.com']]) {
      upstream.mockResolvedValueOnce(new Response('map payload', { headers: { 'content-type': 'application/javascript', 'cache-control': 'public, max-age=60',
        etag: '"map-v1"', 'set-cookie': 'never=forward', 'content-encoding': 'gzip', 'content-length': '999' } }));
      const response = await httpFetch(`${origin}/_AMapService${pathname}?key=public&callback=mapReady&jscode=attacker&JSCODE=also-attacker`,
        { headers: { cookie: 'session=private', authorization: 'Bearer private', accept: 'application/javascript', 'if-none-match': '"old"' } });
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('map payload');
      expect(response.headers.get('cache-control')).toBe('public, max-age=60');
      expect(response.headers.get('etag')).toBe('"map-v1"');
      expect(response.headers.get('content-type')).toContain('application/javascript');
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(response.headers.get('content-encoding')).toBeNull();
      const [url, init] = upstream.mock.calls.at(-1)!;
      const target = new URL(String(url));
      expect(target.origin).toBe(`https://${host}`);
      expect(target.pathname).toBe(pathname);
      expect(target.searchParams.getAll('jscode')).toEqual(['secret+with&symbols']);
      expect(target.searchParams.has('JSCODE')).toBe(false);
      expect(target.searchParams.get('callback')).toBe('mapReady');
      expect(init?.redirect).toBe('manual');
      const headers = new Headers(init?.headers);
      expect(headers.get('cookie')).toBeNull(); expect(headers.get('authorization')).toBeNull();
      expect(headers.get('if-none-match')).toBe('"old"');
    }
  });
  it('rejects unlisted paths, encoded traversal, arbitrary hosts and non-read methods before fetching', async () => {
    vi.stubEnv('AMAP_SK', 'server-secret');
    await serve();
    for (const pathname of ['', '/v4/map/other', '/v4/map/styles/extra', '/v5/place/text', '/v3', '/v3//evil', '/v3/%2e%2e%2fadmin',
      '/v3/%252e%252e/admin', '/v3/http://127.0.0.1', '//evil.example/v3/place/text']) {
      expect((await httpFetch(`${origin}/_AMapService${pathname}`)).status).toBe(404);
    }
    expect((await httpFetch(`${origin}/_AMapService/v3/place/text`, { method: 'POST' })).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
  it('serves official JSONP with an executable MIME type while keeping nosniff protection', async () => {
    vi.stubEnv('AMAP_SK', 'server-secret');
    await serve();
    upstream.mockResolvedValueOnce(new Response('jsonp_123({"status":"1"})', { headers: { 'content-type': 'application/octet-stream' } }));
    const response = await httpFetch(`${origin}/_AMapService/v3/log/init?callback=jsonp_123`);
    expect(response.headers.get('content-type')).toContain('application/javascript');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toBe('jsonp_123({"status":"1"})');
  });
  it('does not follow redirects or disclose upstream error bodies', async () => {
    vi.stubEnv('AMAP_SK', 'server-secret');
    await serve();
    for (const status of [302, 403, 500]) {
      upstream.mockResolvedValueOnce(new Response('server-secret', { status, headers: { location: 'http://127.0.0.1/private' } }));
      const response = await httpFetch(`${origin}/_AMapService/v3/place/text`);
      expect(response.status).toBe(502);
      expect(await response.text()).not.toContain('server-secret');
      expect(response.headers.get('location')).toBeNull();
    }
    expect(upstream).toHaveBeenCalledTimes(3);
  });
  it('limits upstream wait time, including the response body, and cleans up on network failures', async () => {
    const app = express();
    app.use('/_AMapService', createAMapServiceRouter({ timeoutMs: 20, fetchUpstream: upstream,
      readSettings: async () => ({ key: 'public', securityJsCode: 'secret', style: '' }) }));
    await serve(app);
    upstream.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('private upstream URL')));
    }));
    expect((await httpFetch(`${origin}/_AMapService/v3/place/text`)).status).toBe(504);
    upstream.mockImplementationOnce(async (_url, init) => new Response(new ReadableStream({ start(controller) {
      init?.signal?.addEventListener('abort', () => controller.error(new Error('body timeout')));
    } })));
    expect((await httpFetch(`${origin}/_AMapService/v3/place/text`)).status).toBe(504);
    upstream.mockResolvedValueOnce(new Response(new Uint8Array(8 * 1024 * 1024 + 1)));
    expect((await httpFetch(`${origin}/_AMapService/v3/place/text`)).status).toBe(502);
    upstream.mockRejectedValueOnce(new Error('private upstream URL'));
    const response = await httpFetch(`${origin}/_AMapService/v3/place/text`);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain('private');
  });
});
