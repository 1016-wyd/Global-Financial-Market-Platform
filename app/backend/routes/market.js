import express from "express"
import db from "../db.js"
import { fetchAShareSnapshot, fetchSinaKline } from "../utils/scrapers.js"
import { marketSummaryCache as summaryCache } from "../services/runtimeState.js"
import { cachedAsync } from "../utils/requestCache.js"

const router = express.Router()
// ... (clampInt, toBinanceSymbol, etc.)

const upsertKlineStmt = db.prepare(`
  INSERT OR REPLACE INTO klines (symbol, timeframe, open, high, low, close, volume, timestamp)
  VALUES (@symbol, @timeframe, @open, @high, @low, @close, @volume, @timestamp)
`)
const upsertKlinesTx = db.transaction((items, symbol, timeframe) => {
  for (const it of items) upsertKlineStmt.run({ ...it, symbol, timeframe })
})
const selectKlineCacheStmt = db.prepare(`
  SELECT * FROM klines
  WHERE symbol = ? AND timeframe = ?
  ORDER BY timestamp DESC
  LIMIT ?
`)
const selectIndicatorClosesStmt = db.prepare(`
  SELECT close FROM (
    SELECT close, timestamp
    FROM klines
    WHERE symbol = ? AND timeframe = ?
    ORDER BY timestamp DESC
    LIMIT 100
  ) t
  ORDER BY timestamp ASC
`)
const STOOQ_SYMBOL_MAP = Object.freeze({
  黄金: "xauusd",
  白银: "xagusd",
  铂金: "xptusd",
  钯金: "xpdusd",
  美原油: "cl.f",
  布伦特原油: "brent.f",
  天然气: "ng.f",
  纳斯达克: "^ndq",
  标普500: "^spx",
  道琼斯: "^dji",
  恒生指数: "^hsi",
  日经225: "^nkx",
  上证指数: "000001.ss",
  深证成指: "399001.sz",
  创业板指: "399006.sz",
  美元指数: "usd.idx",
  欧元美元: "eurusd",
  美元日元: "usdjpy",
  离岸人民币: "usdcnh",
  铜: "hg.f",
  铁矿石: "io.f",
  大豆: "zs.f",
  英伟达NVDA: "nvda.us",
  特斯拉TSLA: "tsla.us",
  苹果AAPL: "aapl.us",
  微软MSFT: "msft.us",
  谷歌GOOG: "goog.us",
  亚马逊AMZN: "amzn.us",
  Meta: "meta.us",
})
const MARKET_SUMMARY_SYMBOLS = Object.freeze({
  shanghai: "000001.ss",
  shenzhen: "399001.sz",
  chinext: "399006.sz",
  hsi: "^hsi",
  dji: "^dji",
  ndq: "^ndq",
  spx: "^spx",
  nikkei: "^nkx",
  vix: "^vix",
})
const MARKET_SUMMARY_SYMBOL_ENTRIES = Object.entries(MARKET_SUMMARY_SYMBOLS)
const latestCloseTimeframes = ["1d", "1h", "4h", "1w", "1M"]
const latestCloseStmt = db.prepare(`
  SELECT symbol, timeframe, close, volume, timestamp
  FROM klines
  WHERE symbol IN (?, ?, ?, ?) AND timeframe IN (?, ?, ?, ?, ?)
  ORDER BY
    CASE timeframe
      WHEN ? THEN 0
      WHEN ? THEN 1
      WHEN ? THEN 2
      WHEN ? THEN 3
      WHEN ? THEN 4
      ELSE 999
    END,
    timestamp DESC
  LIMIT 1
`)

