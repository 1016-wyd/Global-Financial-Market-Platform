import express from "express"
import {
  fetchJin10News,
  fetchWSCNNews,
  fetchEastmoneyReports,
  fetchJuchaoAnnouncements,
  fetchMacroCalendar
} from "../utils/scrapers.js"
import { cachedAsync } from "../utils/requestCache.js"

const router = express.Router()
const trackedAssets = [
  { token: "BTC", label: "BTC", bucket: "crypto" },
  { token: "ETH", label: "ETH", bucket: "crypto" },
  { token: "SOL", label: "SOL", bucket: "crypto" },
  { token: "比特币", label: "BTC", bucket: "crypto" },
  { token: "以太坊", label: "ETH", bucket: "crypto" },
  { token: "纳指", label: "纳指", bucket: "stock" },
  { token: "纳斯达克", label: "纳指", bucket: "stock" },
  { token: "标普", label: "标普500", bucket: "stock" },
  { token: "A股", label: "A股", bucket: "stock" },
  { token: "黄金", label: "黄金", bucket: "commodity" },
  { token: "原油", label: "原油", bucket: "commodity" },
  { token: "美元", label: "美元指数", bucket: "fiat" },
  { token: "人民币", label: "人民币", bucket: "fiat" },
]

const sentimentByText = (text) => {
  const s = String(text || "")
  if (/(上涨|走强|新高|突破|反弹|增持|利好|回暖|降息)/.test(s)) return "看多"
  if (/(下跌|走弱|跳水|暴跌|抛售|利空|承压|加息|收紧)/.test(s)) return "看空"
  return "中性"
}

async function fetchMergedOpinionItems(perSourceLimit) {
  const limit = Math.max(5, Math.min(80, Number(perSourceLimit) || 20))
  return cachedAsync(
    `opinion:merged:${limit}`,
    { ttlMs: 60_000, ttlOnEmptyMs: 20_000, cacheEmpty: true },
    async () => {
      const [jin10, wscn] = await Promise.all([
        fetchJin10News(limit),
        fetchWSCNNews(limit),
      ])
      const merged = new Array(jin10.length + wscn.length)
      let idx = 0
      for (let i = 0; i < jin10.length; i++, idx++) {
        merged[idx] = {
          ...jin10[i],
          sourceType: "real",
        }
      }
      for (let i = 0; i < wscn.length; i++, idx++) {
        merged[idx] = {
          ...wscn[i],
          sourceType: "real",
        }
      }
      merged.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
      return merged
    },
  )
}

function detectAssetMeta(text) {
  const s = String(text || "")
  return trackedAssets.find((item) => s.includes(item.token)) || null
}

function buildSentiment(items) {
  const buckets = {
    crypto: { label: "加密货币", score: 50, count: 0 },
    stock: { label: "全球股市", score: 50, count: 0 },
    commodity: { label: "大宗商品", score: 50, count: 0 },
    fiat: { label: "外汇市场", score: 50, count: 0 },
  }

  for (const item of items) {
    const text = `${item.category || ""} ${item.content || ""}`
    const assetMeta = detectAssetMeta(text)
    const bucketKey = assetMeta?.bucket || (String(item.category || "").includes("加息") || String(item.category || "").includes("宏观") ? "fiat" : "stock")
    const stance = sentimentByText(text)
    const bucket = buckets[bucketKey]
    if (!bucket) continue
    bucket.count += 1
    if (stance === "看多") bucket.score += 6
    if (stance === "看空") bucket.score -= 6
  }

  const categories = []
  let populatedCount = 0
  let populatedScoreSum = 0
  for (const key in buckets) {
    const value = buckets[key]
    const clampedScore = Math.max(0, Math.min(100, value.score))
    categories.push({
      key,
      value: clampedScore,
      label: value.label,
    })
    if (value.count > 0) {
      populatedCount += 1
      populatedScoreSum += clampedScore
    }
  }
  const main = populatedCount ? Math.round(populatedScoreSum / populatedCount) : 50

  return { main, categories }
}

function buildBehaviors(items, limit = 20) {
  const out = []
  const upper = Math.min(items.length, Math.max(0, Number(limit) || 0))
  for (let index = 0; index < upper; index++) {
    const item = items[index]
    const text = `${item.category || ""} ${item.content || ""}`
    const assetMeta = detectAssetMeta(text)
    const sentiment = sentimentByText(text)
    const role = item.platform === "Jin10" ? "宏观快讯" : item.platform === "WallStreetCN" ? "财经媒体" : "资讯源"
    const strengthBase = typeof item.heat === "number" ? item.heat : 400
    out.push({
      id: `behavior_${item.id || index}`,
      role,
      sentiment,
      target: assetMeta?.label || "全市场",
      desc: String(item.content || "").slice(0, 120) || `${role} 发布了新的市场信息`,
      strength: Math.max(1, Math.min(100, Math.round(strengthBase / 12))),
      timestamp: Number(item.timestamp || 0) || Date.now(),
    })
  }
  return out
}

function matchesQuery(item, q) {
  const query = String(q || "").trim().toLowerCase()
  if (!query) return true
  const haystack =
    `${item?.title || ""} ${item?.content || ""} ${item?.event || ""} ${item?.country || ""} ${item?.code || ""} ${item?.name || ""} ${item?.author || ""} ${item?.org || ""} ${item?.category || ""}`
      .toLowerCase()
  return haystack.includes(query)
}

