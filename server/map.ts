import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { Router } from 'express';

export interface MapSettings { key: string; securityJsCode: string; style: string }
const defaultStyle = 'amap://styles/whitesmoke';

/** Read on demand so filling in .amap.env takes effect without rebuilding/restarting. */
export async function readMapSettings({ env = process.env, root = process.cwd(), readLocalFile = env.NODE_ENV !== 'test' }:
  { env?: NodeJS.ProcessEnv; root?: string; readLocalFile?: boolean } = {}): Promise<MapSettings> {
  let local: NodeJS.ProcessEnv = {};
  if (readLocalFile) {
    try { local = parseEnv(await readFile(env.AMAP_ENV_FILE || path.resolve(root, '.amap.env'), 'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  const value = (name: string) => (env[name] ?? local[name] ?? '').trim();
  return { key: value('AMAP_KEY'), securityJsCode: (env.AMAP_SK ?? env.AMAP_SECURITY_JS_CODE ?? local.AMAP_SK ?? local.AMAP_SECURITY_JS_CODE ?? '').trim(),
    style: value('AMAP_STYLE') || defaultStyle };
}

export function createMapConfigRouter(readSettings = readMapSettings): Router {
  const router = Router();
  router.get('/map-config', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const config = await readSettings();
      res.json(config.key ? { provider: 'amap', key: config.key, serviceHost: '/_AMapService',
        style: config.style, hasSecurityProxy: Boolean(config.securityJsCode) } : { provider: 'osm' });
    } catch { res.json({ provider: 'osm' }); }
  });
  return router;
}

/** Mounted at /_AMapService, never at /api. Only official JS API proxy paths are accepted. */
export function createAMapServiceRouter({ readSettings = readMapSettings, fetchUpstream = fetch, timeoutMs = 5000 }:
  { readSettings?: () => Promise<MapSettings>; fetchUpstream?: typeof fetch; timeoutMs?: number } = {}): Router {
  const router = Router();
  router.use(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const pathname = req.url.split('?')[0]!;
    const host = pathname === '/v4/map/styles' ? 'webapi.amap.com'
      : /^\/v3\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(pathname) ? 'restapi.amap.com' : null;
    if (!host || !['GET', 'HEAD'].includes(req.method)) { res.sendStatus(404); return; }
    let settings: MapSettings;
    try { settings = await readSettings(); }
    catch { res.sendStatus(404); return; }
    if (!settings.securityJsCode) { res.sendStatus(404); return; }

    const url = new URL(`https://${host}${pathname}`);
    url.search = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    // Replace all variants/duplicates; callers cannot select or override the server secret.
    for (const key of [...url.searchParams.keys()]) if (key.toLowerCase() === 'jscode') url.searchParams.delete(key);
    url.searchParams.set('jscode', settings.securityJsCode);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    const disconnected = () => controller.abort();
    res.once('close', disconnected);
    try {
      const headers = new Headers();
      for (const name of ['accept', 'if-none-match', 'if-modified-since']) {
        const value = req.get(name);
        if (value) headers.set(name, value);
      }
      // Never forward cookies/authorization, follow redirects or expose upstream error URLs.
      const upstream = await fetchUpstream(url, { method: req.method, headers, redirect: 'manual', signal: controller.signal });
      if (!upstream.ok && upstream.status !== 304) {
        await upstream.body?.cancel();
        res.sendStatus(502); return;
      }
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (upstream.body) {
        const reader = upstream.body.getReader();
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > 8 * 1024 * 1024) { controller.abort(); throw new Error('Map response too large'); }
            chunks.push(value);
          }
        } finally { reader.releaseLock(); }
      }
      for (const name of ['content-type', 'cache-control', 'expires', 'etag', 'last-modified']) {
        const value = upstream.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      // AMap's JSONP endpoints can omit/mislabel Content-Type. Keep nosniff enabled
      // and identify the SDK's valid callback response as JavaScript explicitly.
      const callback = url.searchParams.get('callback');
      if (callback && /^[a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*$/.test(callback)) res.type('application/javascript');
      res.status(upstream.status).send(Buffer.concat(chunks));
    } catch {
      if (!res.destroyed) res.sendStatus(timedOut ? 504 : 502);
    } finally {
      clearTimeout(timer);
      res.off('close', disconnected);
    }
  });
  return router;
}
