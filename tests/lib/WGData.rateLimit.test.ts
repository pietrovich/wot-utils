import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WGData } from '~/lib/WGData.js';
import { getCached } from '~/lib/cache.js';
import { WGApiError } from '~/lib/api.js';
import type { Vehicle } from '~/types.js';

vi.mock('~/lib/cache.js', () => ({
  getCached: vi.fn().mockResolvedValue(null),
  setCached: vi.fn().mockResolvedValue(undefined),
  purgeCache: vi.fn().mockResolvedValue(undefined),
}));

const vehicle = {
  tank_id: 42,
  modules_tree: { '10': { module_id: 10, type: 'vehicleGun', next_modules: [] } },
} as unknown as Vehicle;

const ok = { json: () => Promise.resolve({ status: 'ok', data: {} }) };

describe('WGData API request pacing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(getCached).mockResolvedValue(null);
    vi.stubEnv('WG_APP_ID', 'id-a,id-b');
    vi.stubEnv('WG_MIN_REQUEST_INTERVAL_MS', '200');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('spaces concurrent profile requests by the configured interval', async () => {
    const callTimes: number[] = [];
    const start = Date.now();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        callTimes.push(Date.now() - start);

        return Promise.resolve(ok);
      }),
    );

    const wg = new WGData();
    const all = Promise.all([wg.getStatsForBestConfig(vehicle), wg.getStatsForBestConfig(vehicle)]);
    await vi.advanceTimersByTimeAsync(200);
    await all;

    expect(callTimes).toEqual([0, 200]);
  });

  it('does not delay cache hits', async () => {
    vi.mocked(getCached).mockResolvedValue({ cached: true });
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    const wg = new WGData();
    await Promise.all([wg.getStatsForBestConfig(vehicle), wg.getStatsForBestConfig(vehicle)]);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('WGData rate-limit retry', () => {
  const limited = {
    json: () =>
      Promise.resolve({
        status: 'error',
        error: { field: 'application_id', code: 407, message: 'REQUEST_LIMIT_EXCEEDED', value: null },
      }),
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(getCached).mockResolvedValue(null);
    vi.stubEnv('WG_APP_ID', 'id-a,id-b');
    vi.stubEnv('WG_MIN_REQUEST_INTERVAL_MS', '0');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('backs off and retries the same vehicle after REQUEST_LIMIT_EXCEEDED', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(limited)
      .mockResolvedValueOnce(limited)
      .mockResolvedValue({ json: () => Promise.resolve({ status: 'ok', data: { ok: 1 } }) });
    vi.stubGlobal('fetch', mockFetch);

    const result = new WGData().getStatsForBestConfig(vehicle);
    await vi.advanceTimersByTimeAsync(2000 + 4000);

    await expect(result).resolves.toEqual({ ok: 1 });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('gives up after the retry budget is spent', async () => {
    const mockFetch = vi.fn().mockResolvedValue(limited);
    vi.stubGlobal('fetch', mockFetch);

    const result = new WGData().getStatsForBestConfig(vehicle);
    const assertion = expect(result).rejects.toThrow('REQUEST_LIMIT_EXCEEDED');
    await vi.advanceTimersByTimeAsync(2000 + 4000 + 8000);

    await assertion;
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('does not retry other API errors', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({
          status: 'error',
          error: { field: 'profile_id', code: 404, message: 'PROFILE_NOT_FOUND', value: null },
        }),
    });
    vi.stubGlobal('fetch', mockFetch);

    await expect(new WGData().getStatsForBestConfig(vehicle)).rejects.toBeInstanceOf(WGApiError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