function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(String(v ?? ""), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function toBinanceSymbol(sym) {
  const s = String(sym || "").trim().toUpperCase()
  if (!s) return null
  if (/^[A-Z0-9]{6,18}$/.test(s)) return s
  if (/^[A-Z]{2,8}$/.test(s)) return `${s}USDT`
  return null
}

function binanceInterval(tf) {
  const v = String(tf || "").trim()
  if (v === "1h") return "1h"
  if (v === "4h") return "4h"
  if (v === "1w") return "1w"
  if (v === "1M") return "1M"
  return "1d"
}

function stooqSymbol(sym) {
  const s = String(sym || "").trim()
  if (!s) return null
  if (STOOQ_SYMBOL_MAP[s]) return STOOQ_SYMBOL_MAP[s]
  const raw = s.toLowerCase()
  if (/^[a-z0-9._^-]{2,16}$/.test(raw)) return raw
  return null
}

function stooqInterval(tf) {
  const v = String(tf || "").trim()
  if (v === "1w") return "w"
  if (v === "1M") return "m"
  return "d"
}

function getLatestCachedClose(symbol) {
  const normalized = String(symbol || "").trim()
  if (!normalized) return null
  const candidates = []
  const pushUnique = (value) => {
    const v = String(value || "").trim()
    if (!v) return
    for (let i = 0; i < candidates.length; i++) {
      if (candidates[i] === v) return
    }
    candidates.push(v)
  }
  pushUnique(normalized)
  pushUnique(normalized.toUpperCase())
  pushUnique(normalized.toLowerCase())
  pushUnique(normalized.replace(/\.(ss|sz|cn)$/i, ""))

  const fallback = candidates[0]
  const c1 = candidates[0]
  const c2 = candidates[1] || fallback
  const c3 = candidates[2] || fallback
  const c4 = candidates[3] || fallback
  const row = latestCloseStmt.get(c1, c2, c3, c4, ...latestCloseTimeframes, ...latestCloseTimeframes)

  if (row) {
    const close = Number(row.close)
    if (!Number.isFinite(close)) return null
    const rawVolume = Number(row.volume)
    return {
      price: close,
      volume: Number.isFinite(rawVolume) ? rawVolume : null,
      timestamp: row.timestamp,
      timeframe: row.timeframe,
      symbol: row.symbol,
    }
  }

  return null
}

function buildSyntheticDepth(midPrice, levels = 20) {
  const mid = Number(midPrice)
  if (!Number.isFinite(mid) || mid <= 0) return { bids: [], asks: [] }
  const lv = clampInt(levels, 1, 100, 20)
  const step = Math.max(mid * 0.0002, mid >= 100 ? 0.1 : mid >= 1 ? 0.001 : 0.000001)
  const qtyBase = Math.max(1, Math.min(50, mid >= 10000 ? 3 : mid >= 1000 ? 8 : 20))
  const minQty = 0.000001
  const bids = []
  const asks = []
  for (let i = 0; i < lv; i++) {
    const k = i + 1
    const bid = mid - step * k
    const ask = mid + step * k
    if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) continue
    const invRoot = 1 / Math.sqrt(k)
    const bidQty = Number((qtyBase * invRoot).toFixed(6))
    const askQty = Number((qtyBase * 0.95 * invRoot).toFixed(6))
    bids.push([Number(bid.toFixed(8)), Math.max(minQty, bidQty)])
    asks.push([Number(ask.toFixed(8)), Math.max(minQty, askQty)])
  }
  return { bids, asks }
}

async function fetchJsonWithTimeout(url, ms, headers) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

async function fetchCsvTailWithTimeout(url, ms, headers, maxLines) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers })
    if (!r.ok) return null
    if (!r.body) return null
    const dec = new TextDecoder("utf-8")
    let buf = ""
    let header = null
    const cap = Math.max(1, Number.parseInt(String(maxLines ?? 1), 10) || 1)
    const tail = new Array(cap)
    let tailCount = 0
    let tailWrite = 0
    const pushTail = (line) => {
      tail[tailWrite] = line
      tailWrite = (tailWrite + 1) % cap
      if (tailCount < cap) tailCount += 1
    }

    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true })
      let idx
      while ((idx = buf.indexOf("\n")) >= 0) {
        const rawLine = buf.slice(0, idx)
        buf = buf.slice(idx + 1)
        const line = rawLine.replace(/\r$/, "")
        if (!line) continue
        if (!header) {
          header = line
          continue
        }
        pushTail(line)
      }
    }

    const last = dec.decode()
    if (last) buf += last
    const finalLine = buf.replace(/\r$/, "").trim()
    if (finalLine) {
      if (!header) header = finalLine
      else pushTail(finalLine)
    }

    if (!header) return null
    const start = tailCount === cap ? tailWrite : 0
    let out = header
    for (let i = 0; i < tailCount; i++) out += `\n${tail[(start + i) % cap]}`
    return out
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

