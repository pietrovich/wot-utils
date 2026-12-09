import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';

function getCacheDir(): string {
  const dir = process.env.WG_CACHE_DIR ?? '.data/cache';
  if (isAbsolute(dir)) {
    return dir;
  }

  return resolve(process.env.PIE_WOT_CWD ?? process.cwd(), dir);
}

function cacheFile(key: string): string {
  if (key === '') {
    throw new Error('Cache key must not be empty');
  }

  return join(getCacheDir(), `${key.replace(/[^A-Za-z0-9._-]/g, '_')}.json`);
}

interface CacheEntry<T> {
  fetchedAt: string;
  data: T;
}

export async function getCached<T>(key: string): Promise<T | null> {
  try {
    const raw = await readFile(cacheFile(key), 'utf-8');

    return (JSON.parse(raw) as CacheEntry<T>).data;
  } catch {
    return null;
  }
}

export async function setCached<T>(key: string, data: T): Promise<void> {
  await mkdir(getCacheDir(), { recursive: true });
  const file = cacheFile(key);
  const entry: CacheEntry<T> = { fetchedAt: new Date().toISOString(), data };
  await writeFile(file, JSON.stringify(entry, null, 2));
}

export async function purgeCache(): Promise<void> {
  await rm(getCacheDir(), { recursive: true, force: true });
}
