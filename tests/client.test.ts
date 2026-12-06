import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from '../src/shared/api/client';
const ok = (data: unknown) => new Response(JSON.stringify({ data, meta: { requestId: 'req-test' } }), { status: 200 });

describe('shared API transport', () => {
  it('encodes path IDs and all filter values with the same credential policy', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => ok({ items: [] }));
    const client = createApiClient({ fetcher });
    await client.tasks.list({ types: ['route', 'anywhere'], recruitingOnly: false, tags: ['walk'], duration: 'under60' });
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/tasks?types=route%2Canywhere&recruitingOnly=false&tags=walk&duration=under60');
    expect(fetcher.mock.calls[0]?.[1]?.credentials).toBe('same-origin');
    await client.rooms.get('a/b');
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/rooms/a%2Fb');
  });
  it('preserves server errors, fields and request IDs without retrying a write', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'ROOM_CLOSED', message: '这个小队已经归档了' }, meta: { requestId: 'req-closed' } }), { status: 409 }));
    await expect(createApiClient({ fetcher }).rooms.join('room')).rejects.toMatchObject({ code: 'ROOM_CLOSED', status: 409, requestId: 'req-closed' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('lets the browser set multipart boundaries and preserves retry identity', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ url: '/uploads/a.webp' }));
    await createApiClient({ fetcher }).images.upload(new File(['test'], 'photo.png', { type: 'image/png' }), { idempotencyKey: 'upload-once' });
    const init = fetcher.mock.calls[0]?.[1];
    expect(init?.headers).not.toHaveProperty('Content-Type');
    expect(init?.headers).toHaveProperty('Idempotency-Key', 'upload-once');
    expect((init?.body as FormData).get('image')).toBeInstanceOf(File);
  });
  it('distinguishes cancellation, timeout, network failure and invalid JSON', async () => {
    const waiting: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
      if (init?.signal?.aborted) reject(new DOMException('Aborted', 'AbortError'));
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
    const abort = new AbortController(); abort.abort();
    await expect(createApiClient({ fetcher: waiting }).session.get({ signal: abort.signal })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(createApiClient({ fetcher: waiting, timeoutMs: 5 }).session.get()).rejects.toMatchObject({ code: 'TIMEOUT' });
    await expect(createApiClient({ fetcher: async () => { throw new TypeError('offline'); } }).session.get()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    await expect(createApiClient({ fetcher: async () => new Response('<html />') }).session.get()).rejects.toBeInstanceOf(ApiError);
  });
});
