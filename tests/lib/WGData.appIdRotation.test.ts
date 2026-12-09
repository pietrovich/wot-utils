import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WGData } from '~/lib/WGData.js';
import { getCached, setCached } from '~/lib/cache.js';
import type { Vehicle } from '~/types.js';

vi.mock('~/lib/cache.js', () => ({
  getCached: vi.fn(),
  setCached: vi.fn().mockResolvedValue(undefined),
  purgeCache: vi.fn().mockResolvedValue(undefined),
}));

const vehicle = {
  tank_id: 42,
  modules_tree: { '10': { module_id: 10, type: 'vehicleGun', next_modules: [] } },
} as unknown as Vehicle;

describe('WGData.getStatsForBestConfig app ID rotation', () => {
  beforeEach(() => {
    vi.stubEnv('WG_APP_ID', 'id-a,id-b');
    vi.mocked(getCached).mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('does not consume an app ID or call the API on a cache hit', async () => {
    vi.mocked(getCached).mockResolvedValue({ cached: true });
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    const wg = new WGData();
    const first = wg.appId;
    await wg.getStatsForBestConfig(vehicle);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(wg.appId).not.toBe(first);
  });

  it('keys the cache by vehicle and profile only, never by app ID', async () => {
    vi.mocked(getCached).mockResolvedValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ json: () => Promise.resolve({ status: 'ok', data: { ok: 1 } }) }),
    );

    await new WGData().getStatsForBestConfig(vehicle);

    expect(getCached).toHaveBeenCalledWith('vehicle-00042-profile-10');
    expect(setCached).toHaveBeenCalledWith('vehicle-00042-profile-10', { ok: 1 });
  });

  it('rotates app IDs across real API requests only', async () => {
    vi.mocked(getCached).mockResolvedValueOnce({ cached: true }).mockResolvedValue(null);
    const mockFetch = vi.fn().mockResolvedValue({ json: () => Promise.resolve({ status: 'ok', data: {} }) });
    vi.stubGlobal('fetch', mockFetch);

    const wg = new WGData();
    await wg.getStatsForBestConfig(vehicle); // hit
    await wg.getStatsForBestConfig(vehicle); // miss
    await wg.getStatsForBestConfig(vehicle); // miss

    const ids = mockFetch.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('application_id'));
    expect(new Set(ids).size).toBe(2);
  });
});
