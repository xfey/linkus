import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Page, PageQuery } from '../shared/contracts';
import { fail } from './errors';

export type SortKey = (string | number)[];
export const compare = (a: string | number, b: string | number) => a < b ? -1 : a > b ? 1 : 0;
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => compare(a, b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
export class Cursors {
  constructor(private secret: string) {}
  encode(scope: unknown, key: SortKey) {
    const payload = Buffer.from(JSON.stringify({ v: 1, scope: canonical(scope), key })).toString('base64url');
    return `${payload}.${createHmac('sha256', this.secret).update(payload).digest('base64url')}`;
  }
  decode(cursor: string, scope: unknown): SortKey {
    try {
      if (cursor.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cursor)) throw new Error();
      const [payload, signature] = cursor.split('.') as [string, string];
      const expected = createHmac('sha256', this.secret).update(payload).digest();
      const actual = Buffer.from(signature, 'base64url');
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error();
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { v: number; scope: string; key: SortKey };
      if (parsed.v !== 1 || parsed.scope !== canonical(scope) || !Array.isArray(parsed.key) || !parsed.key.length || parsed.key.some(k => typeof k !== 'string' && typeof k !== 'number')) throw new Error();
      return parsed.key;
    } catch { return fail(400, 'VALIDATION_ERROR', '翻页位置已失效，请重新打开'); }
  }
  page<T>(all: T[], query: PageQuery, scope: unknown, key: (item: T) => SortKey, cmp: (a: SortKey, b: SortKey) => number): Page<T> {
    const sorted = [...all].sort((a, b) => cmp(key(a), key(b)));
    const after = query.cursor ? this.decode(query.cursor, scope) : null;
    const remaining = after ? sorted.filter(item => cmp(key(item), after) > 0) : sorted;
    const items = remaining.slice(0, query.limit ?? 20);
    return { items, total: all.length, nextCursor: remaining.length > items.length && items.length ? this.encode(scope, key(items.at(-1)!)) : null };
  }
}
