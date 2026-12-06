import path from 'node:path';
import express from 'express';
import { createHttpApp } from './http';

const app = createHttpApp();
const clientDir = path.resolve('dist/client');
app.use(express.static(clientDir, { index: false }));
app.get('/{*path}', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(clientDir, 'index.html')); });
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';
const server = app.listen(port, host, () => console.log(`LinkUs: http://${host}:${port}`));
process.once('SIGTERM', () => server.close(() => process.exit(0)));
process.once('SIGINT', () => server.close(() => process.exit(0)));
