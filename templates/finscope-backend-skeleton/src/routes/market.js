import express from "express"
import { MARKET_CATALOG } from "../data/marketCatalog.js"
import { refreshMarketQuotes } from "../services/market.js"

export default function createMarketRouter({ cache, broadcastMarketUpdate }) {
  const router = express.Router()

  router.get("/catalog", (_req, res) => {
    res.json({
      items: MARKET_CATALOG.map((x) => ({
        id: x.id,
        name: x.name,
        category: x.category,
        provider: x.provider,
        symbol: x.symbol,
        sourceName: x.sourceName,
        sourceUrl: x.sourceUrl,
      })),
    })
  })

  router.get("/assets", async (req, res) => {
    const limit = Math.max(1, Math.min(500, Number.parseInt(String(req.query.limit || "200"), 10) || 200))
    const refresh = String(req.query.refresh || "") === "1"
    const ttlMs = 5000
    if (refresh || !cache.lastFetchedAt || Date.now() - cache.lastFetchedAt > ttlMs) {
      await refreshMarketQuotes(MARKET_CATALOG, cache, broadcastMarketUpdate)
    }
    const items = Array.from(cache.byId.values()).slice(0, limit)
    res.json({ items, meta: { cachedAt: cache.lastFetchedAt || null, error: cache.lastError, count: items.length } })
  })

  router.post("/quotes", async (req, res) => {
    const names = Array.isArray(req.body?.names) ? req.body.names.map((x) => String(x)).filter(Boolean).slice(0, 200) : []
    const entries = names.map((n) => MARKET_CATALOG.find((x) => x.name === n)).filter(Boolean)
    const uniq = new Map(entries.map((e) => [e.id, e]))
    const list = Array.from(uniq.values())
    if (list.length === 0) {
      res.json({ items: [], meta: { cachedAt: cache.lastFetchedAt || null, error: "no_match" } })
      return
    }
    const ttlMs = 5000
    const hasMissing = list.some((e) => !cache.byId.has(e.id))
    if (hasMissing || !cache.lastFetchedAt || Date.now() - cache.lastFetchedAt > ttlMs) {
      await refreshMarketQuotes(list, cache, broadcastMarketUpdate)
    }
    const items = list.map((e) => cache.byId.get(e.id)).filter(Boolean)
    res.json({ items, meta: { cachedAt: cache.lastFetchedAt || null, error: cache.lastError, count: items.length } })
  })

  return router
}

