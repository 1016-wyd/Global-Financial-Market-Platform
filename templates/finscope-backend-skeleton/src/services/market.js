import { fetchJsonWithTimeout, fetchCsvTailWithTimeout } from "./http.js"

function toNum(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function clampNum(n, min, max, fallback) {
  const x = Number(n)
  if (!Number.isFinite(x)) return fallback
  return Math.max(min, Math.min(max, x))
}

function pctDelta(now, past) {
  if (!Number.isFinite(now) || !Number.isFinite(past) || past === 0) return null
  return ((now - past) / past) * 100
}

async function fetchBinance24hr(symbols) {
  if (!symbols.length) return []
  const u = new URL("https://api.binance.com/api/v3/ticker/24hr")
  u.searchParams.set("symbols", JSON.stringify(symbols))
  const data = await fetchJsonWithTimeout(u, 9000, { accept: "application/json" })
  return Array.isArray(data) ? data : []
}

async function fetchStooqOne(symbol) {
  const u = new URL("https://stooq.com/q/d/l/")
  u.searchParams.set("s", symbol)
  u.searchParams.set("i", "d")
  const text = await fetchCsvTailWithTimeout(u, 12000, 2)
  const lines = String(text || "").trim().split(/\r?\n/)
  if (lines.length < 2) return null
  const cols = lines[lines.length - 1].split(",").map((x) => x.trim())
  if (cols.length < 5) return null
  const [_date, open, high, low, close, volume] = cols
  if (close === "N/D") return null
  return {
    symbol: String(symbol),
    open: toNum(open),
    high: toNum(high),
    low: toNum(low),
    close: toNum(close),
    volume: toNum(volume),
  }
}

export function createMarketCache() {
  return {
    byId: new Map(),
    lastFetchedAt: 0,
    isRefreshing: false,
    lastError: null,
  }
}

export async function refreshMarketQuotes(entries, cache, broadcast) {
  if (cache.isRefreshing) return
  cache.isRefreshing = true
  cache.lastError = null
  const tsNow = Date.now()
  let guardDone = false
  const guard = setTimeout(() => {
    if (guardDone) return
    cache.lastError = "market_timeout"
    cache.isRefreshing = false
  }, 20000)
  try {
    const uniq = new Map()
    for (const e of entries) uniq.set(e.id, e)
    const list = Array.from(uniq.values())

    const binance = list.filter((x) => x.provider === "binance")
    const stooq = list.filter((x) => x.provider === "stooq")

    const [bRes, sRes] = await Promise.allSettled([
      fetchBinance24hr(binance.map((x) => x.symbol)),
      Promise.allSettled(stooq.map((x) => fetchStooqOne(x.symbol))),
    ])

    const bArr = bRes.status === "fulfilled" ? bRes.value : []
    const sArr = sRes.status === "fulfilled"
      ? sRes.value.filter((x) => x.status === "fulfilled").map((x) => x.value).filter(Boolean)
      : []

    const bBySymbol = new Map(bArr.map((x) => [String(x.symbol || ""), x]))
    const sBySymbol = new Map(sArr.map((x) => [String(x.symbol || ""), x]))

    let updatedCount = 0
    for (const e of list) {
      let q = null
      if (e.provider === "binance") {
        const r = bBySymbol.get(e.symbol)
        if (r) {
          const price = toNum(r.lastPrice)
          const change = toNum(r.priceChangePercent)
          const volume = toNum(r.quoteVolume)
          const high24h = toNum(r.highPrice)
          const low24h = toNum(r.lowPrice)
          q = { price, change, volume, high24h, low24h }
        }
      }
      if (e.provider === "stooq") {
        const r = sBySymbol.get(e.symbol)
        if (r) {
          const price = toNum(r.close)
          const change = r.open && r.close ? pctDelta(r.close, r.open) : null
          const volume = toNum(r.volume)
          const high24h = toNum(r.high)
          const low24h = toNum(r.low)
          q = { price, change, volume, high24h, low24h }
        }
      }
      if (!q || q.price === null) continue

      const prev = cache.byId.get(e.id)
      const change = q.change === null || q.change === undefined ? null : +clampNum(q.change, -500, 500, q.change).toFixed(2)
      cache.byId.set(e.id, {
        id: e.id,
        name: e.name,
        category: e.category,
        provider: e.provider,
        symbol: e.symbol,
        price: q.price,
        change,
        volume: q.volume,
        high24h: q.high24h,
        low24h: q.low24h,
        prevPrice: prev && Number.isFinite(prev.price) ? prev.price : null,
        sourceName: e.sourceName,
        sourceUrl: e.sourceUrl,
        ts: tsNow,
      })
      updatedCount += 1
    }

    cache.lastFetchedAt = tsNow
    if (updatedCount === 0) {
      const anyUpstreamOk = (bRes.status === "fulfilled" && bArr.length > 0) || (sRes.status === "fulfilled" && sArr.length > 0)
      cache.lastError = anyUpstreamOk ? "upstream_empty" : "upstream_unreachable"
    }
    if (typeof broadcast === "function") broadcast(Array.from(cache.byId.values()))
  } catch {
    cache.lastError = "market_failed"
  } finally {
    guardDone = true
    clearTimeout(guard)
    cache.isRefreshing = false
  }
}

