import { randomUUID } from 'node:crypto';
import path from 'node:path';
import express from 'express';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { createAMapServiceRouter, createApiRouter } from '../server/index';
import type { ApiFailure } from '../shared/contracts';

export function createHttpApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => { res.locals.requestId = randomUUID(); res.setHeader('X-Content-Type-Options', 'nosniff'); next(); });
  app.use('/_AMapService', createAMapServiceRouter());
  app.use('/api', express.json({ limit: '64kb' }));
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); }, createApiRouter(), notFound);
  const dataRoot = path.resolve(process.env.LINKUS_DATA_DIR ?? '.data');
  app.use('/uploads', express.static(path.join(dataRoot, 'uploads'), { dotfiles: 'deny', maxAge: '1y', immutable: true }), notFound);
  app.use('/seed', express.static(path.resolve('server/assets'), { dotfiles: 'deny', maxAge: '1d' }), notFound);
  app.use(apiErrorHandler);
  return app;
}
const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: '暂时没找到' }, meta: { requestId: res.locals.requestId as string } } satisfies ApiFailure);
};
const apiErrorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  const badBody = error instanceof SyntaxError || (typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.too.large');
  if (!badBody) console.error('Request failed', res.locals.requestId, error);
  res.status(badBody ? 400 : 500).json({ error: { code: badBody ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR', message: badBody ? '这次填写的内容不太对' : '暂时没能完成，再试一次吧' }, meta: { requestId: res.locals.requestId as string } } satisfies ApiFailure);
};
