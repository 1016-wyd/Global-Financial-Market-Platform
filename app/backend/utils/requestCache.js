const DEFAULT_MAX_ENTRIES = 4096

const store = new Map()

function isEmptyValue(value) {
  if (value === null || value === undefined) return true
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === "string") return value.trim().length === 0
  if (typeof value === "object") {
    for (const _k in value) return false
    return true
  }
  return false
}

function pruneIfNeeded(maxEntries = DEFAULT_MAX_ENTRIES) {
  if (store.size <= maxEntries) return
  const now = Date.now()
  for (const [key, entry] of store) {
    if (!entry) {
      store.delete(key)
      continue
    }
    if (entry.inFlight) continue
    if (!entry.expiresAt || entry.expiresAt <= now) store.delete(key)
    if (store.size <= maxEntries) return
  }

  // Last-resort pruning by insertion order.
  while (store.size > maxEntries) {
    let removed = false
    for (const [key, entry] of store) {
      if (entry?.inFlight) continue
      store.delete(key)
      removed = true
      break
    }
    if (!removed) break
  }
}

export async function cachedAsync(key, options, producer) {
  const ttlMs = Number.isFinite(Number(options?.ttlMs)) ? Math.max(250, Number(options.ttlMs)) : 5000
  const ttlOnEmptyMs = Number.isFinite(Number(options?.ttlOnEmptyMs))
    ? Math.max(100, Number(options.ttlOnEmptyMs))
    : Math.max(250, Math.floor(ttlMs / 6))
  const requestedMaxEntries = Number.isFinite(Number(options?.maxEntries))
    ? Math.max(32, Number(options.maxEntries))
    : DEFAULT_MAX_ENTRIES
  // store is global across all routes; never let a tiny per-route max shrink global capacity.
  const maxEntries = Math.max(DEFAULT_MAX_ENTRIES, requestedMaxEntries)
  const cacheEmpty = options?.cacheEmpty !== false

  const now = Date.now()
  const current = store.get(key)
  if (current && !current.inFlight && current.expiresAt > now) return current.value
  if (current?.inFlight) return current.inFlight

  const inFlight = Promise.resolve()
    .then(() => producer())
    .then((value) => {
      const empty = isEmptyValue(value)
      if (!empty || cacheEmpty) {
        const ttl = empty ? ttlOnEmptyMs : ttlMs
        store.set(key, {
          value,
          expiresAt: Date.now() + ttl,
          inFlight: null,
        })
      } else {
        store.delete(key)
      }
      pruneIfNeeded(maxEntries)
      return value
    })
    .catch((err) => {
      store.delete(key)
      throw err
    })

  store.set(key, {
    value: null,
    expiresAt: now + Math.max(100, Math.floor(ttlOnEmptyMs / 2)),
    inFlight,
  })
  pruneIfNeeded(maxEntries)
  return inFlight
}

export function invalidateCacheKey(key) {
  if (!key) return 0
  return store.delete(String(key)) ? 1 : 0
}

export function invalidateCachePrefix(prefix) {
  const p = String(prefix || "")
  if (!p) return 0
  let removed = 0
  for (const key of store.keys()) {
    if (!String(key).startsWith(p)) continue
    store.delete(key)
    removed += 1
  }
  return removed
}
