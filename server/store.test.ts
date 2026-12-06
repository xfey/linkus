import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { iso } from './db';
import { Store } from './store';

let store: Store;
let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'linkus-sweep-'));
  store = new Store(root);
});
afterEach(async () => {
  vi.restoreAllMocks();
  store.close();
  await rm(root, { recursive: true, force: true });
});

const schedule = (time: number) => store.db.prepare("UPDATE rooms SET status = 'recruiting', startTime = ? WHERE id = 'room-wukang-afternoon'").run(iso(time));
const status = () => store.room('room-wukang-afternoon').status;
const session = () => store.one("SELECT 1 FROM sessions WHERE tokenHash = 'sweep-test'");

describe('lifecycle sweep throttling', () => {
  it('defers read-side lifecycle changes until the default or custom interval has elapsed', () => {
    const now = Date.now(), clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    store.sweep();
    schedule(now + 1);
    store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run('sweep-test', 'demo-lin', iso(now), iso(now + 1));
    clock.mockReturnValue(now + 9_999);
    store.maybeSweep();
    expect(status()).toBe('recruiting');
    expect(session()).toBeDefined();
    clock.mockReturnValue(now + 10_000);
    store.maybeSweep();
    expect(status()).toBe('active');
    expect(session()).toBeUndefined();

    schedule(now + 10_001);
    clock.mockReturnValue(now + 10_099);
    store.maybeSweep(100);
    expect(status()).toBe('recruiting');
    clock.mockReturnValue(now + 10_100);
    store.maybeSweep(100);
    expect(status()).toBe('active');
  });

  it('always sweeps before writes and honors explicit sweep times without moving the throttle clock into the future', () => {
    const now = Date.now(), clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    store.sweep();
    schedule(now - 1);
    store.atomic(() => expect(status()).toBe('active'));
    schedule(now + 50_000);
    store.sweep(now + 49_999);
    expect(status()).toBe('recruiting');
    store.sweep(now + 50_000);
    expect(status()).toBe('active');

    schedule(now + 1);
    clock.mockReturnValue(now + 10_000);
    store.maybeSweep();
    expect(status()).toBe('active');
    // A write-side sweep also resets the read-side interval.
    clock.mockReturnValue(now + 15_000);
    store.atomic(() => undefined);
    schedule(now + 15_001);
    clock.mockReturnValue(now + 24_999);
    store.maybeSweep();
    expect(status()).toBe('recruiting');
    clock.mockReturnValue(now + 25_000);
    store.maybeSweep();
    expect(status()).toBe('active');
  });

  it('retries a failed sweep immediately instead of treating it as a successful scan', () => {
    const now = Date.now(), clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    store.sweep();
    store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run('sweep-test', 'demo-lin', iso(now), iso(now + 1));
    store.db.exec("CREATE TRIGGER fail_sweep BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT, 'test sweep failed'); END");
    clock.mockReturnValue(now + 10_000);
    expect(() => store.maybeSweep()).toThrow('test sweep failed');
    expect(session()).toBeDefined();
    store.db.exec('DROP TRIGGER fail_sweep');
    store.maybeSweep();
    expect(session()).toBeUndefined();
  });
});
