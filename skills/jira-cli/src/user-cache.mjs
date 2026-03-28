// Pure: no filesystem I/O — callers handle read/write of cache file

export const resolveUserFromCache = (cache, key, nowMs, ttlMs) => {
  const entry = cache[key]
  if (!entry) return null
  if (nowMs - entry.ts > ttlMs) return null
  return entry.user
}

export const writeUserToCache = (cache, key, user, nowMs) =>
  ({ ...cache, [key]: { user, ts: nowMs } })

export const isAccountId = (str) => /^[a-f0-9]{24}$/.test(str)
