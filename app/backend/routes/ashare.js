import express from "express"
import { fetchAShareSnapshot, fetchJsonWithTimeout } from "../utils/scrapers.js"
import { cachedAsync, invalidateCacheKey } from "../utils/requestCache.js"

const router = express.Router()

function todayLabel() {
  return new Date().toISOString().split("T")[0]
}

const EASTMONEY_TIMEOUT_MS = 1500
const LONGHU_TTL_MS = 60_000
const NORTHBOUND_TTL_MS = 90_000

function isForceRefresh(req) {
  const refresh = String(req.query?.refresh || "").trim() === "1"
  const live = String(req.query?.live || "").trim() === "1"
  return refresh || live
}

router.get("/turnover", async (_req, res) => {
  try {
    const snapshot = await fetchAShareSnapshot()
    const totalBillion = Number(snapshot?.totalTurnover)
    if (Number.isFinite(totalBillion) && totalBillion > 0) {
      res.json({
        total: totalBillion.toFixed(2),
        unit: "Billion CNY",
        timestamp: new Date().toISOString(),
        status: totalBillion > 1500 ? "活跃" : totalBillion < 1000 ? "低迷" : "中性",
        sourceStatus: "real",
      })
      return
    }
  } catch {}

  res.json({
    total: "0.00",
    unit: "Billion CNY",
    timestamp: new Date().toISOString(),
    status: "待补数据",
    sourceStatus: "fallback",
    error: "failed_to_fetch_turnover",
  })
})

router.get("/longhu", async (req, res) => {
  const today = todayLabel()
  const cacheKey = `ashare:longhu:${today}`
  if (isForceRefresh(req)) invalidateCacheKey(cacheKey)
  const items = await cachedAsync(
    cacheKey,
    { ttlMs: LONGHU_TTL_MS, ttlOnEmptyMs: 12_000, cacheEmpty: true, maxEntries: 128 },
    async () => {
      try {
        const url = `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_DAILY_BILLBOARD_DETAILSNEW&columns=ALL&filter=(TRADE_DATE%3D'${today}')&pageNumber=1&pageSize=20`
        const data = await fetchJsonWithTimeout(url, { ms: EASTMONEY_TIMEOUT_MS })
        return Array.isArray(data?.result?.data) ? data.result.data : []
      } catch {
        return []
      }
    },
  )
  if (Array.isArray(items) && items.length > 0) {
    res.json({ items, sourceStatus: "real" })
    return
  }
  res.json({
    items: Array.isArray(items) ? items : [],
    sourceStatus: "fallback",
    error: "failed_to_fetch_longhu",
  })
})

router.get("/northbound", async (req, res) => {
  const cacheKey = "ashare:northbound"
  if (isForceRefresh(req)) invalidateCacheKey(cacheKey)
  const payload = await cachedAsync(
    cacheKey,
    { ttlMs: NORTHBOUND_TTL_MS, ttlOnEmptyMs: 12_000, cacheEmpty: true, maxEntries: 128 },
    async () => {
      try {
        const url = "https://push2.eastmoney.com/api/qt/kamt.rt/get?fields1=f1,f2,f3,f4&fields2=f51,f52,f53,f54,f55,f56"
        const data = await fetchJsonWithTimeout(url, { ms: EASTMONEY_TIMEOUT_MS })
        return data?.data && typeof data.data === "object" ? data.data : null
      } catch {
        return null
      }
    },
  )
  if (payload && typeof payload === "object") {
    res.json({ ...payload, sourceStatus: "real" })
    return
  }
  res.json({
    hk2sh: null,
    hk2sz: null,
    sh2hk: null,
    sz2hk: null,
    sourceStatus: "fallback",
    error: "failed_to_fetch_northbound",
  })
})

export default router