function parseLimit(value, fallback, min, max) {
  const n = Number.parseInt(String(value ?? ""), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function collectMatched(items, limit, predicate) {
  const out = []
  for (let i = 0; i < items.length && out.length < limit; i++) {
    const item = items[i]
    if (!predicate(item)) continue
    out.push(item)
  }
  return out
}

const generateSandboxScenario = () => {
  return [
    {
      id: "sc_1",
      title: "美联储意外加息 50BP",
      characters: [
        { name: "鲍威尔", behavior: "发表鹰派演讲", result: "美指飙升，黄金跳水" },
        { name: "特朗普", behavior: "社交媒体抨击高利率", result: "市场波动率增加" },
        { name: "大型对冲基金", behavior: "做空纳指", result: "科技股领跌" }
      ],
      timeframe: "24小时内",
      expectedOutcome: "全球流动性收紧，风险资产承压"
    },
    {
      id: "sc_2",
      title: "A股放量大涨突破 3500",
      characters: [
        { name: "证监会", behavior: "发布利好政策", result: "信心回归，大面普涨" },
        { name: "顶级游资", behavior: "主攻券商、科技", result: "成交额超1.5万亿，人气爆棚" },
        { name: "巴菲特式投资者", behavior: "审视财报，寻找护城河", result: "避免被游资陷阱迷惑" }
      ],
      timeframe: "1周内",
      expectedOutcome: "进入牛市初期，估值修复"
    },
    {
      id: "sc_3",
      title: "马斯克宣布支持某种加密支付",
      characters: [
        { name: "马斯克", behavior: "发布推文图表", result: "相关币种瞬间拉升" },
        { name: "散户", behavior: "FOMO入场", result: "成交量放大" },
        { name: "交易所", behavior: "深度变薄", result: "点差扩大" }
      ],
      timeframe: "1小时内",
      expectedOutcome: "短线投机情绪达到顶峰"
    }
  ]
}

router.get("/summary", async (_req, res) => {
  const items = await fetchMergedOpinionItems(20)
  res.json({
    sentiment: buildSentiment(items),
    behaviors: buildBehaviors(items, 30),
    meta: {
      sourceCount: items.length,
      generatedAt: new Date().toISOString(),
      fallbackUsed: items.length === 0,
    }
  })
})

router.get("/stream", async (req, res) => {
  const limit = parseLimit(req.query.limit, 20, 1, 200)
  const perSource = Math.max(5, Math.ceil(limit / 2))
  const items = await fetchMergedOpinionItems(perSource)

  res.json({
    items: items.slice(0, limit),
    meta: {
      sourceCount: items.length,
      fallbackUsed: false,
      generatedAt: new Date().toISOString(),
    }
  })
})

router.get("/behavior", (req, res) => {
  const limit = parseLimit(req.query.limit, 20, 1, 200)
  res.json({ items: [], limit })
})

router.get("/sandbox", (req, res) => {
  res.json({ scenarios: generateSandboxScenario() })
})

router.get("/reports", async (req, res) => {
  const limit = parseLimit(req.query.limit, 10, 1, 100)
  const q = String(req.query.q || "").trim()
  const cacheKey = `opinion:reports:${limit}:${q.toLowerCase()}`
  const reports = await cachedAsync(
    cacheKey,
    { ttlMs: 60_000, ttlOnEmptyMs: 20_000, cacheEmpty: true, maxEntries: 256 },
    () => fetchEastmoneyReports(Math.max(limit * 2, limit)),
  )
  const filtered = collectMatched(reports, limit, (item) => matchesQuery(item, q))
  res.json({
    items: filtered,
    meta: {
      source: "eastmoney",
      sourceStatus: reports.length > 0 ? "real" : "empty",
      query: q || null,
      totalFetched: reports.length,
    }
  })
})

router.get("/announcements", async (req, res) => {
  const limit = parseLimit(req.query.limit, 10, 1, 100)
  const q = String(req.query.q || "").trim()
  const cacheKey = `opinion:announcements:${limit}:${q.toLowerCase()}`
  const announcements = await cachedAsync(
    cacheKey,
    { ttlMs: 60_000, ttlOnEmptyMs: 20_000, cacheEmpty: true, maxEntries: 256 },
    () => fetchJuchaoAnnouncements(Math.max(limit * 2, limit)),
  )
  const filtered = collectMatched(announcements, limit, (item) => matchesQuery(item, q))
  res.json({
    items: filtered,
    meta: {
      source: "eastmoney_search_proxy",
      sourceStatus: announcements.length > 0 ? "real_proxy" : "empty",
      query: q || null,
      totalFetched: announcements.length,
    }
  })
})

router.get("/calendar", async (req, res) => {
  const limit = parseLimit(req.query.limit, 50, 1, 200)
  const country = String(req.query.country || "").trim()
  const q = String(req.query.q || "").trim()
  const cacheKey = `opinion:calendar:${limit}:${country.toLowerCase()}:${q.toLowerCase()}`
  const calendar = await cachedAsync(
    cacheKey,
    { ttlMs: 60_000, ttlOnEmptyMs: 20_000, cacheEmpty: true, maxEntries: 256 },
    () => fetchMacroCalendar(),
  )
  const filtered = collectMatched(calendar, limit, (item) => {
    if (country && !String(item.country || "").includes(country)) return false
    if (q && !matchesQuery(item, q)) return false
    return true
  })
  res.json({
    items: filtered,
    meta: {
      source: "jin10",
      sourceStatus: calendar.length > 0 ? "real" : "empty",
      country: country || null,
      query: q || null,
      totalFetched: calendar.length,
    }
  })
})

export default router
