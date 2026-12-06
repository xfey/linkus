import { Router } from 'express';
import { endpoints } from '../shared/contracts/api';
import type { ApiFailure, ApiSuccess, HealthDTO } from '../shared/contracts';

/** Track A replaces this router's stubs. No persistence or business behavior in phase 0. */
export function createApiRouter(): Router {
  const router = Router();
  router.get(endpoints.health.path, (_req, res) => {
    res.json({ data: { status: 'ok', phase: 'foundation' }, meta: { requestId: res.locals.requestId as string } } satisfies ApiSuccess<HealthDTO>);
  });
  for (const [name, endpoint] of Object.entries(endpoints)) {
    if (name === 'health') continue;
    const method = endpoint.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
    router.route(endpoint.path)[method]((_req, res) => {
      res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: '这条小路还在准备' }, meta: { requestId: res.locals.requestId as string } } satisfies ApiFailure);
    });
  }
  return router;
}
