export function getAppId(): string[] {
  const appId = process.env.WG_APP_ID;
  if (!appId) {
    console.error('Error: No application ID. Set WG_APP_ID in .env.');
    process.exit(1);
  }

  const list = appId
    .split(',')
    .map(id => id.trim())
    .filter(id => id !== '');

  return list;
}

const DEFAULT_REQUEST_INTERVAL_MS = 200;

export function getRequestIntervalMs(): number {
  const raw = process.env.WG_MIN_REQUEST_INTERVAL_MS;
  const value = raw === undefined || raw.trim() === '' ? NaN : Number(raw);

  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_REQUEST_INTERVAL_MS;
}
