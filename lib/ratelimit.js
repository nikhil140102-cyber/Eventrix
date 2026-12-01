// Simple in-memory limiter for login attempts. For several servers, move this to Redis.
const store = (globalThis.__avacastRL ??= new Map());

export function tooMany(key, limit = 5, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const recent = (store.get(key) || []).filter((t) => now - t < windowMs);
  store.set(key, recent);
  return recent.length >= limit;
}

export function recordFailure(key) {
  const arr = store.get(key) || [];
  arr.push(Date.now());
  store.set(key, arr);
}

export function clearFailures(key) {
  store.delete(key);
}
