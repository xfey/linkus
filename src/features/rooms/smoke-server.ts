import { createServer } from 'vite';

// Fixture-only frontend host. No database, watcher supervisor, or shared cache.
const server = await createServer({
  cacheDir: 'src/features/rooms/.artifacts/vite',
  server: { host: '127.0.0.1', port: Number(process.env.PORT ?? 3103), strictPort: true },
});
await server.listen();
const close = () => { void server.close().then(() => process.exit(0)); };
process.once('SIGTERM', close);
process.once('SIGINT', close);
