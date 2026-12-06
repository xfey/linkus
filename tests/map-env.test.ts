import { expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import config from '../vite.config';

it('does not serve the server-only map env file through Vite, including /@fs URLs', async () => {
  const root = await mkdtemp(path.resolve('tests/.test-map-env-'));
  const server = await createServer({ configFile: false, root, logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, hmr: false, fs: config.server?.fs } });
  try {
    await writeFile(path.join(root, '.amap.env'), 'AMAP_SK=never-public\n');
    await writeFile(path.join(root, '.env'), 'AI_API_KEY=never-public\n');
    await server.listen();
    const address = server.httpServer!.address();
    if (!address || typeof address === 'string') throw new Error('No test listener');
    for (const filename of ['/.amap.env', '/.env', `/@fs${root}/.amap.env`]) {
      const response = await fetch(`http://127.0.0.1:${address.port}${filename}`);
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain('never-public');
    }
  } finally { await server.close(); await rm(root, { recursive: true, force: true }); }
});