function parseStooqCsv(text, limit) {
  const out = []
  const src = String(text || "").trim()
  if (!src) return out
  let start = 0
  let headerSkipped = false
  while (start <= src.length && out.length < limit) {
    let end = src.indexOf("\n", start)
    if (end < 0) end = src.length
    const raw = src.slice(start, end)
    start = end + 1
    if (!headerSkipped) {
      headerSkipped = true
      continue
    }
    const line = raw.replace(/\r$/, "")
    if (!line) continue
    const parts = line.split(",")
    if (parts.length < 5) continue
    const date = String(parts[0] || "").trim()
    const open = Number(parts[1])
    const high = Number(parts[2])
    const low = Number(parts[3])
    const close = Number(parts[4])
    const volume = parts.length >= 6 ? Number(parts[5]) : 0
    if (!date || !Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) continue
    out.push({
      timestamp: new Date(`${date}T00:00:00.000Z`).toISOString(),
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) ? volume : 0,
    })
  }
  return out
}

function extractLastNonEmptyLine(text) {
  const src = String(text || "")
  let end = src.length
  while (end > 0) {
    const nl = src.lastIndexOf("\n", end - 1)
    const raw = src.slice(nl + 1, end).replace(/\r$/, "").trim()
    if (raw) return raw
    if (nl < 0) break
    end = nl
  }
  return ""
}

async function fetchStooqQuote(symbol, timeoutMs) {
  const u = new URL("https://stooq.com/q/l/")
  u.searchParams.set("s", symbol)
  u.searchParams.set("f", "sd2t2ohlcv")
  u.searchParams.set("h", "n")
  const csv = await fetchCsvTailWithTimeout(u.toString(), timeoutMs, { accept: "text/csv" }, 1)
  if (!csv) return null
  const lastLine = extractLastNonEmptyLine(csv)
  if (!lastLine) return null
  const parts = lastLine.split(",")
  if (parts.length < 7 || parts[5] === "N/D") return null
  const price = Number(parts[5])
  const prev = Number(parts[4])
  const volume = Number(parts[6]) || 0
  if (!Number.isFinite(price)) return null
  return {
    price,
    change: price - (Number.isFinite(prev) ? prev : price),
    volume,
    timestamp: `${parts[1]} ${parts[2]}`.trim(),
  }
}

async function buildMarketSummaryPayload(fetchTimeoutMs) {
  const results = {}
  const quoteStatus = {}
  const nowIso = new Date().toISOString()
  const tasks = new Array(MARKET_SUMMARY_SYMBOL_ENTRIES.length)
  for (let i = 0; i < MARKET_SUMMARY_SYMBOL_ENTRIES.length; i++) {
    const [key, sym] = MARKET_SUMMARY_SYMBOL_ENTRIES[i]
    tasks[i] = (async () => {
      try {
        const quote = await fetchStooqQuote(sym, fetchTimeoutMs)
        quoteStatus[key] = quote ? "ok" : "missing"
        if (quote) results[key] = quote
      } catch {
        quoteStatus[key] = "error"
      }
    })()
  }
  await Promise.all(tasks)

  let totalTurnover = 0
  let status = "中性"
  let turnoverSource = "placeholder_zero"

  const snapshot = await fetchAShareSnapshot()
  if (snapshot && snapshot.totalTurnover) {
    totalTurnover = snapshot.totalTurnover
    turnoverSource = "ashare_snapshot"
  }

  if (totalTurnover > 1500) status = "活跃"
  else if (totalTurnover > 0 && totalTurnover < 1000) status = "低迷"
  else if (totalTurnover >= 1000) status = "中性"

  return {
    indices: results,
    threeMarketsTurnover: {
      total: totalTurnover.toFixed(2),
      unit: "Billion CNY",
      status,
    },
    vix: results.vix,
    updated_at: nowIso,
    meta: {
      cache: "miss",
      generatedAt: nowIso,
      lastError: null,
      fetchTimeoutMs,
      quoteStatus,
      turnoverSource,
    },
  }
}

