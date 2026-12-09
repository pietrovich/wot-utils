import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RequestThrottle } from '~/lib/RequestThrottle.js';
import { getRequestIntervalMs } from '~/lib/config.js';

describe('RequestThrottle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets the first request through immediately', async () => {
    const throttle = new RequestThrottle(200);
    await throttle.wait();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('spaces concurrent waiters by the interval', async () => {
    const throttle = new RequestThrottle(200);
    const start = Date.now();
    const times: number[] = [];

    const all = Promise.all(
      [1, 2, 3].map(async () => {
        await throttle.wait();
        times.push(Date.now() - start);
      }),
    );
    await vi.advanceTimersByTimeAsync(400);
    await all;

    expect(times).toEqual([0, 200, 400]);
  });

  it('does not delay a request made after the interval has passed', async () => {
    const throttle = new RequestThrottle(200);
    await throttle.wait();
    await vi.advanceTimersByTimeAsync(500);
    await throttle.wait();

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('getRequestIntervalMs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defaults to 200ms', () => {
    vi.stubEnv('WG_MIN_REQUEST_INTERVAL_MS', '');
    expect(getRequestIntervalMs()).toBe(200);
  });

  it('reads WG_MIN_REQUEST_INTERVAL_MS, allowing 0 to disable throttling', () => {
    vi.stubEnv('WG_MIN_REQUEST_INTERVAL_MS', '50');
    expect(getRequestIntervalMs()).toBe(50);
    vi.stubEnv('WG_MIN_REQUEST_INTERVAL_MS', '0');
    expect(getRequestIntervalMs()).toBe(0);
  });

  it('falls back to the default on garbage or negative values', () => {
    vi.stubEnv('WG_MIN_REQUEST_INTERVAL_MS', 'abc');
    expect(getRequestIntervalMs()).toBe(200);
    vi.stubEnv('WG_MIN_REQUEST_INTERVAL_MS', '-5');
    expect(getRequestIntervalMs()).toBe(200);
  });
});
