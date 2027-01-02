const cache = new Map<string, { ts: number; data: unknown }>();
const TTL_MS = 2 * 60 * 1000;

export function getPageCache<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setPageCache<T>(key: string, data: T): void {
  cache.set(key, { ts: Date.now(), data });
}

export function clearPageCache(key?: string): void {
  if (key) cache.delete(key);
  else cache.clear();
}