router.get("/summary", async (req, res) => {
  const cacheTtlMs = clampInt(req.query.cache_ttl_ms, 1000, 300000, 45000)
  const fetchTimeoutMs = clampInt(req.query.fetch_timeout_ms, 800, 8000, 2500)
  const forceRefresh = String(req.query.refresh || "") === "1"
  if (!forceRefresh && summaryCache.data && Date.now() - summaryCache.generatedAt < cacheTtlMs) {
    res.json({
      ...summaryCache.data,
      meta: {
        ...(summaryCache.data.meta || {}),
        cache: "hit",
        generatedAt: new Date(summaryCache.generatedAt).toISOString(),
        lastError: summaryCache.lastError,
      },
    })
    return
  }
  try {
    const payload = await cachedAsync(
      `market_summary_refresh:${fetchTimeoutMs}`,
      { ttlMs: 1500, ttlOnEmptyMs: 300, cacheEmpty: false },
      () => buildMarketSummaryPayload(fetchTimeoutMs),
    )
    summaryCache.data = payload
    summaryCache.generatedAt = Date.now()
    summaryCache.lastError = null
    summaryCache.lastSuccessAt = summaryCache.generatedAt
    summaryCache.stats = {
      quoteStatus: payload?.meta?.quoteStatus || {},
      turnoverSource: payload?.meta?.turnoverSource || null,
      fetchTimeoutMs,
    }
    res.json(payload)
  } catch (err) {
    summaryCache.lastError = "market_summary_failed"
    summaryCache.lastFailureAt = Date.now()
    if (summaryCache.data) {
      res.json({
        ...summaryCache.data,
        meta: {
          ...(summaryCache.data.meta || {}),
          cache: "stale_fallback",
          generatedAt: new Date(summaryCache.generatedAt).toISOString(),
          lastError: summaryCache.lastError,
        },
      })
      return
    }
    res.status(500).json({ error: "Failed to fetch market summary" })
  }
})

