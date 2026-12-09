import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WGData } from '~/lib/WGData.js';
import { getCached } from '~/lib/cache.js';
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
