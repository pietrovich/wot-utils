import { Command } from 'commander';
import type { WGData } from '~/lib/WGData.js';

export function cacheWarmCommand(app: WGData): Command {
  return new Command('warm')
    .description('Pre-fetch vehicle data and profiles into the cache')
    .option('--batch-size <n>', 'vehicles to fetch per batch', '1')
    .option('--delay <seconds>', 'delay after a failed request, in seconds', '60')
    .action(async (options) => {
      const res = await app.warmCache(Math.max(1, parseInt(options.batchSize, 10) || 1), Math.max(0, parseInt(options.delay, 10) || 60));

      console.log(res);
    });
}
