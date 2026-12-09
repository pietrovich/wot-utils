import { mkdirSync } from 'node:fs';
import { writeFile, access } from 'node:fs/promises';
import { isAbsolute, join, basename, resolve } from 'node:path';
import sharp, { type OutputInfo } from 'sharp';
import { getAppId, getRequestIntervalMs } from '~/lib/config.js';
import { RequestThrottle } from '~/lib/RequestThrottle.js';
import { WGApiError } from '~/lib/api.js';
import { logger } from '~/lib/logger.js';
import { getCached, setCached, purgeCache as purgeCacheLib } from '~/lib/cache.js';
import type { Vehicle, VehiclesData, WGApiResponse, ModuleType, ModuleNode, VehicleIconSize } from '~/types.js';

const IMAGE_KEY: Record<VehicleIconSize, keyof Vehicle['images']> = {
  small: 'small_icon',
  medium: 'contour_icon',
  large: 'big_icon',
  xs: 'contour_icon', // derived from medium — cropped locally, not fetched from WG
};

const RATE_LIMIT_ERROR = 'REQUEST_LIMIT_EXCEEDED';
const RATE_LIMIT_MAX_RETRIES = 3;
const RATE_LIMIT_BACKOFF_MS = 2000;

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);

    return true;
  } catch {
    return false;
  }
}

async function downloadIcon(url: string, dest: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(dest, buffer);
}

export class WGData {
  private readonly appIdPool: string[];
  private readonly limitOutput: number = 10000;
  private readonly iconsBaseDir: string;
  private vehicles: VehiclesData | null = null;
  private requestCounter = 0;
  private readonly throttle = new RequestThrottle(getRequestIntervalMs());

  constructor() {
    this.appIdPool = getAppId();
    this.limitOutput = process.env.LIMIT_OUTPUT ? Number(process.env.LIMIT_OUTPUT) : 3;
    const rawCacheDir = process.env.WG_CACHE_DIR ?? '.data/wg/cache';
    const cacheDir = isAbsolute(rawCacheDir)
      ? rawCacheDir
      : resolve(process.env.PIE_WOT_CWD ?? process.cwd(), rawCacheDir);
    this.iconsBaseDir = join(cacheDir, '..', 'icons');
    for (const size of Object.keys(IMAGE_KEY) as VehicleIconSize[]) {
      mkdirSync(join(this.iconsBaseDir, size), { recursive: true });
    }
  }

  get appId(): string {
    this.requestCounter++;
    const ix = this.requestCounter % this.appIdPool.length;
    const id = this.appIdPool[ix];

    logger.debug({ix, id}, 'appId to be used with next request');

    return id;
  }

  async getVehicles(): Promise<Vehicle[]> {
    if (!this.vehicles) {
      const cached = await getCached<VehiclesData>('list-vehicles');

      if (cached) {
        this.vehicles = cached;
        logger.debug('vehicles: cache hit');

        return Object.values(cached);
      }

      logger.debug('vehicles: fetching from API');
      this.vehicles = await this.fetchVehicles();

      await setCached('list-vehicles', this.vehicles);
    }

    return Object.values(this.vehicles);
  }

