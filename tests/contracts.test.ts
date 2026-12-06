import { describe, expect, it } from 'vitest';
import { checkInSchema, completeRoomSchema, createRoomSchema, createSessionSchema, INTEREST_IDS, taskQuerySchema } from '../shared/contracts';

describe('frozen requests', () => {
  it('accepts one through all eight unique interests and rejects an empty selection', () => {
    const input = { nickname: ' 阿满 ', avatar: '/seed/avatars/a.webp', interestTags: ['walk', 'books'] };
    expect(createSessionSchema.parse(input).nickname).toBe('阿满');
    expect(createSessionSchema.safeParse({ ...input, interestTags: ['walk', 'walk'] }).success).toBe(false);
    expect(createSessionSchema.safeParse({ ...input, interestTags: [] }).success).toBe(false);
    expect(createSessionSchema.safeParse({ ...input, interestTags: ['walk'] }).success).toBe(true);
    expect(createSessionSchema.safeParse({ ...input, interestTags: [...INTEREST_IDS] }).success).toBe(true);
  });
  it('allows text-only check-in but never an empty submission', () => {
    expect(checkInSchema.parse({ stepIndex: null, images: [], note: ' 今晚的风很好 ' }).note).toBe('今晚的风很好');
    expect(checkInSchema.safeParse({ stepIndex: 0, images: [], note: '  ' }).success).toBe(false);
    expect(completeRoomSchema.parse({})).toEqual({});
    expect(checkInSchema.safeParse({ stepIndex: 0, images: ['/uploads/../secret.png'], note: '' }).success).toBe(false);
  });
  it('does not accidentally parse the false query string as true', () => {
    expect(taskQuerySchema.parse({ types: 'route,anywhere', tags: 'walk,night', recruitingOnly: 'false' })).toMatchObject({ types: ['route', 'anywhere'], tags: ['walk', 'night'], recruitingOnly: false });
    expect(taskQuerySchema.safeParse({ recruitingOnly: 'yes' }).success).toBe(false);
  });
  it('rejects out-of-scope room fields and invalid dates', () => {
    const input = { taskId: 'suzhou', startTime: '2026-12-06T17:30:00+08:00', };
    expect(createRoomSchema.parse(input).meetupNote).toBe('');
    expect(createRoomSchema.parse(input).capacity).toBeUndefined();
    expect(createRoomSchema.safeParse({ ...input, inviteOnly: true }).success).toBe(false);
    expect(createRoomSchema.safeParse({ ...input, startTime: 'tomorrow' }).success).toBe(false);
  });
});
