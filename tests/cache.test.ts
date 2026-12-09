import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readdir, rm } from 'node:fs/promises';
import { getCached, setCached, purgeCache } from '../src/lib/cache.js';

const testDir = join(tmpdir(), `wg-test-cache-${process.pid}`);

beforeEach(() => {
  vi.stubEnv('WG_CACHE_DIR', testDir);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(testDir, { recursive: true, force: true });
});

describe('getCached', () => {
  it('returns null for a missing entry', async () => {
    expect(await getCached('missing')).toBeNull();
  });
});

describe('setCached / getCached', () => {
  it('stores and retrieves data', async () => {
    const data = { vehicles: [{ id: 1 }] };
    await setCached('vehicle-00001-profile-1-2-3', data);
    expect(await getCached('vehicle-00001-profile-1-2-3')).toEqual(data);
  });

  it('stores different entries for different keys', async () => {
    await setCached('key-1', { v: 'one' });
    await setCached('key-2', { v: 'two' });
    expect(await getCached('key-1')).toEqual({ v: 'one' });
    expect(await getCached('key-2')).toEqual({ v: 'two' });
  });

  it('names the file after the key so entries are identifiable on disk', async () => {
    await setCached('vehicle-00001-profile-1-2-3', { v: 1 });
    expect(await readdir(testDir)).toEqual(['vehicle-00001-profile-1-2-3.json']);
  });

  it('keeps keys with unsafe characters inside the cache dir', async () => {
    await setCached('../escape/key', { v: 1 });
    expect(await readdir(testDir)).toEqual(['.._escape_key.json']);
    expect(await getCached('../escape/key')).toEqual({ v: 1 });
  });

  it('rejects an empty key', async () => {
    await expect(setCached('', { v: 1 })).rejects.toThrow('empty');
  });
});

describe('purgeCache', () => {
  it('removes all cached entries', async () => {
    await setCached('key', { data: 'x' });
    await purgeCache();
    expect(await getCached('key')).toBeNull();
  });

  it('does not throw if cache dir does not exist', async () => {
    await expect(purgeCache()).resolves.not.toThrow();
  });
});