router.get("/resolve", (req, res) => {
  const q = String(req.query.q || "").trim()
  if (!q) {
    res.status(400).json({ error: "q_required" })
    return
  }
  const limit = clampInt(req.query.limit, 1, 50, 20)
  const out = []

  const b = toBinanceSymbol(q)
  if (b) {
    out.push({ provider: "binance", symbol: b, kind: "crypto" })
  }

  const s1 = stooqSymbol(q)
  if (s1) {
    out.push({ provider: "stooq", symbol: s1, kind: "market" })
  }

  const upper = q.toUpperCase()
  const lower = q.toLowerCase()
  if (/^[A-Z]{1,6}$/.test(upper)) {
    out.push({ provider: "stooq", symbol: `${lower}.us`, kind: "stock_or_etf" })
  }
  if (/^\d{6}(\.cn)?$/i.test(lower)) {
    out.push({ provider: "stooq", symbol: lower.endsWith(".cn") ? lower : `${lower}.cn`, kind: "stock_cn" })
  }

  const items = []
  const seen = new Set()
  for (let i = 0; i < out.length && items.length < limit; i++) {
    const item = out[i]
    const key = `${item.provider}:${item.symbol}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push(item)
  }
  res.json({ items })
})

router.get("/kline", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim()
  if (!symbol) {
    res.status(400).json({ error: "symbol parameter is required" })
    return
  }

  const limit = clampInt(req.query.limit, 1, 1000, 120)
  const reqTf = String(req.query.timeframe || "").trim()
  const timeframe = binanceInterval(reqTf)

  // Try fetching from cache first
  try {
    const cached = selectKlineCacheStmt.all(symbol, timeframe, limit)

    if (cached.length >= limit / 2) {
      // If we have enough recent data, return it
      // For simplicity, we just return what we have if it's more than half of the requested limit
      // and let the client decide if they want more.
      const lastTs = new Date(cached[0].timestamp).getTime()
      const now = Date.now()
      const ttl = timeframe === "1h" ? 3600000 : timeframe === "4h" ? 14400000 : 86400000
      
      if (now - lastTs < ttl) {
        const data = new Array(cached.length)
        for (let i = cached.length - 1, outIdx = 0; i >= 0; i--, outIdx++) {
          const row = cached[i]
          data[outIdx] = {
            timestamp: row.timestamp,
            open: row.open,
            high: row.high,
            low: row.low,
            close: row.close,
            volume: row.volume,
          }
        }
        res.json({ 
          symbol, 
          timeframe, 
          data, 
          meta: { provider: "cache" } 
        })
        return
      }
    }
  } catch (err) {
    console.error("[DB] Cache read failed:", err)
  }

  const binanceSymbol = toBinanceSymbol(symbol)
  if (binanceSymbol) {
    let data = null
    try {
      data = await cachedAsync(
        `market_kline_binance:${binanceSymbol}:${timeframe}:${limit}`,
        { ttlMs: 2500, ttlOnEmptyMs: 500, cacheEmpty: false },
        async () => {
          const u = new URL("https://api.binance.com/api/v3/klines")
          u.searchParams.set("symbol", binanceSymbol)
          u.searchParams.set("interval", timeframe)
          u.searchParams.set("limit", String(limit))
          const rows = await fetchJsonWithTimeout(u.toString(), 9000, { accept: "application/json" })
          if (!Array.isArray(rows)) {
            throw Object.assign(new Error("binance_kline_failed"), { status: 502, code: "binance_kline_failed" })
          }
          const parsed = []
          for (const row of rows) {
            if (!Array.isArray(row) || row.length < 6) continue
            const open = Number(row[1])
            const high = Number(row[2])
            const low = Number(row[3])
            const close = Number(row[4])
            const volume = Number(row[5])
            if (!Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) continue
            parsed.push({
              timestamp: new Date(Number(row[0])).toISOString(),
              open,
              high,
              low,
              close,
              volume,
            })
          }
          return parsed
        },
      )
    } catch (err) {
      const status = Number.isFinite(Number(err?.status)) ? Number(err.status) : 502
      const code = String(err?.code || "binance_kline_failed")
      res.status(status).json({ error: code })
      return
    }

    // Save to cache
    if (data.length > 0) {
      try {
        upsertKlinesTx(data, symbol, timeframe)
      } catch (err) {
        console.error("[DB] Cache write failed:", err)
      }
    }

    res.json({ symbol, timeframe, data, meta: { provider: "binance" } })
    return
  }

  // A-Share special handling (Sina Finance)
  const isAShare = /^\d{6}(\.ss|\.sz|\.cn)?$/i.test(symbol)
  if (isAShare) {
    const rawSym = symbol.replace(/\.(ss|sz|cn)$/i, "")
    // Sina scale: 5, 15, 30, 60, 240
    let scale = 240
    if (reqTf === "1h") scale = 60
    else if (reqTf === "4h") scale = 240
    
    const sinaData = await fetchSinaKline(rawSym, scale, limit)
    if (sinaData && sinaData.length > 0) {
      const normalizedSinaTf = reqTf || "1d"
      try {
        upsertKlinesTx(sinaData, symbol, normalizedSinaTf)
      } catch (err) {
        console.error("[DB] Cache write failed:", err)
      }
      res.json({ symbol, timeframe: normalizedSinaTf, data: sinaData, meta: { provider: "sina" } })
      return
    }
  }

  const stooq = stooqSymbol(symbol)
  if (!stooq) {
    res.status(400).json({ error: "unsupported_symbol" })
    return
  }

  const i = stooqInterval(reqTf)
  const stooqTf = i === "d" ? "1d" : i === "w" ? "1w" : "1M"
  let data = null
  try {
    data = await cachedAsync(
      `market_kline_stooq:${stooq}:${i}:${limit}`,
      { ttlMs: 3500, ttlOnEmptyMs: 600, cacheEmpty: false },
      async () => {
        const u = new URL("https://stooq.com/q/d/l/")
        u.searchParams.set("s", stooq)
        u.searchParams.set("i", i)
        const csv = await fetchCsvTailWithTimeout(u.toString(), 12000, { accept: "text/csv" }, limit + 5)
        if (!csv) throw Object.assign(new Error("stooq_kline_failed"), { status: 502, code: "stooq_kline_failed" })
        const parsed = parseStooqCsv(csv, limit)
        if (!parsed.length) throw Object.assign(new Error("stooq_kline_empty"), { status: 502, code: "stooq_kline_empty" })
        return parsed
      },
    )
  } catch (err) {
    const status = Number.isFinite(Number(err?.status)) ? Number(err.status) : 502
    const code = String(err?.code || "stooq_kline_failed")
    res.status(status).json({ error: code })
    return
  }

  // Save to cache for stooq
  if (data.length > 0) {
    try {
      upsertKlinesTx(data, symbol, stooqTf)
    } catch (err) {
      console.error("[DB] Cache write failed:", err)
    }
  }

  res.json({ symbol, timeframe: stooqTf, data, meta: { provider: "stooq" } })
})

router.get("/depth", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim()
  if (!symbol) {
    res.status(400).json({ error: "symbol parameter is required" })
    return
  }

  const binanceSymbol = toBinanceSymbol(symbol)
  if (!binanceSymbol) {
    res.status(501).json({ error: "depth_not_supported" })
    return
  }
  const timeoutMs = clampInt(req.query.timeout_ms, 400, 3000, 700)

  let depthPayload = null
  try {
    depthPayload = await cachedAsync(
      `market_depth:${binanceSymbol}:${timeoutMs}`,
      { ttlMs: 20000, ttlOnEmptyMs: 2500, cacheEmpty: false },
      async () => {
        const u = new URL("https://api.binance.com/api/v3/depth")
        u.searchParams.set("symbol", binanceSymbol)
        u.searchParams.set("limit", "100")

        const js = await fetchJsonWithTimeout(u.toString(), timeoutMs, { accept: "application/json" })
        const bidsRaw = Array.isArray(js?.bids) ? js.bids : []
        const asksRaw = Array.isArray(js?.asks) ? js.asks : []

        const bids = []
        for (let i = 0; i < bidsRaw.length && i < 50 && bids.length < 20; i++) {
          const row = bidsRaw[i]
          if (!Array.isArray(row) || row.length < 2) continue
          const price = Number(row[0])
          const qty = Number(row[1])
          if (!Number.isFinite(price) || !Number.isFinite(qty)) continue
          bids.push([price, qty])
        }

        const asks = []
        for (let i = 0; i < asksRaw.length && i < 50 && asks.length < 20; i++) {
          const row = asksRaw[i]
          if (!Array.isArray(row) || row.length < 2) continue
          const price = Number(row[0])
          const qty = Number(row[1])
          if (!Number.isFinite(price) || !Number.isFinite(qty)) continue
          asks.push([price, qty])
        }

        if (bids.length && asks.length) {
          return { bids, asks, updated_at: new Date().toISOString(), meta: { provider: "binance" } }
        }

        let referencePrice = null
        const cached = getLatestCachedClose(symbol)
        if (cached && Number.isFinite(cached.price)) referencePrice = cached.price
        if (!Number.isFinite(referencePrice)) {
          const tickerUrl = new URL("https://api.binance.com/api/v3/ticker/price")
          tickerUrl.searchParams.set("symbol", binanceSymbol)
          const ticker = await fetchJsonWithTimeout(tickerUrl.toString(), Math.max(300, Math.floor(timeoutMs * 0.6)), { accept: "application/json" })
          if (ticker && Number.isFinite(Number(ticker.price))) referencePrice = Number(ticker.price)
        }

        if (Number.isFinite(referencePrice) && referencePrice > 0) {
          const synthetic = buildSyntheticDepth(referencePrice, 20)
          if (synthetic.bids.length && synthetic.asks.length) {
            return {
              bids: synthetic.bids,
              asks: synthetic.asks,
              updated_at: new Date().toISOString(),
              meta: {
                provider: "synthetic_depth_fallback",
                degraded: true,
                reason: "binance_depth_failed",
                referencePrice,
              },
            }
          }
        }

        throw Object.assign(new Error("binance_depth_failed"), { status: 502, code: "binance_depth_failed" })
      },
    )
  } catch (err) {
    const status = Number.isFinite(Number(err?.status)) ? Number(err.status) : 502
    const code = String(err?.code || "binance_depth_failed")
    res.status(status).json({ error: code })
    return
  }

  res.json({ symbol, ...depthPayload })
})

router.get("/quotes", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim()
  if (!symbol) {
    res.status(400).json({ error: "symbol parameter is required" })
    return
  }
  const refreshLive = String(req.query.refresh || req.query.live || "") === "1"
  const cached = getLatestCachedClose(symbol)
  if (!refreshLive && cached) {
    res.json({
      symbol,
      price: cached.price,
      volume: cached.volume,
      meta: {
        provider: "cache_fast",
        cachedSymbol: cached.symbol,
        cachedTimeframe: cached.timeframe,
        cachedAt: cached.timestamp,
      },
    })
    return
  }
  const quoteCacheKeySymbol = symbol.toLowerCase()

  const liveQuote = await cachedAsync(
    `market_quote_live:${quoteCacheKeySymbol}`,
    { ttlMs: 3000, ttlOnEmptyMs: 500, cacheEmpty: true },
    async () => {
      // Try Binance for crypto quotes.
      const binanceSymbol = toBinanceSymbol(symbol)
      if (binanceSymbol) {
        const u = new URL("https://api.binance.com/api/v3/ticker/price")
        u.searchParams.set("symbol", binanceSymbol)
        try {
          const json = await fetchJsonWithTimeout(u.toString(), 5000, { accept: "application/json" })
          if (json && json.price) {
            return { symbol, price: Number(json.price), meta: { provider: "binance" } }
          }
        } catch (err) {
          console.error(`[Binance Quotes] Failed for ${symbol}:`, err)
        }
      }

      // Try Stooq for other market quotes.
      const stooq = stooqSymbol(symbol)
      if (stooq) {
        try {
          const quote = await fetchStooqQuote(stooq, 5000)
          if (quote && Number.isFinite(quote.price)) return { symbol, price: quote.price, meta: { provider: "stooq" } }
        } catch (err) {
          console.error(`[Stooq Quotes] Failed for ${symbol}:`, err)
        }
      }
      return null
    },
  )

  if (liveQuote) {
    res.json(liveQuote)
    return
  }

  if (cached) {
    res.json({
      symbol,
      price: cached.price,
      volume: cached.volume,
      meta: {
        provider: "cache",
        cachedSymbol: cached.symbol,
        cachedTimeframe: cached.timeframe,
        cachedAt: cached.timestamp,
      },
    })
    return
  }

  res.status(404).json({ error: "quote_not_found_or_unsupported_symbol" })
})

function calculateIndicatorSnapshotFromRows(rows) {
  const len = Array.isArray(rows) ? rows.length : 0
  if (!len) return { rsi: null, ma20: null, ma50: null, lastPrice: null }

  let ma20 = null
  let ma50 = null
  let sum20 = 0
  let sum50 = 0
  const win20 = new Array(20)
  const win50 = new Array(50)
  let idx20 = 0
  let idx50 = 0
  let cnt20 = 0
  let cnt50 = 0

  const period = 14
  let gains = 0
  let losses = 0
  let avgGain = 0
  let avgLoss = 0
  let seeded = false
  let prevClose = Number(rows[0]?.close)
  let lastPrice = Number.isFinite(prevClose) ? prevClose : null

  for (let i = 0; i < len; i++) {
    const cur = Number(rows[i]?.close)
    if (Number.isFinite(cur)) lastPrice = cur
    const curVal = Number.isFinite(cur) ? cur : 0
    if (cnt20 < 20) {
      win20[cnt20] = curVal
      sum20 += curVal
      cnt20 += 1
    } else {
      sum20 += curVal - win20[idx20]
      win20[idx20] = curVal
      idx20 = (idx20 + 1) % 20
    }
    if (cnt20 === 20) ma20 = sum20 / 20

    if (cnt50 < 50) {
      win50[cnt50] = curVal
      sum50 += curVal
      cnt50 += 1
    } else {
      sum50 += curVal - win50[idx50]
      win50[idx50] = curVal
      idx50 = (idx50 + 1) % 50
    }
    if (cnt50 === 50) ma50 = sum50 / 50

    if (i > 0) {
      const diff = cur - prevClose
      if (i <= period) {
        if (Number.isFinite(diff)) {
          if (diff >= 0) gains += diff
          else losses -= diff
        }
        if (i === period) {
          avgGain = gains / period
          avgLoss = losses / period
          seeded = true
        }
      } else if (seeded && Number.isFinite(diff)) {
        if (diff >= 0) {
          avgGain = (avgGain * (period - 1) + diff) / period
          avgLoss = (avgLoss * (period - 1)) / period
        } else {
          avgGain = (avgGain * (period - 1)) / period
          avgLoss = (avgLoss * (period - 1) - diff) / period
        }
      }
    }
    prevClose = cur
  }

  let rsi = null
  if (len >= period + 1 && seeded) {
    if (avgLoss === 0) rsi = 100
    else {
      const rs = avgGain / avgLoss
      rsi = 100 - 100 / (1 + rs)
    }
  }

  return { rsi, ma20, ma50, lastPrice }
}

router.get("/indicators", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim()
  if (!symbol) {
    res.status(400).json({ error: "symbol parameter is required" })
    return
  }
  const timeframe = String(req.query.timeframe || "1d").trim()
  const indicatorCacheKey = `market_indicators:${symbol.toLowerCase()}:${timeframe}`

  try {
    const payload = await cachedAsync(
      indicatorCacheKey,
      { ttlMs: 2000, ttlOnEmptyMs: 500, cacheEmpty: false },
      async () => {
        const cached = selectIndicatorClosesStmt.all(symbol, timeframe)

        if (cached.length < 20) {
          throw Object.assign(new Error("indicators_not_enough_data"), { status: 400, code: "Not enough data for indicators" })
        }

        const { rsi, ma20, ma50, lastPrice } = calculateIndicatorSnapshotFromRows(cached)

        return {
          symbol,
          timeframe,
          rsi: Number.isFinite(rsi) ? rsi.toFixed(2) : null,
          ma20: Number.isFinite(ma20) ? ma20.toFixed(2) : null,
          ma50: Number.isFinite(ma50) ? ma50.toFixed(2) : null,
          lastPrice,
          timestamp: new Date().toISOString(),
        }
      },
    )
    res.json(payload)
  } catch (err) {
    if (Number(err?.status) === 400) {
      res.status(400).json({ error: String(err?.code || "Not enough data for indicators") })
      return
    }
    console.error("[Indicators] Error:", err)
    res.status(500).json({ error: "Internal error" })
  }
})

export default router
