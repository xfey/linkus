import { createServer } from 'node:http';
import fs from 'node:fs/promises';
import { createServer as createViteServer } from 'vite';
import { createHttpApp } from './http';

const app = createHttpApp();
const server = createServer(app);
const vite = await createViteServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'custom' });
app.use(vite.middlewares);
app.get('/{*path}', async (req, res, next) => {
  try {
    const template = await fs.readFile('index.html', 'utf8');
    res.status(200).type('html').send(await vite.transformIndexHtml(req.originalUrl, template));
  } catch (error) { if (error instanceof Error) vite.ssrFixStacktrace(error); next(error); }
});
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';
server.listen(port, host, () => console.log(`LinkUs development: http://${host}:${port}`));
const close = () => { void vite.close().then(() => server.close(() => process.exit(0))); };
process.once('SIGTERM', close);
process.once('SIGINT', close);