  async exportVehicles({ output, useCache = true }: { output?: string; useCache?: boolean } = {}): Promise<void> {
    const outputPath = output ?? `wg-export-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;

    let data: VehiclesData | null = null;
    if (useCache) {
      data = await getCached<VehiclesData>('export-vehicles');
    }

    if (!data) {
      data = await this.fetchVehicles();
      if (useCache) {
        await setCached('export-vehicles', data);
      }
    }

    await writeFile(outputPath, JSON.stringify(data, null, 2));
    console.error(`Exported ${Object.keys(data).length} vehicles to ${outputPath}`);
  }

  async fetchVehicleIcon(
    vehicle: Vehicle,
    size: VehicleIconSize,
    force = false,
  ): Promise<{ skipped: boolean; downloaded: boolean; failed: boolean; path: string | null; error: string | null }> {
    const url = vehicle.images?.[IMAGE_KEY[size]];
    if (!url) {
      return { skipped: true, downloaded: false, failed: false, path: null, error: null };
    }

    const dest = join(this.iconsBaseDir, size, basename(url));

    if (!force && (await fileExists(dest))) {
      logger.debug({ tag: vehicle.tag, size, dest }, 'icon: cached');

      return { skipped: true, downloaded: false, failed: false, path: dest, error: null };
    }

    logger.debug({ tag: vehicle.tag, size, url }, 'icon: downloading');
    try {
      await downloadIcon(url, dest);

      if (size === 'xs') {
        const { data: trimmed, info } = await sharp(dest).trim().toBuffer({ resolveWithObject: true });
        const SCALE_FACTOR = 0.8;
        const scaled = await sharp(trimmed)
          .resize(Math.round(info.width * SCALE_FACTOR), Math.round(info.height * SCALE_FACTOR))
          .toBuffer();
        await writeFile(dest, scaled);
      }

      return { skipped: false, downloaded: true, failed: false, path: dest, error: null };
    } catch (err) {
      return { skipped: false, downloaded: false, failed: true, path: null, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async getDefaultVehicleIcon(vehicle: Vehicle, size: VehicleIconSize): Promise<{ data: Buffer; info: OutputInfo } | null> {
    const result = await this.fetchVehicleIcon(vehicle, size, false);
    if (!result.path) {
      return null;
    }

    return sharp(result.path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  }

  async fetchIcons({ force = false, concurrency = 10, size, query }: { force?: boolean; concurrency?: number; size: VehicleIconSize; query?: string }): Promise<void> {
    const vehicles = query ? [await this.findVehicle(query)] : await this.getVehicles();
    let downloaded = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < vehicles.length; i += concurrency) {
      const batch = vehicles.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (vehicle) => {
          const result = await this.fetchVehicleIcon(vehicle, size, force);
          const name = vehicle.images?.[IMAGE_KEY[size]] ? basename(vehicle.images[IMAGE_KEY[size]]) : vehicle.tag;
          if (result.downloaded) {
            downloaded++;
            console.error(`↓ ${name}`);
          } else if (result.failed) {
            failed++;
            console.error(`✗ ${name}: ${result.error}`);
          } else {
            skipped++;
          }
        }),
      );
    }

    console.error(`\nDone: ${downloaded} downloaded, ${skipped} skipped, ${failed} failed`);
  }

  getBestConfig(vehicle: Vehicle): Record<ModuleType, number> {
    const tree = vehicle.modules_tree;

    const parent = new Map<number, number>();
    for (const node of Object.values(tree)) {
      if (node.next_modules) {
        for (const childId of node.next_modules) {
          parent.set(childId, node.module_id);
        }
      }
    }

    const depths = new Map<number, number>();
    const depth = (id: number): number => {
      let d = depths.get(id);
      if (d === undefined) {
        const p = parent.get(id);
        d = p === undefined ? 0 : 1 + depth(p);
        depths.set(id, d);
      }

      return d;
    };

    const byType = new Map<ModuleType, ModuleNode>();
    for (const node of Object.values(tree)) {
      const current = byType.get(node.type);
      if (current === undefined) {
        byType.set(node.type, node);
      } else {
        const nd = depth(node.module_id);
        const cd = depth(current.module_id);
        if (nd > cd || (nd === cd && node.module_id > current.module_id)) {
          byType.set(node.type, node);
        }
      }
    }

    const result = {} as Record<ModuleType, number>;
    for (const [type, node] of byType) {
      result[type] = node.module_id;
    }

    logger.debug({ tank_id: vehicle.tank_id, config: result }, 'best config');

    return result;
  }

  async inferBestConfig(query: number | string): Promise<Record<ModuleType, number>> {
    return this.getBestConfig(await this.findVehicle(query));
  }

  configToProfileId(config: Partial<Record<ModuleType, number>>): string {
    return Object.values(config)
      .filter((id): id is number => id != null)
      .sort((a, b) => a - b)
      .join('-');
  }

  async getStatsForBestConfig(query: number | string | Vehicle): Promise<unknown> {
    const vehicle = typeof query === 'object' ? query : await this.findVehicle(query);
    const config = this.getBestConfig(vehicle);
    const profileId = this.configToProfileId(config);

    const cacheKey = `vehicle-${String(vehicle.tank_id).padStart(5, '0')}-profile-${profileId}`;

    const cached = await getCached<unknown>(cacheKey);
    if (cached) {
      logger.debug({ tank_id: vehicle.tank_id, profileId }, 'profile: cache hit');

      return cached;
    }

    logger.debug({ tank_id: vehicle.tank_id, profileId }, 'profile: fetching from API');
    // IS-3-II
    //

    // d2
    // 579 = d2 APX 4 turret, opens 1348
    // 1348 = gun 47mm SA37
    // 1093 = engine (+)
    // 834 = chassis (+)
    // 583 = radio (+)
    // 323 = turret (-)

    const data = await this.fetchProfileWithRetry(vehicle.tank_id, profileId);
    await setCached(cacheKey, data);

    return data;
  }

  async getShortNameStats(): Promise<{
    uniqueCharacters: string;
    maxLength: number;
    longestShortName: string;
    avgLength: number;
    medianLength: number;
    p80Length: number;
    p90Length: number;
  }> {
    const vehicles = await this.getVehicles();
    const chars = new Set<string>();
    let longestShortName = '';
    const lengths: number[] = [];

    for (const v of vehicles) {
      for (const c of v.short_name) {
        chars.add(c);
      }

      lengths.push(v.short_name.length);
      if (v.short_name.length > longestShortName.length) {
        longestShortName = v.short_name;
      }
    }

    const sorted = [...lengths].sort((a, b) => a - b);
    const n = sorted.length;
    const avgLength = Math.round(lengths.reduce((s, l) => s + l, 0) / n);
    const medianLength = n % 2 === 0 ? (sorted[n / 2 - 1] + sorted[n / 2]) / 2 : sorted[Math.floor(n / 2)];
    const p80Length = sorted[Math.ceil(0.8 * n) - 1];
    const p90Length = sorted[Math.ceil(0.9 * n) - 1];

    return {
      uniqueCharacters: [...chars].sort().join(''),
      maxLength: sorted[n - 1],
      longestShortName,
      avgLength,
      medianLength,
      p80Length,
      p90Length,
    };
  }

  async purgeCache(): Promise<void> {
    await purgeCacheLib();
  }

  async warmCache(batchSize = 1, delay = 60): Promise<{ vehiclesCount: number; profilesCount: number }> {
    console.log('warm up vehicle data cache');
    const vehicles = await this.getVehicles();
    console.log(`  ${vehicles.length} vehicles`);

    console.log('warm up vehicle profile cache');
    let profilesCount = 0;
    for (let i = 0; i < vehicles.length; i += batchSize) {
      const batch = vehicles.slice(i, i + batchSize);

      await Promise.all(
        batch.map(async (v) => {
          try {
            await this.getStatsForBestConfig(v.tank_id);
            profilesCount++;
            logger.info(`profile for ${v.tank_id} fetched`);
          } catch (e) {
            logger.error(e);
            // skip vehicles with no profile
            await new Promise((r) => setTimeout(r, delay * 1000));
          }
        }),
      );

      logger.info(`profiles processed: ${profilesCount}`);
    }

    console.log(`  ${profilesCount} profiles`);

    return { vehiclesCount: vehicles.length, profilesCount };
  }

  async findVehicle(query: number | string): Promise<Vehicle> {
    const vehicles = await this.getVehicles();
    const q = String(query);
    const isId = /^\d+$/.test(q);
    const vehicle = vehicles.find((v) => {
      if (isId) {
        return v.tank_id === Number(q);
      }

      return v.tag === q || v.short_name === q;
    });

    if (!vehicle) {
      throw new Error(`Vehicle not found: ${query}`);
    }

    logger.debug({ tank_id: vehicle.tank_id, tag: vehicle.tag }, 'vehicle found');

    return vehicle;
  }

  private async fetchProfile(tankId: number, profileId: string): Promise<unknown> {
    const endpoint = 'encyclopedia/vehicleprofile';
    const params = {
      application_id: this.appId,
      tank_id: String(tankId),
      profile_id: profileId,
    };
    const url = new URL(`https://api.worldoftanks.eu/wot/${endpoint}/`);
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }

    await this.throttle.wait();
    const response = await fetch(url.toString());
    const json = (await response.json()) as WGApiResponse<unknown>;

    if (json.status === 'error') {
      const err = json.error!;

      throw new WGApiError(err.field, err.code, err.message);
    }

    return json.data!;
  }

  private async fetchProfileWithRetry(tankId: number, profileId: string): Promise<unknown> {
    let attempt = 0;
    let result: unknown;
    let done = false;

    while (!done) {
      try {
        result = await this.fetchProfile(tankId, profileId);
        done = true;
      } catch (e) {
        const isRateLimit = e instanceof WGApiError && e.message === RATE_LIMIT_ERROR;
        if (!isRateLimit || attempt >= RATE_LIMIT_MAX_RETRIES) {
          logger.warn({ tank_id: tankId, profileId }, 'failed to find profile');

          throw e;
        }

        const backoffMs = RATE_LIMIT_BACKOFF_MS * 2 ** attempt;
        attempt++;
        logger.warn({ tank_id: tankId, attempt, backoffMs }, 'WG request limit hit, backing off');
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    return result;
  }

  private async fetchVehicles(): Promise<VehiclesData> {
    const fields = [
      '-crew',
      '-default_profile',
      '-description',
      '-prices_xp',
      '-price_gold',
      '-price_credit',
      '-next_tanks',
    ].join(',');

    const url = new URL('https://api.worldoftanks.eu/wot/encyclopedia/vehicles/');
    url.searchParams.set('application_id', this.appId);
    // url.searchParams.set('fields', fields);

    const tmp = `${url.toString()}&fields=${fields}`;
    await this.throttle.wait();
    const response = await fetch(tmp);
    const json = (await response.json()) as WGApiResponse<VehiclesData>;

    if (json.status === 'error') {
      const err = json.error!;
      throw new WGApiError(err.field, err.code, err.message);
    }

    return json.data!;
  }
}
