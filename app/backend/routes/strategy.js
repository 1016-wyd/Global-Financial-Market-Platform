import express from "express"
import db from "../db.js"
import { fetchSinaKline } from "../utils/scrapers.js"
import { createHash, randomBytes } from "node:crypto"
import { readFile } from "node:fs/promises"
import { cachedAsync, invalidateCacheKey, invalidateCachePrefix } from "../utils/requestCache.js"

const router = express.Router()
const upsertKlineStmt = db.prepare(`
  INSERT OR REPLACE INTO klines (symbol, timeframe, open, high, low, close, volume, timestamp)
  VALUES (@symbol, @timeframe, @open, @high, @low, @close, @volume, @timestamp)
`)
const upsertKlinesTx = db.transaction((items, symbol, timeframe) => {
  for (const item of items) upsertKlineStmt.run({ ...item, symbol, timeframe })
})
const selectRecentKlinesAscStmt = db.prepare(`
  SELECT * FROM (
    SELECT * FROM klines
    WHERE symbol = ? AND timeframe = ?
    ORDER BY timestamp DESC
    LIMIT ?
  ) t
  ORDER BY timestamp ASC
`)
const insertBacktestStmt = db.prepare(`
  INSERT OR REPLACE INTO strategy_backtests (
    id, symbol, timeframe, strategy_json, report_json, summary_json, meta_json, ai_analysis, created_at, updated_at, label, notes, tags_json
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`)
const selectBacktestDetailStmt = db.prepare(`
  SELECT id, symbol, timeframe, strategy_json, report_json, summary_json, meta_json, ai_analysis, created_at, updated_at, label, notes, tags_json
  FROM strategy_backtests
  WHERE id = ?
`)
const selectBacktestPatchStmt = db.prepare(`
  SELECT id, label, notes, tags_json, created_at
  FROM strategy_backtests
  WHERE id = ?
`)
const updateBacktestMetaStmt = db.prepare(`
  UPDATE strategy_backtests
  SET label = ?, notes = ?, tags_json = ?, updated_at = ?
  WHERE id = ?
`)
const selectBacktestExistsStmt = db.prepare("SELECT id FROM strategy_backtests WHERE id = ?")
const deleteBacktestStmt = db.prepare("DELETE FROM strategy_backtests WHERE id = ?")
const deleteBacktestTagsStmt = db.prepare("DELETE FROM strategy_backtest_tags WHERE backtest_id = ?")
const insertBacktestTagStmt = db.prepare(`
  INSERT OR IGNORE INTO strategy_backtest_tags (backtest_id, tag, created_at)
  VALUES (?, ?, ?)
`)
const replaceBacktestTagsTx = db.transaction((backtestId, tags, createdAt) => {
  deleteBacktestTagsStmt.run(backtestId)
  if (!Array.isArray(tags) || tags.length === 0) return
  const uniq = new Set()
  for (let i = 0; i < tags.length && uniq.size < 24; i++) {
    const tag = String(tags[i] || "").trim().slice(0, 24)
    if (!tag || uniq.has(tag)) continue
    uniq.add(tag)
    insertBacktestTagStmt.run(backtestId, tag, Number(createdAt) || 0)
  }
})
const listBacktestsStmtCache = new Map()
const summarizeBacktestsStmtCache = new Map()
const VALID_ADAPTIVE_PROFILES = new Set(["conservative", "balanced", "aggressive"])
const PRICE_COMPARATOR_MAP = Object.freeze({
  ">": (lhs, rhs) => lhs > rhs,
  "<": (lhs, rhs) => lhs < rhs,
  ">=": (lhs, rhs) => lhs >= rhs,
  "<=": (lhs, rhs) => lhs <= rhs,
  "=": (lhs, rhs) => lhs === rhs,
})
const INDICATOR_CODE_MAP = Object.freeze({
  "RSI超买(>70)": 1,
  "RSI超卖(<30)": 2,
  "RSI偏多(50-70)": 3,
  "均线金叉(5/20)": 4,
  "均线金叉(10/60)": 5,
  MA多头排列: 6,
  MA空头排列: 7,
  MACD金叉: 8,
  MACD死叉: 9,
  KDJ金叉: 10,
  KDJ死叉: 11,
  放量上涨: 12,
  缩量下跌: 13,
  成交量突破20日均量: 14,
  布林带上轨突破: 15,
  布林带下轨支撑: 16,
  布林带收窄: 17,
  ATR波动率扩大: 18,
  OBV能量潮上升: 19,
  威廉指标超卖: 20,
})
const parsedBacktestRowCache = new Map()
const parsedBacktestStatCache = new Map()
const BACKTEST_QUERY_INVALIDATE_DEBOUNCE_MS = 1200
let lastBacktestQueryInvalidateAt = 0
const NEWS_INGEST_STORE_URL = new URL("../.finscope_data/news_ingest.json", import.meta.url)
const OPINION_STORE_URL = new URL("../.finscope_data/opinion.json", import.meta.url)
const SYMBOL_QUOTE_SUFFIXES = ["USDT", "USDC", "BUSD", "USD", "BTC", "ETH", "BNB", "EUR", "JPY", "CNH", "CNY"]

const STANCE_SCORE_MAP = Object.freeze({
  看多: 1,
  利多: 1,
  贪婪: 0.9,
  看空: -1,
  利空: -1,
  恐慌: -0.9,
  中性: 0,
})

const POSITIVE_NEWS_REGEX = /(上涨|走强|拉升|反弹|突破|新高|利好|增持|降息|宽松|回暖|surge|rally|soar|beats|bullish|rate cut|upgrade)/i
const NEGATIVE_NEWS_REGEX = /(下跌|走弱|暴跌|跳水|利空|减持|收紧|加息|衰退|风险|plunge|tumble|selloff|bearish|rate hike|downgrade|lawsuit|war|attack|sanction)/i

const FACTOR_ALIAS_MAP = Object.freeze({
  美联储降息: ["美联储降息", "降息", "fedcut", "ratecut", "宽松"],
  美联储加息: ["美联储加息", "加息", "fedhike", "ratehike", "紧缩"],
  CPI下降: ["cpi下降", "通胀回落", "inflationcooling", "cpi lower"],
  CPI上升: ["cpi上升", "通胀升温", "inflationrise", "cpi higher"],
  非农超预期: ["非农超预期", "就业超预期", "payroll beat"],
  非农不及预期: ["非农不及预期", "就业不及预期", "payroll miss"],
  ETF资金大量流入: ["etf资金流入", "etf净流入", "etf inflow"],
  ETF资金大量流出: ["etf资金流出", "etf净流出", "etf outflow"],
  北向资金流入: ["北向资金流入", "northbound inflow"],
  北向资金流出: ["北向资金流出", "northbound outflow"],
  巨鲸买入: ["巨鲸买入", "whale buy"],
  巨鲸卖出: ["巨鲸卖出", "whale sell"],
  交易所余额减少: ["交易所余额减少", "exchange reserve down"],
  交易所余额增加: ["交易所余额增加", "exchange reserve up"],
  活跃地址数增加: ["活跃地址增加", "active address up"],
  全球宽松政策: ["全球宽松", "宽松政策", "easing"],
  全球紧缩政策: ["全球紧缩", "紧缩政策", "tightening"],
  加密监管利好: ["监管利好", "批准", "approve", "etf approved"],
  加密监管利空: ["监管利空", "禁令", "ban", "lawsuit"],
  供应短缺: ["供应短缺", "supply shortage"],
  供应过剩: ["供应过剩", "supply glut", "oversupply"],
  需求激增: ["需求激增", "demand surge"],
  需求萎缩: ["需求萎缩", "demand weak"],
  库存下降: ["库存下降", "inventory draw"],
  库存上升: ["库存上升", "inventory build"],
  产量削减: ["产量削减", "production cut"],
  产量增加: ["产量增加", "production increase"],
})

function normalizeLooseText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\s`~!@#$%^&*()\-_=+\[\]{}\\|;:'",.<>/?，。！？、：；“”‘’【】（）]/g, "")
}

function splitTokens(value) {
  const parts = String(value || "").split(/[\s,，、/|]+/g)
  const out = []
  for (let i = 0; i < parts.length; i++) {
    const token = parts[i].trim()
    if (!token) continue
    out.push(token)
  }
  return out
}

function parseTimestampMs(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value > 1e12) return value
    if (value > 1e9) return value * 1000
    return null
  }
  const n = Number(value)
  if (Number.isFinite(n)) {
    if (n > 1e12) return n
    if (n > 1e9) return n * 1000
  }
  const p = Date.parse(String(value || ""))
  return Number.isFinite(p) ? p : null
}

async function safeReadJson(url, fallback) {
  try {
    const txt = await readFile(url, "utf-8")
    if (!txt) return fallback
    const parsed = JSON.parse(txt)
    if (parsed && typeof parsed === "object") return parsed
    return fallback
  } catch {
    return fallback
  }
}

function trustTierWeight(value) {
  const v = String(value || "").trim().toUpperCase()
  if (v === "T1") return 1.2
  if (v === "T2") return 1.0
  if (v === "T3") return 0.8
  return 1
}

function inferStanceScore(rawStance, text) {
  const stance = String(rawStance || "").trim()
  if (Object.prototype.hasOwnProperty.call(STANCE_SCORE_MAP, stance)) return STANCE_SCORE_MAP[stance]
  const src = String(text || "")
  if (POSITIVE_NEWS_REGEX.test(src)) return 0.7
  if (NEGATIVE_NEWS_REGEX.test(src)) return -0.7
  return 0
}

function buildSymbolAliases(symbol, strategy) {
  const out = new Set()
  const raw = String(symbol || "").trim().toUpperCase()
  if (raw) out.add(raw)
  const compact = raw.replace(/[^A-Z0-9]/g, "")
  if (compact) {
    out.add(compact)
    for (const suffix of SYMBOL_QUOTE_SUFFIXES) {
      if (compact.endsWith(suffix) && compact.length > suffix.length + 1) {
        out.add(compact.slice(0, compact.length - suffix.length))
      }
    }
  }
  const targets = Array.isArray(strategy?.targetAssets) ? strategy.targetAssets : []
  for (const item of targets) {
    const text = String(item || "").trim()
    if (!text) continue
    out.add(text.toUpperCase())
    out.add(text)
  }
  return Array.from(out)
}

function eventMatchesAliases(event, aliases) {
  if (!Array.isArray(aliases) || aliases.length === 0) return true
  const eventAssets = Array.isArray(event?.assets) ? event.assets : []
  const normText = String(event?.normText || "")
  for (const alias of aliases) {
    const raw = String(alias || "").trim()
    if (!raw) continue
    const upper = raw.toUpperCase()
    if (eventAssets.includes(upper)) return true
    const norm = normalizeLooseText(raw)
    if (norm && norm.length >= 2 && normText.includes(norm)) return true
  }
  return false
}

function toNarrativeEvent(raw, kind) {
  if (!raw || typeof raw !== "object") return null
  if (kind === "news") {
    const title = String(raw.title || raw.content || "").trim()
    if (!title) return null
    const ts = parseTimestampMs(raw.ts ?? raw.timestamp ?? raw.time)
    if (!ts) return null
    const weightBase = Number(raw.weight)
    const confidence = Number(raw.confidence)
    const weightRaw = Number.isFinite(weightBase) ? Math.max(1, Math.min(100, weightBase)) / 40 : Number.isFinite(confidence) ? Math.max(1, Math.min(100, confidence)) / 50 : 1
    const trustW = trustTierWeight(raw.trustTier)
    const score = inferStanceScore(raw.stance || raw.direction || raw.sentiment, `${title} ${String(raw.tag || "")} ${String(raw.factorType || "")}`)
    const assetSet = new Set()
    if (Array.isArray(raw.affectedAssets)) {
      for (const item of raw.affectedAssets) {
        const v = String(item || "").trim().toUpperCase()
        if (v) assetSet.add(v)
      }
    }
    if (Array.isArray(raw.categories)) {
      for (const item of raw.categories) {
        const v = String(item || "").trim().toUpperCase()
        if (v) assetSet.add(v)
      }
    }
    const text = `${title} ${String(raw.tag || "")} ${String(raw.factorType || "")}`.trim()
    return {
      ts,
      text,
      normText: normalizeLooseText(text),
      stanceScore: score,
      weight: Number((weightRaw * trustW).toFixed(4)),
      sourceKind: "news",
      assets: Array.from(assetSet),
    }
  }
  const content = String(raw.content || raw.title || "").trim()
  if (!content) return null
  const ts = parseTimestampMs(raw.timestamp ?? raw.ts ?? raw.time)
  if (!ts) return null
  const heat = Number(raw.heat)
  const confidence = Number(raw.confidence)
  const weightRaw = Number.isFinite(heat) ? Math.max(1, Math.min(100, heat)) / 22 : Number.isFinite(confidence) ? Math.max(1, Math.min(100, confidence)) / 50 : 1
  const score = inferStanceScore(raw.stance || raw.sentiment || raw.direction, `${content} ${String(raw.category || "")}`)
  const assets = []
  const asset = String(raw.asset || "").trim().toUpperCase()
  if (asset) assets.push(asset)
  const text = `${content} ${String(raw.category || "")}`.trim()
  return {
    ts,
    text,
    normText: normalizeLooseText(text),
    stanceScore: score,
    weight: Number(weightRaw.toFixed(4)),
    sourceKind: "opinion",
    assets,
  }
}

function findBarIndexAtOrBefore(times, ts) {
  let lo = 0
  let hi = times.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= ts) {
      ans = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return ans
}

function buildFactorTokens(value) {
  const raw = String(value || "").trim()
  if (!raw) return []
  const preset = FACTOR_ALIAS_MAP[raw]
  const normalized = new Set()
  if (Array.isArray(preset)) {
    for (let i = 0; i < preset.length; i++) {
      const norm = normalizeLooseText(preset[i])
      if (!norm) continue
      normalized.add(norm)
    }
  }
  const rawNorm = normalizeLooseText(raw)
  if (rawNorm) normalized.add(rawNorm)
  const tokens = splitTokens(raw)
  for (let i = 0; i < tokens.length; i++) {
    const norm = normalizeLooseText(tokens[i])
    if (!norm) continue
    normalized.add(norm)
  }
  return Array.from(normalized)
}

function matchEventByTokens(event, tokens) {
  const normText = String(event?.normText || "")
  if (!normText || !Array.isArray(tokens) || tokens.length === 0) return false
  for (const token of tokens) {
    if (!token) continue
    if (normText.includes(token)) return true
  }
  return false
}

function evalSentimentRule(ruleText, currentValue, prevValue, currentPrice, prevPrice) {
  if (!Number.isFinite(currentValue)) return null
  const rule = String(ruleText || "").trim()
  if (!rule) return null
  if (rule.includes("极度恐慌")) return currentValue < 20
  if (rule.includes("恐慌(20-40)")) return currentValue >= 20 && currentValue < 40
  if (rule.includes("中性(40-60)")) return currentValue >= 40 && currentValue < 60
  if (rule.includes("贪婪(60-80)")) return currentValue >= 60 && currentValue < 80
  if (rule.includes("极度贪婪")) return currentValue >= 80
  if (rule.includes("恐慌筑底反转")) return Number.isFinite(prevValue) ? prevValue < 30 && currentValue >= 30 : false
  if (rule.includes("中性转多")) return Number.isFinite(prevValue) ? prevValue < 60 && currentValue >= 60 : false
  if (rule.includes("贪婪走强")) return Number.isFinite(prevValue) ? currentValue >= 60 && currentValue > prevValue : currentValue >= 60
  if (rule.includes("极度贪婪见顶")) {
    const softTop = Number.isFinite(prevValue) ? prevValue >= 85 && currentValue < prevValue : currentValue >= 88
    const priceConfirm = Number.isFinite(currentPrice) && Number.isFinite(prevPrice) ? currentPrice <= prevPrice : true
    return softTop && priceConfirm
  }
  return null
}

async function loadNarrativeEventsForBacktest({ symbol, strategy, fromTs, toTs }) {
  const aliases = buildSymbolAliases(symbol, strategy)
  const fingerprint = createHash("sha1")
    .update(JSON.stringify({
      aliases: aliases.slice(0, 32),
      fromTs: Number(fromTs) || 0,
      toTs: Number(toTs) || 0,
    }))
    .digest("hex")
    .slice(0, 16)
  const cacheKey = `strategy_narrative_events:${fingerprint}`
  return cachedAsync(
    cacheKey,
    { ttlMs: 60_000, ttlOnEmptyMs: 8_000, cacheEmpty: true, maxEntries: 256 },
    async () => {
      const [newsStore, opinionStore] = await Promise.all([
        safeReadJson(NEWS_INGEST_STORE_URL, { items: [] }),
        safeReadJson(OPINION_STORE_URL, { items: [] }),
      ])
      const newsItems = Array.isArray(newsStore?.items) ? newsStore.items : []
      const opinionItems = Array.isArray(opinionStore?.items) ? opinionStore.items : []
      const minTs = Math.max(0, Number(fromTs) - 72 * 3600 * 1000)
      const maxTs = Number(toTs) + 24 * 3600 * 1000

      const events = []
      let newsUsed = 0
      let opinionUsed = 0
      for (const item of newsItems) {
        const event = toNarrativeEvent(item, "news")
        if (!event) continue
        if (event.ts < minTs || event.ts > maxTs) continue
        if (!eventMatchesAliases(event, aliases)) continue
        events.push(event)
        newsUsed += 1
      }
      for (const item of opinionItems) {
        const event = toNarrativeEvent(item, "opinion")
        if (!event) continue
        if (event.ts < minTs || event.ts > maxTs) continue
        if (!eventMatchesAliases(event, aliases)) continue
        events.push(event)
        opinionUsed += 1
      }
      events.sort((a, b) => a.ts - b.ts)
      if (events.length > 16000) events.splice(0, events.length - 16000)
      return {
        events,
        coverage: {
          aliases,
          newsUsed,
          opinionUsed,
          total: events.length,
        },
      }
    },
  )
}

function pruneMapEntries(cache, maxEntries = 4096) {
  if (!(cache instanceof Map)) return
  while (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value
    if (oldestKey === undefined) break
    cache.delete(oldestKey)
  }
}

function invalidateBacktestQueryCaches(id, options = {}) {
  const force = options.force === true
  const now = Date.now()
  if (force || now - lastBacktestQueryInvalidateAt >= BACKTEST_QUERY_INVALIDATE_DEBOUNCE_MS) {
    invalidateCachePrefix("strategy_backtests_list:")
    invalidateCachePrefix("strategy_backtests_stats:")
    lastBacktestQueryInvalidateAt = now
  }
  if (id) invalidateCacheKey(`strategy_backtest_detail:${String(id).trim()}`)
  if (id) {
    const prefix = `${String(id).trim()}:`
    for (const key of parsedBacktestRowCache.keys()) {
      if (String(key).startsWith(prefix)) parsedBacktestRowCache.delete(key)
    }
    for (const key of parsedBacktestStatCache.keys()) {
      if (String(key).startsWith(prefix)) parsedBacktestStatCache.delete(key)
    }
  }
}

function getCachedStmt(cache, key, sql) {
  const hit = cache.get(key)
  if (hit) return hit
  const stmt = db.prepare(sql)
  if (cache.size >= 64) cache.clear()
  cache.set(key, stmt)
  return stmt
}

function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(String(v ?? ""), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function clampNum(v, min, max, fallback) {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function sanitizeStrategyPayload(strategy) {
  if (!strategy || typeof strategy !== "object") return {}
  const safe = { ...strategy }
  if (Array.isArray(strategy.conditionGroups)) safe.conditionGroups = strategy.conditionGroups.slice(0, 20)
  return safe
}

function normalizeFinite(value, scale = 8) {
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  return Number(n.toFixed(scale))
}

function normalizeConditionForAbCache(cond) {
  const type = String(cond?.type || "").trim()
  const value = String(cond?.value || "").trim()
  const operator = String(cond?.operator || ">").trim() || ">"
  const threshold = normalizeFinite(cond?.threshold)
  return {
    type,
    value,
    operator,
    threshold,
  }
}

function normalizeGroupForAbCache(group) {
  const logic = String(group?.logic || "").toUpperCase() === "OR" ? "OR" : "AND"
  const conditions = []
  const source = Array.isArray(group?.conditions) ? group.conditions : []
  for (let i = 0; i < source.length && i < 64; i++) {
    conditions.push(normalizeConditionForAbCache(source[i]))
  }
  return { logic, conditions }
}

function buildAbStrategyFingerprint(strategy) {
  const safe = sanitizeStrategyPayload(strategy)
  const conditionGroups = []
  const sourceGroups = Array.isArray(safe?.conditionGroups) ? safe.conditionGroups : []
  for (let i = 0; i < sourceGroups.length && i < 20; i++) {
    conditionGroups.push(normalizeGroupForAbCache(sourceGroups[i]))
  }
  const targetAssets = []
  const sourceAssets = Array.isArray(safe?.targetAssets) ? safe.targetAssets : []
  for (let i = 0; i < sourceAssets.length && targetAssets.length < 32; i++) {
    const asset = String(sourceAssets[i] || "").trim()
    if (!asset) continue
    targetAssets.push(asset)
  }
  return {
    exchange: String(safe?.exchange || "").trim(),
    groupLogic: String(safe?.groupLogic || "").toUpperCase() === "OR" ? "OR" : "AND",
    conditionGroups,
    takeProfit: normalizeFinite(safe?.takeProfit),
    stopLoss: normalizeFinite(safe?.stopLoss),
    trailingStop: Boolean(safe?.trailingStop),
    trailingStopPct: normalizeFinite(safe?.trailingStopPct),
    slippage: normalizeFinite(safe?.slippage),
    feeRate: normalizeFinite(safe?.feeRate),
    positionMethod: String(safe?.positionMethod || "").trim(),
    positionValue: normalizeFinite(safe?.positionValue),
    maxPositions: normalizeFinite(safe?.maxPositions),
    targetAssets,
  }
}

function sanitizeShortText(value, maxLen = 120) {
  return String(value || "").trim().slice(0, maxLen)
}

function sanitizeLongText(value, maxLen = 1000) {
  return String(value || "").trim().slice(0, maxLen)
}

function sanitizeTags(value) {
  const uniq = new Set()
  const out = []
  let seenNonEmpty = 0
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length && seenNonEmpty < 12; i++) {
      const text = String(value[i] || "")
      if (!text) continue
      seenNonEmpty += 1
      const tag = text.slice(0, 24)
      if (uniq.has(tag)) continue
      uniq.add(tag)
      out.push(tag)
    }
  } else {
    const source = String(value || "").split(",")
    for (let i = 0; i < source.length && seenNonEmpty < 12; i++) {
      const text = String(source[i] || "").trim()
      if (!text) continue
      seenNonEmpty += 1
      const tag = text.slice(0, 24)
      if (uniq.has(tag)) continue
      uniq.add(tag)
      out.push(tag)
    }
  }
  return out
}

function parseStoredJson(value) {
  if (value === null || value === undefined || value === "") return null
  if (typeof value === "object") return value
  try {
    if (typeof value === "string") return JSON.parse(value)
    return JSON.parse(String(value))
  } catch {
    return null
  }
}

function toFiniteNumber(value) {
  const n = typeof value === "number" ? value : Number.parseFloat(String(value || "").replace(/%/g, ""))
  return Number.isFinite(n) ? n : null
}

function normalizeBacktestTimeframe(value, fallback = "1d") {
  const raw = String(value || "").trim()
  if (!raw) return fallback
  if (raw === "1M") return "1m"
  const v = raw.toLowerCase()
  if (v === "1h" || v === "hour" || v === "1hour") return "1h"
  if (v === "4h" || v === "4hour") return "4h"
  if (v === "1d" || v === "day" || v === "daily") return "1d"
  if (v === "1w" || v === "week" || v === "weekly") return "1w"
  if (v === "1m" || v === "1mo" || v === "1mon" || v === "1month" || v === "month" || v === "monthly") return "1m"
  return fallback
}

function expandBacktestTimeframeAliases(value) {
  const normalized = normalizeBacktestTimeframe(value, "")
  if (!normalized) return []
  if (normalized === "1m") return ["1m", "1M"]
  return [normalized]
}

function appendTimeframeFilter(where, params, value) {
  const aliases = expandBacktestTimeframeAliases(value)
  if (aliases.length === 0) return
  if (aliases.length === 1) {
    where.push("sb.timeframe = ?")
    params.push(aliases[0])
    return
  }
  let placeholders = "?"
  for (let i = 1; i < aliases.length; i++) placeholders += ",?"
  where.push(`sb.timeframe IN (${placeholders})`)
  for (const tf of aliases) params.push(tf)
}

function mapBacktestRow(row) {
  const strategy = parseStoredJson(row.strategy_json)
  let summary = parseStoredJson(row.summary_json)
  let meta = parseStoredJson(row.meta_json)
  let aiAnalysis = typeof row?.ai_analysis === "string" ? row.ai_analysis : ""
  const hasAiAnalysis = row?.ai_analysis !== null && row?.ai_analysis !== undefined

  // Only parse heavy report_json when derived columns are missing on historical rows.
  if (!summary || !meta || !hasAiAnalysis) {
    const reportFallback = parseStoredJson(row.report_json_fallback ?? row.report_json)
    if (!summary) summary = reportFallback?.summary || null
    if (!meta) meta = reportFallback?.meta || null
    if (!hasAiAnalysis) aiAnalysis = String(reportFallback?.aiAnalysis || "")
  }

  return {
    id: String(row.id),
    symbol: String(row.symbol || ""),
    timeframe: normalizeBacktestTimeframe(row.timeframe, String(row.timeframe || "")),
    created_at: Number(row.created_at) || 0,
    updated_at: Number(row.updated_at) || Number(row.created_at) || 0,
    label: sanitizeShortText(row.label || "", 120) || null,
    notes: sanitizeLongText(row.notes || "", 1000) || "",
    tags: sanitizeTags(parseStoredJson(row.tags_json) || []),
    strategy,
    summary: summary || null,
    meta: meta || null,
    aiAnalysis,
  }
}

function mapBacktestRowCached(row) {
  const id = String(row?.id || "")
  const updatedAt = Number(row?.updated_at) || Number(row?.created_at) || 0
  const cacheKey = `${id}:${updatedAt}`
  const hit = parsedBacktestRowCache.get(cacheKey)
  if (hit) return hit
  const mapped = mapBacktestRow(row)
  parsedBacktestRowCache.set(cacheKey, mapped)
  pruneMapEntries(parsedBacktestRowCache, 4096)
  return mapped
}

function extractBacktestStatSnapshot(row) {
  const id = String(row?.id || "")
  const updatedAt = Number(row?.updated_at) || Number(row?.created_at) || 0
  const cacheKey = `${id}:${updatedAt}`
  const hit = parsedBacktestStatCache.get(cacheKey)
  if (hit) return hit

  let summary = parseStoredJson(row?.summary_json)
  if (!summary) {
    const reportFallback = parseStoredJson(row?.report_json_fallback ?? row?.report_json)
    summary = reportFallback?.summary || null
  }
  const snapshot = {
    totalReturn: toFiniteNumber(summary?.totalReturn),
    winRate: toFiniteNumber(summary?.winRate),
    maxDrawdown: toFiniteNumber(summary?.maxDrawdown),
    tradeCount: toFiniteNumber(summary?.tradeCount),
    tags: sanitizeTags(parseStoredJson(row?.tags_json) || []),
  }
  parsedBacktestStatCache.set(cacheKey, snapshot)
  pruneMapEntries(parsedBacktestStatCache, 8192)
  return snapshot
}

function listBacktests(options = {}) {
  const limit = clampInt(options.limit, 1, 200, 20)
  const symbol = String(options.symbol || "").trim()
  const timeframe = normalizeBacktestTimeframe(options.timeframe, "")
  const tag = String(options.tag || "").trim()
  const dateFrom = clampInt(options.dateFrom, 0, 9999999999999, 0)
  const dateTo = clampInt(options.dateTo, 0, 9999999999999, 0)
  const where = []
  const params = []
  const fromClause = tag
    ? "strategy_backtests sb INNER JOIN strategy_backtest_tags sbt ON sbt.backtest_id = sb.id AND sbt.tag = ?"
    : "strategy_backtests sb"
  if (tag) params.push(tag)
  if (symbol) {
    where.push("sb.symbol = ?")
    params.push(symbol)
  }
  appendTimeframeFilter(where, params, timeframe)
  if (dateFrom > 0) {
    where.push("sb.created_at >= ?")
    params.push(dateFrom)
  }
  if (dateTo > 0) {
    where.push("sb.created_at <= ?")
    params.push(dateTo)
  }
  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : ""
  const stmtKey = `${tag ? "tag_join" : "plain"}:${where.length ? where.join("|") : "all"}`
  const stmt = getCachedStmt(
    listBacktestsStmtCache,
    stmtKey,
    `
      SELECT
        sb.id,
        sb.symbol,
        sb.timeframe,
        sb.strategy_json,
        sb.summary_json,
        sb.meta_json,
        sb.ai_analysis,
        CASE
          WHEN sb.summary_json IS NULL OR sb.summary_json = ''
            OR sb.meta_json IS NULL OR sb.meta_json = ''
            OR sb.ai_analysis IS NULL
          THEN sb.report_json
          ELSE NULL
        END AS report_json_fallback,
        sb.created_at,
        sb.updated_at,
        sb.label,
        sb.notes,
        sb.tags_json
      FROM ${fromClause}
      ${whereClause}
      ORDER BY sb.created_at DESC
      LIMIT ?
    `,
  )
  const rows = stmt.all(...params, limit)

  const items = new Array(rows.length)
  for (let i = 0; i < rows.length; i++) items[i] = mapBacktestRowCached(rows[i])
  return items
}

function summarizeBacktests(options = {}) {
  const symbol = String(options.symbol || "").trim()
  const timeframe = normalizeBacktestTimeframe(options.timeframe, "")
  const tag = String(options.tag || "").trim()
  const dateFrom = clampInt(options.dateFrom, 0, 9999999999999, 0)
  const dateTo = clampInt(options.dateTo, 0, 9999999999999, 0)
  const where = []
  const params = []
  const fromClause = tag
    ? "strategy_backtests sb INNER JOIN strategy_backtest_tags sbt ON sbt.backtest_id = sb.id AND sbt.tag = ?"
    : "strategy_backtests sb"
  if (tag) params.push(tag)
  if (symbol) {
    where.push("sb.symbol = ?")
    params.push(symbol)
  }
  appendTimeframeFilter(where, params, timeframe)
  if (dateFrom > 0) {
    where.push("sb.created_at >= ?")
    params.push(dateFrom)
  }
  if (dateTo > 0) {
    where.push("sb.created_at <= ?")
    params.push(dateTo)
  }
  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : ""
  const stmtKey = `${tag ? "tag_join" : "plain"}:${where.length ? where.join("|") : "all"}`
  const stmt = getCachedStmt(
    summarizeBacktestsStmtCache,
    stmtKey,
    `
      SELECT
        sb.id,
        sb.updated_at,
        sb.symbol,
        sb.timeframe,
        sb.summary_json,
        CASE
          WHEN sb.summary_json IS NULL OR sb.summary_json = ''
          THEN sb.report_json
          ELSE NULL
        END AS report_json_fallback,
        sb.created_at,
        sb.tags_json
      FROM ${fromClause}
      ${whereClause}
    `,
  )
  const rows = stmt.all(...params)

  const total = rows.length
  let minCreatedAt = Number.POSITIVE_INFINITY
  let maxCreatedAt = 0
  let totalReturnSum = 0
  let totalReturnCount = 0
  let winRateSum = 0
  let winRateCount = 0
  let drawdownSum = 0
  let drawdownCount = 0
  let tradeCountSum = 0
  let tradeCountCount = 0
  const bySymbolMap = new Map()
  const byTimeframeMap = new Map()
  const byTagMap = new Map()

  for (const row of rows) {
    const createdAt = Number(row.created_at) || 0
    if (createdAt > 0) {
      if (createdAt < minCreatedAt) minCreatedAt = createdAt
      if (createdAt > maxCreatedAt) maxCreatedAt = createdAt
    }

    const symbolKey = String(row.symbol || "")
    const timeframeKey = normalizeBacktestTimeframe(row.timeframe, String(row.timeframe || ""))
    bySymbolMap.set(symbolKey, (bySymbolMap.get(symbolKey) || 0) + 1)
    byTimeframeMap.set(timeframeKey, (byTimeframeMap.get(timeframeKey) || 0) + 1)

    const statSnapshot = extractBacktestStatSnapshot(row)
    for (const currentTag of statSnapshot.tags) {
      byTagMap.set(currentTag, (byTagMap.get(currentTag) || 0) + 1)
    }

    const totalReturn = statSnapshot.totalReturn
    if (Number.isFinite(totalReturn)) {
      totalReturnSum += totalReturn
      totalReturnCount += 1
    }
    const winRate = statSnapshot.winRate
    if (Number.isFinite(winRate)) {
      winRateSum += winRate
      winRateCount += 1
    }
    const drawdown = statSnapshot.maxDrawdown
    if (Number.isFinite(drawdown)) {
      drawdownSum += drawdown
      drawdownCount += 1
    }
    const tradeCount = statSnapshot.tradeCount
    if (Number.isFinite(tradeCount)) {
      tradeCountSum += tradeCount
      tradeCountCount += 1
    }
  }

  const toRanked = (map) => {
    const out = []
    for (const [key, count] of map.entries()) out.push({ key, count })
    out.sort((a, b) => b.count - a.count)
    return out
  }

  const bySymbol = toRanked(bySymbolMap)
  const byTimeframe = toRanked(byTimeframeMap)
  const byTag = toRanked(byTagMap)
  const timeRange = total && Number.isFinite(minCreatedAt) && maxCreatedAt > 0
    ? {
        earliest: new Date(minCreatedAt).toISOString(),
        latest: new Date(maxCreatedAt).toISOString(),
      }
    : null

  return {
    total,
    filters: {
      symbol: symbol || null,
      timeframe: timeframe || null,
      tag: tag || null,
      dateFrom: dateFrom || null,
      dateTo: dateTo || null,
    },
    averages: {
      totalReturn: totalReturnCount ? Number((totalReturnSum / totalReturnCount).toFixed(2)) : null,
      winRate: winRateCount ? Number((winRateSum / winRateCount).toFixed(2)) : null,
      maxDrawdown: drawdownCount ? Number((drawdownSum / drawdownCount).toFixed(2)) : null,
      tradeCount: tradeCountCount ? Number((tradeCountSum / tradeCountCount).toFixed(2)) : null,
    },
    bySymbol,
    byTimeframe,
    byTag,
    timeRange,
  }
}

function toBinanceSymbol(sym) {
  const s = String(sym || "").trim().toUpperCase()
  if (!s) return null
  if (/^[A-Z0-9]{6,18}$/.test(s)) return s
  if (/^[A-Z]{2,8}$/.test(s)) return `${s}USDT`
  return null
}

function binanceInterval(tf) {
  const v = normalizeBacktestTimeframe(tf, "1d")
  if (v === "1h") return "1h"
  if (v === "4h") return "4h"
  if (v === "1w") return "1w"
  if (v === "1m") return "1M"
  return "1d"
}

function stooqSymbol(sym) {
  const s = String(sym || "").trim()
  if (!s) return null
  const map = {
    黄金: "xauusd",
    白银: "xagusd",
    美原油: "cl.f",
    布伦特原油: "brent.f",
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
    AAPL: "aapl.us",
    MSFT: "msft.us",
    NVDA: "nvda.us",
    TSLA: "tsla.us",
    AMZN: "amzn.us",
    GOOGL: "googl.us",
    META: "meta.us",
  }
  if (map[s]) return map[s]
  const raw = s.toLowerCase()
  if (/^[a-z0-9._^-]{2,20}$/.test(raw)) return raw
  return null
}

function stooqInterval(tf) {
  const v = normalizeBacktestTimeframe(tf, "1d")
  if (v === "1w") return "w"
  if (v === "1m") return "m"
  return "d"
}

function inferBacktestMarketTemplate(symbol, strategy, timeframe) {
  const s = String(symbol || "").trim().toUpperCase()
  const ex = String(strategy?.exchange || "").trim().toLowerCase()
  const tf = normalizeBacktestTimeframe(timeframe, "1d")
  const fxCcys = new Set(["USD", "EUR", "JPY", "GBP", "AUD", "CAD", "CHF", "CNY", "CNH", "NZD"])

  const isAshare = /^\d{6}(\.(SS|SZ|CN))?$/.test(s)
  const isUsStock = /^[A-Z]{1,6}(\.US)?$/.test(s)
  const isForexPair = /^[A-Z]{6}$/.test(s) && fxCcys.has(s.slice(0, 3)) && fxCcys.has(s.slice(3, 6))
  const isCryptoPair = /(USDT|USDC|BUSD|BTC|ETH|BNB)$/.test(s) || Boolean(toBinanceSymbol(s))
  const isCryptoExchange = ["binance", "okx", "bybit", "deribit"].includes(ex)
  const isCommodityOrIndex = /(\^|\.F$|XAU|XAG|BRENT|WTI|CL|SPX|NDQ|DJI|HSI|NKX|DXY)/.test(s)

  const byTfWarmup = tf === "1h" ? 90 : tf === "4h" ? 75 : tf === "1w" ? 40 : tf === "1m" ? 24 : 60

  if (isCryptoPair || isCryptoExchange) {
    return {
      id: "crypto",
      label: "加密资产",
      slippage: 0.0007,
      feeRate: 0.001,
      takeProfit: 10,
      stopLoss: 5,
      trailingStop: true,
      trailingStopPct: 3,
      warmupBars: byTfWarmup,
    }
  }

  if (isForexPair || ex === "forex") {
    return {
      id: "forex",
      label: "外汇",
      slippage: 0.00025,
      feeRate: 0.00015,
      takeProfit: 2.5,
      stopLoss: 1.2,
      trailingStop: true,
      trailingStopPct: 1,
      warmupBars: Math.max(50, byTfWarmup),
    }
  }

  if (isAshare || ex === "cn") {
    return {
      id: "ashare",
      label: "A股/港股",
      slippage: 0.0012,
      feeRate: 0.0005,
      takeProfit: 8,
      stopLoss: 4,
      trailingStop: true,
      trailingStopPct: 2.2,
      warmupBars: Math.max(70, byTfWarmup),
    }
  }

  if (isUsStock || ex === "us") {
    return {
      id: "equity_us",
      label: "美股",
      slippage: 0.0009,
      feeRate: 0.0004,
      takeProfit: 8,
      stopLoss: 4,
      trailingStop: true,
      trailingStopPct: 2.5,
      warmupBars: Math.max(70, byTfWarmup),
    }
  }

  if (isCommodityOrIndex || ex === "commodity" || ex === "futures") {
    return {
      id: "commodity_index",
      label: "商品/指数",
      slippage: 0.0008,
      feeRate: 0.00035,
      takeProfit: 6,
      stopLoss: 3,
      trailingStop: true,
      trailingStopPct: 2,
      warmupBars: Math.max(65, byTfWarmup),
    }
  }

  return {
    id: "generic",
    label: "通用",
    slippage: 0.0005,
    feeRate: 0.001,
    takeProfit: 10,
    stopLoss: 5,
    trailingStop: false,
    trailingStopPct: 3,
    warmupBars: byTfWarmup,
  }
}

function metricToNumber(value, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value
  const s = String(value || "").trim()
  if (!s) return fallback
  if (s.toLowerCase() === "infinity") return Number.POSITIVE_INFINITY
  const n = Number.parseFloat(s.replace(/%/g, ""))
  return Number.isFinite(n) ? n : fallback
}

async function postJsonWithTimeout(url, payload, ms = 120000) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload || {}),
      signal: ctrl.signal,
    })
    const text = await r.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { raw: text }
    }
    return { ok: r.ok, status: r.status, data }
  } catch {
    return { ok: false, status: 599, data: { error: "post_timeout_or_network_error" } }
  } finally {
    clearTimeout(t)
  }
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
    if (!r.ok || !r.body) return null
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

function saveKlines(symbol, timeframe, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return
  upsertKlinesTx(rows, symbol, timeframe)
}

async function ensureHistoricalKlines(symbol, timeframe, limit = 260) {
  const normalizedTf = normalizeBacktestTimeframe(timeframe, "1d")
  const targetLimit = Math.min(1000, Math.max(120, limit))
  const cached = selectRecentKlinesAscStmt.all(symbol, normalizedTf, targetLimit)
  if (cached.length >= 120) return cached

  const binanceSymbol = toBinanceSymbol(symbol)
  if (binanceSymbol) {
    const interval = binanceInterval(normalizedTf)
    const u = new URL("https://api.binance.com/api/v3/klines")
    u.searchParams.set("symbol", binanceSymbol)
    u.searchParams.set("interval", interval)
    u.searchParams.set("limit", String(targetLimit))
    const rows = await fetchJsonWithTimeout(u.toString(), 12000, { accept: "application/json" })
    if (Array.isArray(rows)) {
      const data = []
      for (const row of rows) {
        if (!Array.isArray(row) || row.length < 6) continue
        const open = Number(row[1])
        const high = Number(row[2])
        const low = Number(row[3])
        const close = Number(row[4])
        const volume = Number(row[5])
        if (!Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) continue
        data.push({
          timestamp: new Date(Number(row[0])).toISOString(),
          open,
          high,
          low,
          close,
          volume,
        })
      }
      if (data.length) {
        saveKlines(symbol, normalizedTf, data)
        return selectRecentKlinesAscStmt.all(symbol, normalizedTf, targetLimit)
      }
    }
  }

  const isAShare = /^\d{6}(\.ss|\.sz|\.cn)?$/i.test(symbol)
  if (isAShare) {
    const rawSym = symbol.replace(/\.(ss|sz|cn)$/i, "")
    let scale = 240
    if (normalizedTf === "1h") scale = 60
    else if (normalizedTf === "4h") scale = 240
    const sinaData = await fetchSinaKline(rawSym, scale, targetLimit)
    if (Array.isArray(sinaData) && sinaData.length) {
      saveKlines(symbol, normalizedTf, sinaData)
      return selectRecentKlinesAscStmt.all(symbol, normalizedTf, targetLimit)
    }
  }

  const stooq = stooqSymbol(symbol)
  if (stooq) {
    const i = stooqInterval(normalizedTf)
    const u = new URL("https://stooq.com/q/d/l/")
    u.searchParams.set("s", stooq)
    u.searchParams.set("i", i)
    const csv = await fetchCsvTailWithTimeout(u.toString(), 12000, { accept: "text/csv" }, Math.min(1005, Math.max(140, targetLimit + 5)))
    if (csv) {
      const data = parseStooqCsv(csv, targetLimit)
      if (data.length) {
        const mappedTf = i === "d" ? "1d" : i === "w" ? "1w" : "1m"
        saveKlines(symbol, mappedTf, data)
        return selectRecentKlinesAscStmt.all(symbol, mappedTf, targetLimit)
      }
    }
  }

  return cached
}

function macroStageFromScores(growth, inflation) {
  const g = Number(growth) || 0
  const i = Number(inflation) || 0
  if (g >= 0 && i >= 0) return { stage: "过热扩张", posture: "风险偏好上行，关注商品/价值/通胀对冲" }
  if (g >= 0 && i < 0) return { stage: "复苏/金发姑娘", posture: "风险偏好上行，关注权益/成长" }
  if (g < 0 && i >= 0) return { stage: "滞胀", posture: "风险偏好下降，关注黄金/商品/防御" }
  return { stage: "衰退/去通胀", posture: "风险偏好下降，关注现金/短久期/防御" }
}

router.post("/macro/evaluate", (req, res) => {
  const factors = Array.isArray(req.body?.factors) ? req.body.factors : []
  const cleaned = []
  let growth = 0
  let inflation = 0
  const upper = Math.min(64, factors.length)
  for (let i = 0; i < upper; i++) {
    const f = factors[i]
    const id = String(f?.id || "").slice(0, 80)
    const dim = String(f?.dim || "").trim()
    if (!id || (dim !== "growth" && dim !== "inflation")) continue
    const value = clampNum(f?.value, -5, 5, 0)
    const weight = clampNum(f?.weight, -5, 5, 1)
    cleaned.push({
      id,
      name: String(f?.name || "").slice(0, 120),
      dim,
      value,
      weight,
    })
    const weighted = value * weight
    if (dim === "growth") growth += weighted
    else inflation += weighted
  }

  if (cleaned.length === 0) {
    res.status(400).json({ error: "factors_required" })
    return
  }

  const out = macroStageFromScores(growth, inflation)
  res.json({
    ok: true,
    growth: Number(growth.toFixed(4)),
    inflation: Number(inflation.toFixed(4)),
    stage: out.stage,
    posture: out.posture,
    factors: cleaned,
  })
})

router.post("/backtest", async (req, res) => {
  const { symbol, timeframe, strategy } = req.body
  if (!symbol || !timeframe || !strategy) {
    res.status(400).json({ error: "symbol, timeframe, and strategy are required" })
    return
  }

  try {
    const normalizedTf = normalizeBacktestTimeframe(timeframe, "1d")
    const klineCacheKey = `strategy_backtest_klines:${String(symbol).trim().toLowerCase()}:${normalizedTf}:320`
    const klines = await cachedAsync(
      klineCacheKey,
      { ttlMs: 120_000, ttlOnEmptyMs: 5_000, cacheEmpty: false, maxEntries: 512 },
      () => ensureHistoricalKlines(symbol, normalizedTf, 320),
    )

    if (klines.length < 20) {
      res.status(400).json({ error: "Not enough historical data for backtesting" })
      return
    }

    const initialBalance = clampNum(strategy?.initialBalance, 100, 10_000_000, 10000)
    let balance = initialBalance
    let positionQty = 0
    let entryPrice = 0
    let entryTime = null
    let peakAfterEntry = 0
    const trades = []

    const marketTemplate = inferBacktestMarketTemplate(symbol, strategy, normalizedTf)
    const adaptiveRiskEnabled = Boolean(req.body?.adaptive_risk || req.body?.adaptiveRisk)
    const adaptiveRiskProfile = String(req.body?.adaptive_profile || req.body?.adaptiveProfile || "balanced").trim().toLowerCase()
    const adaptiveProfile = VALID_ADAPTIVE_PROFILES.has(adaptiveRiskProfile) ? adaptiveRiskProfile : "balanced"

    let slippage = clampNum(strategy?.slippage, 0, 0.02, marketTemplate.slippage)
    let feeRate = clampNum(strategy?.feeRate, 0, 0.02, marketTemplate.feeRate)
    let takeProfit = clampNum(strategy?.takeProfit, 0, 500, marketTemplate.takeProfit)
    let stopLoss = clampNum(strategy?.stopLoss, 0, 500, marketTemplate.stopLoss)
    let trailingStop = typeof strategy?.trailingStop === "boolean" ? Boolean(strategy.trailingStop) : Boolean(marketTemplate.trailingStop)
    let trailingStopPct = clampNum(strategy?.trailingStopPct, 0, 50, marketTemplate.trailingStopPct)

    const toTs = (x) => {
      const n = Number(x)
      if (Number.isFinite(n)) return n
      const p = Date.parse(String(x || ""))
      return Number.isFinite(p) ? p : null
    }

    const bars = new Array(klines.length)
    const barTimes = new Array(klines.length)
    const opens = new Array(klines.length)
    const closes = new Array(klines.length)
    const highs = new Array(klines.length)
    const lows = new Array(klines.length)
    const volumes = new Array(klines.length)
    for (let i = 0; i < klines.length; i++) {
      const k = klines[i]
      const open = Number(k.open)
      const high = Number(k.high)
      const low = Number(k.low)
      const close = Number(k.close)
      const volume = Number(k.volume)
      const bar = {
        time: toTs(k.timestamp),
        close,
      }
      const barTime = Number.isFinite(bar.time) ? bar.time : 0
      bars[i] = bar
      barTimes[i] = barTime
      opens[i] = open
      closes[i] = close
      highs[i] = high
      lows[i] = low
      volumes[i] = volume
    }

    const firstBarTs = barTimes.length ? barTimes[0] : 0
    const lastBarTs = barTimes.length ? barTimes[barTimes.length - 1] : 0
    const narrativeBundle = await loadNarrativeEventsForBacktest({
      symbol,
      strategy,
      fromTs: firstBarTs,
      toTs: lastBarTs,
    })
    const narrativeEvents = Array.isArray(narrativeBundle?.events) ? narrativeBundle.events : []
    const narrativeCoverage = narrativeBundle?.coverage || { aliases: [], newsUsed: 0, opinionUsed: 0, total: 0 }
    const narrativeByBar = new Array(bars.length)
    for (let i = 0; i < bars.length; i++) narrativeByBar[i] = []
    for (const event of narrativeEvents) {
      const idx = findBarIndexAtOrBefore(barTimes, Number(event?.ts) || 0)
      if (idx >= 0 && idx < narrativeByBar.length) narrativeByBar[idx].push(event)
    }

    const defaultNarrativeLookback =
      normalizedTf === "1h"
        ? 24
        : normalizedTf === "4h"
          ? 18
          : normalizedTf === "1w"
            ? 8
            : normalizedTf === "1m"
              ? 6
              : 12
    const narrativePosByBar = new Array(bars.length).fill(0)
    const narrativeNegByBar = new Array(bars.length).fill(0)
    const narrativeCountByBar = new Array(bars.length).fill(0)
    for (let i = 0; i < bars.length; i++) {
      const items = narrativeByBar[i]
      let pos = 0
      let neg = 0
      for (const item of items) {
        const w = Math.max(0.05, Number(item?.weight) || 0)
        const s = Number(item?.stanceScore) || 0
        if (s > 0) pos += s * w
        else if (s < 0) neg += -s * w
      }
      narrativePosByBar[i] = pos
      narrativeNegByBar[i] = neg
      narrativeCountByBar[i] = items.length
    }

    const warningSet = new Set()
    const normalizedGroups = Array.isArray(strategy?.conditionGroups) ? strategy.conditionGroups : []
    const groupMetas = new Array(normalizedGroups.length)
    const groupStats = new Map()
    const conditionStats = new Map()
    for (let gIdx = 0; gIdx < normalizedGroups.length; gIdx++) {
      const group = normalizedGroups[gIdx]
      const groupId = String(group?.id || `group_${gIdx + 1}`)
      const logic = group?.logic === "OR" ? "OR" : "AND"
      const rawConditions = Array.isArray(group?.conditions) ? group.conditions : []
      const conditions = new Array(rawConditions.length)
      for (let cIdx = 0; cIdx < rawConditions.length; cIdx++) {
        const cond = rawConditions[cIdx]
        const condId = String(cond?.id || `${groupId}_c${cIdx + 1}`)
        const key = `${groupId}::${condId}::${cIdx}`
        const type = String(cond?.type || "").trim()
        const label = String(cond?.value || cond?.type || condId).trim()
        const condMeta = {
          idx: cIdx,
          id: condId,
          groupId,
          key,
          raw: cond,
          type,
          label,
          indicatorName: String(cond?.value || "").trim(),
          operator: String(cond?.operator || ">"),
          threshold: Number(cond?.threshold),
        }
        conditions[cIdx] = condMeta
        conditionStats.set(key, {
          id: condId,
          key,
          groupId,
          type: type || "unknown",
          label: label || condId,
          evaluated: 0,
          passed: 0,
          failed: 0,
          insufficient: 0,
          synthetic: 0,
        })
      }
      groupMetas[gIdx] = {
        idx: gIdx,
        id: groupId,
        logic,
        conditions,
      }
      groupStats.set(groupId, { id: groupId, logic, evaluated: 0, passed: 0, failed: 0 })
    }

    const prefSum = (arr) => {
      const out = new Array(arr.length + 1)
      out[0] = 0
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i]
        out[i + 1] = out[i] + (Number.isFinite(v) ? v : 0)
      }
      return out
    }
    const prefSumSq = (arr) => {
      const out = new Array(arr.length + 1)
      out[0] = 0
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i]
        const n = Number.isFinite(v) ? v : 0
        out[i + 1] = out[i] + n * n
      }
      return out
    }

    const closeSum = prefSum(closes)
    const volSum = prefSum(volumes)
    const closeSumSq = prefSumSq(closes)

    const smaAt = (sumArr, i, period) => {
      const end = i + 1
      const start = end - period
      if (start < 0) return null
      return (sumArr[end] - sumArr[start]) / period
    }

    const stdAt = (i, period) => {
      const end = i + 1
      const start = end - period
      if (start < 0) return null
      const sum = closeSum[end] - closeSum[start]
      const sumSq = closeSumSq[end] - closeSumSq[start]
      const mean = sum / period
      const v = Math.max(0, sumSq / period - mean * mean)
      return Math.sqrt(v)
    }

    const buildSmaSeries = (sumArr, length, period) => {
      const out = new Array(length).fill(null)
      for (let i = period - 1; i < length; i++) out[i] = (sumArr[i + 1] - sumArr[i + 1 - period]) / period
      return out
    }

    const buildStdSeries = (period) => {
      const out = new Array(closes.length).fill(null)
      for (let i = period - 1; i < closes.length; i++) out[i] = stdAt(i, period)
      return out
    }

    const buildRollingMeanFinite = (arr, period) => {
      const out = new Array(arr.length).fill(null)
      let sum = 0
      let cnt = 0
      for (let i = 0; i < arr.length; i++) {
        const cur = arr[i]
        if (Number.isFinite(cur)) {
          sum += cur
          cnt += 1
        }
        const leaveIdx = i - period
        if (leaveIdx >= 0) {
          const leave = arr[leaveIdx]
          if (Number.isFinite(leave)) {
            sum -= leave
            cnt -= 1
          }
        }
        if (cnt > 0) out[i] = sum / cnt
      }
      return out
    }

    const emaSeries = (arr, period) => {
      const out = new Array(arr.length).fill(null)
      const k = 2 / (period + 1)
      const arrSum = prefSum(arr)
      let prev = null
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i]
        if (!Number.isFinite(v)) continue
        if (prev === null) {
          const seed = smaAt(arrSum, i, period)
          if (seed === null) continue
          prev = seed
          out[i] = prev
          continue
        }
        prev = v * k + prev * (1 - k)
        out[i] = prev
      }
      return out
    }

    const rsiSeries = (arr, period = 14) => {
      const out = new Array(arr.length).fill(null)
      if (arr.length < period + 1) return out
      let gains = 0
      let losses = 0
      for (let i = 1; i <= period; i++) {
        const diff = arr[i] - arr[i - 1]
        if (diff >= 0) gains += diff
        else losses -= diff
      }
      let avgGain = gains / period
      let avgLoss = losses / period
      const rs0 = avgLoss === 0 ? 999999 : avgGain / avgLoss
      out[period] = 100 - 100 / (1 + rs0)
      for (let i = period + 1; i < arr.length; i++) {
        const diff = arr[i] - arr[i - 1]
        if (diff >= 0) {
          avgGain = (avgGain * (period - 1) + diff) / period
          avgLoss = (avgLoss * (period - 1)) / period
        } else {
          avgGain = (avgGain * (period - 1)) / period
          avgLoss = (avgLoss * (period - 1) - diff) / period
        }
        if (avgLoss === 0) out[i] = 100
        else {
          const rs = avgGain / avgLoss
          out[i] = 100 - 100 / (1 + rs)
        }
      }
      return out
    }

    const atrSeries = (period = 14) => {
      const out = new Array(bars.length).fill(null)
      let prevClose = null
      const tr = new Array(bars.length).fill(null)
      for (let i = 0; i < bars.length; i++) {
        const h = highs[i]
        const l = lows[i]
        const c = closes[i]
        if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue
        if (prevClose === null) tr[i] = h - l
        else tr[i] = Math.max(h - l, Math.abs(h - prevClose), Math.abs(l - prevClose))
        prevClose = c
      }
      let prevAtr = null
      for (let i = 0; i < bars.length; i++) {
        if (tr[i] === null) continue
        if (prevAtr === null) {
          if (i < period) continue
          let sum = 0
          for (let j = i - period + 1; j <= i; j++) {
            const trVal = tr[j]
            if (Number.isFinite(trVal)) sum += trVal
          }
          prevAtr = sum / period
          out[i] = prevAtr
          continue
        }
        prevAtr = (prevAtr * (period - 1) + tr[i]) / period
        out[i] = prevAtr
      }
      return out
    }

    const obvSeries = () => {
      const out = new Array(bars.length).fill(null)
      let obv = 0
      out[0] = 0
      for (let i = 1; i < bars.length; i++) {
        const c = closes[i]
        const p = closes[i - 1]
        const v = volumes[i]
        if (!Number.isFinite(c) || !Number.isFinite(p) || !Number.isFinite(v)) continue
        if (c > p) obv += v
        else if (c < p) obv -= v
        out[i] = obv
      }
      return out
    }

    const rollingExtrema = (arr, period, mode) => {
      const out = new Array(arr.length).fill(null)
      const dq = []
      let head = 0
      const isMax = mode === "max"
      for (let i = 0; i < arr.length; i++) {
        const value = arr[i]
        if (Number.isFinite(value)) {
          while (dq.length > head) {
            const lastIdx = dq[dq.length - 1]
            const lastVal = arr[lastIdx]
            if (!Number.isFinite(lastVal)) {
              dq.pop()
              continue
            }
            if (isMax ? lastVal <= value : lastVal >= value) dq.pop()
            else break
          }
          dq.push(i)
        }
        while (dq.length > head && dq[head] <= i - period) head += 1
        if (head > 2048 && head * 2 > dq.length) {
          dq.splice(0, head)
          head = 0
        }
        if (i >= period - 1 && dq.length > head) out[i] = arr[dq[head]]
      }
      return out
    }

    const williamsRSeries = (period = 14) => {
      const out = new Array(bars.length).fill(null)
      const highsN = rollingExtrema(highs, period, "max")
      const lowsN = rollingExtrema(lows, period, "min")
      for (let i = period - 1; i < bars.length; i++) {
        const hh = highsN[i]
        const ll = lowsN[i]
        const c = closes[i]
        if (!Number.isFinite(hh) || !Number.isFinite(ll) || !Number.isFinite(c) || hh === ll) continue
        out[i] = ((hh - c) / (hh - ll)) * -100
      }
      return out
    }

    const kdjSeries = (period = 9) => {
      const k = new Array(bars.length).fill(null)
      const d = new Array(bars.length).fill(null)
      const j = new Array(bars.length).fill(null)
      const highsN = rollingExtrema(highs, period, "max")
      const lowsN = rollingExtrema(lows, period, "min")
      let prevK = 50
      let prevD = 50
      for (let i = 0; i < bars.length; i++) {
        if (i < period - 1) continue
        const hh = highsN[i]
        const ll = lowsN[i]
        const c = closes[i]
        if (!Number.isFinite(hh) || !Number.isFinite(ll) || !Number.isFinite(c) || hh === ll) continue
        const rsv = ((c - ll) / (hh - ll)) * 100
        const curK = (2 / 3) * prevK + (1 / 3) * rsv
        const curD = (2 / 3) * prevD + (1 / 3) * curK
        const curJ = 3 * curK - 2 * curD
        prevK = curK
        prevD = curD
        k[i] = curK
        d[i] = curD
        j[i] = curJ
      }
      return { k, d, j }
    }

    const ema12 = emaSeries(closes, 12)
    const ema26 = emaSeries(closes, 26)
    const macd = new Array(closes.length).fill(null)
    for (let i = 0; i < closes.length; i++) {
      const e12 = ema12[i]
      const e26 = ema26[i]
      if (e12 !== null && e26 !== null) macd[i] = e12 - e26
    }
    const signal = (() => {
      const out = new Array(macd.length).fill(null)
      const k = 2 / (9 + 1)
      let prev = null
      for (let i = 0; i < macd.length; i++) {
        const v = macd[i]
        if (!Number.isFinite(v)) continue
        if (prev === null) {
          let sum = 0
          let cnt = 0
          for (let j = Math.max(0, i - 20); j <= i; j++) {
            const mv = macd[j]
            if (Number.isFinite(mv)) { sum += mv; cnt++ }
          }
          if (!cnt) continue
          prev = sum / cnt
          out[i] = prev
          continue
        }
        prev = v * k + prev * (1 - k)
        out[i] = prev
      }
      return out
    })()

    const rsi14 = rsiSeries(closes, 14)
    const atr14 = atrSeries(14)
    const obv = obvSeries()
    const kdj = kdjSeries(9)
    const sma5 = buildSmaSeries(closeSum, closes.length, 5)
    const sma10 = buildSmaSeries(closeSum, closes.length, 10)
    const sma20 = buildSmaSeries(closeSum, closes.length, 20)
    const sma60 = buildSmaSeries(closeSum, closes.length, 60)
    const vma20 = buildSmaSeries(volSum, volumes.length, 20)
    const bollStd20 = buildStdSeries(20)
    const atr14Avg20 = buildRollingMeanFinite(atr14, 20)
    const williams14 = williamsRSeries(14)
    const adaptiveRisk = {
      enabled: adaptiveRiskEnabled,
      profile: adaptiveProfile,
      applied: false,
      regime: "normal",
      score: 0,
      volatilityRecent: 0,
      volatilityLong: 0,
      atrPct: 0,
      before: { takeProfit, stopLoss, trailingStopPct, slippage, feeRate },
      after: { takeProfit, stopLoss, trailingStopPct, slippage, feeRate },
    }
    if (adaptiveRiskEnabled && closes.length >= 30) {
      let totalRetCount = 0
      let totalRetSum = 0
      let totalRetSumSq = 0
      const recentCap = 30
      const longCap = 120
      const recentRet = new Array(recentCap)
      const longRet = new Array(longCap)
      let recentRetCount = 0
      let recentRetWrite = 0
      let longRetCount = 0
      let longRetWrite = 0
      let recentRetSum = 0
      let recentRetSumSq = 0
      let longRetSum = 0
      let longRetSumSq = 0
      for (let i = 1; i < closes.length; i++) {
        const p = closes[i - 1]
        const c = closes[i]
        if (!(p > 0 && Number.isFinite(c))) continue
        const r = (c - p) / p

        totalRetCount += 1
        totalRetSum += r
        totalRetSumSq += r * r

        if (recentRetCount < recentCap) {
          recentRetCount += 1
        } else {
          const old = recentRet[recentRetWrite]
          recentRetSum -= old
          recentRetSumSq -= old * old
        }
        recentRet[recentRetWrite] = r
        recentRetWrite = (recentRetWrite + 1) % recentCap
        recentRetSum += r
        recentRetSumSq += r * r

        if (longRetCount < longCap) {
          longRetCount += 1
        } else {
          const old = longRet[longRetWrite]
          longRetSum -= old
          longRetSumSq -= old * old
        }
        longRet[longRetWrite] = r
        longRetWrite = (longRetWrite + 1) % longCap
        longRetSum += r
        longRetSumSq += r * r
      }
      const stdFromMoments = (count, sum, sumSq) => {
        if (count <= 1) return 0
        const mean = sum / count
        const variance = Math.max(0, sumSq / count - mean * mean)
        return Math.sqrt(variance)
      }
      const volRecent = stdFromMoments(recentRetCount, recentRetSum, recentRetSumSq)
      const volLong = longRetCount >= 10
        ? stdFromMoments(longRetCount, longRetSum, longRetSumSq)
        : stdFromMoments(totalRetCount, totalRetSum, totalRetSumSq)
      const lastClose = closes[closes.length - 1]
      let atrRecentCount = 0
      let atrRecentSum = 0
      for (let i = atr14.length - 1; i >= 0 && atrRecentCount < 20; i--) {
        const v = atr14[i]
        if (!Number.isFinite(v)) continue
        atrRecentCount += 1
        atrRecentSum += v
      }
      const atrMean = atrRecentCount ? atrRecentSum / atrRecentCount : 0
      const atrPct = lastClose > 0 ? (atrMean / lastClose) * 100 : 0
      const volRatio = volLong > 0 ? volRecent / volLong : 1
      const atrNorm = atrPct / 2.2
      const rawScore = (volRatio - 1) * 1.3 + (atrNorm - 1) * 0.7
      const score = Math.max(-1.25, Math.min(1.25, rawScore))
      const profileCfg = adaptiveProfile === "aggressive"
        ? { riskScale: 1.35, trailScale: 1.3 }
        : adaptiveProfile === "conservative"
          ? { riskScale: 0.78, trailScale: 0.82 }
          : { riskScale: 1, trailScale: 1 }

      let tpMult = 1
      let slMult = 1
      let trailMult = 1
      if (score > 0.15) {
        const f = Math.min(1.2, score)
        tpMult = 1 + 0.38 * f
        slMult = 1 + 0.32 * f
        trailMult = 1 + 0.4 * f
        adaptiveRisk.regime = score > 0.65 ? "high_volatility" : "rising_volatility"
      } else if (score < -0.15) {
        const f = Math.min(1.2, Math.abs(score))
        tpMult = Math.max(0.72, 1 - 0.24 * f)
        slMult = Math.max(0.65, 1 - 0.3 * f)
        trailMult = Math.max(0.7, 1 - 0.26 * f)
        adaptiveRisk.regime = score < -0.65 ? "low_volatility" : "falling_volatility"
      }

      tpMult = Math.max(0.5, Math.min(2.2, tpMult * profileCfg.riskScale))
      slMult = Math.max(0.45, Math.min(2.2, slMult * profileCfg.riskScale))
      trailMult = Math.max(0.5, Math.min(2.2, trailMult * profileCfg.trailScale))

      takeProfit = clampNum(takeProfit * tpMult, 0, 500, takeProfit)
      stopLoss = clampNum(stopLoss * slMult, 0, 500, stopLoss)
      trailingStopPct = clampNum(trailingStopPct * trailMult, 0, 50, trailingStopPct)

      const liqAdj = Math.max(0.85, Math.min(1.25, volRecent > 0 ? (volRecent / Math.max(1e-8, volLong || volRecent)) : 1))
      slippage = clampNum(slippage * liqAdj, 0, 0.02, slippage)
      feeRate = clampNum(feeRate, 0, 0.02, feeRate)
      trailingStop = trailingStop || score > 0.1

      adaptiveRisk.applied = true
      adaptiveRisk.score = Number(score.toFixed(4))
      adaptiveRisk.volatilityRecent = Number(volRecent.toFixed(6))
      adaptiveRisk.volatilityLong = Number(volLong.toFixed(6))
      adaptiveRisk.atrPct = Number(atrPct.toFixed(4))
      adaptiveRisk.after = {
        takeProfit,
        stopLoss,
        trailingStopPct,
        slippage,
        feeRate,
      }
    }

    const evalIndicatorByCodeAt = (code, i) => {
      switch (code) {
        case 1:
          return rsi14[i] !== null ? rsi14[i] > 70 : null
        case 2:
          return rsi14[i] !== null ? rsi14[i] < 30 : null
        case 3:
          return rsi14[i] !== null ? (rsi14[i] >= 50 && rsi14[i] <= 70) : null
        case 4: {
          const a0 = sma5[i - 1]
          const b0 = sma20[i - 1]
          const a1 = sma5[i]
          const b1 = sma20[i]
          if (a0 === null || b0 === null || a1 === null || b1 === null) return null
          return a0 <= b0 && a1 > b1
        }
        case 5: {
          const a0 = sma10[i - 1]
          const b0 = sma60[i - 1]
          const a1 = sma10[i]
          const b1 = sma60[i]
          if (a0 === null || b0 === null || a1 === null || b1 === null) return null
          return a0 <= b0 && a1 > b1
        }
        case 6: {
          const m5 = sma5[i]
          const m20 = sma20[i]
          const m60 = sma60[i]
          if (m5 === null || m20 === null || m60 === null) return null
          return m5 > m20 && m20 > m60
        }
        case 7: {
          const m5 = sma5[i]
          const m20 = sma20[i]
          const m60 = sma60[i]
          if (m5 === null || m20 === null || m60 === null) return null
          return m5 < m20 && m20 < m60
        }
        case 8: {
          const m0 = macd[i - 1]
          const s0 = signal[i - 1]
          const m1 = macd[i]
          const s1 = signal[i]
          if (!Number.isFinite(m0) || !Number.isFinite(s0) || !Number.isFinite(m1) || !Number.isFinite(s1)) return null
          return m0 <= s0 && m1 > s1
        }
        case 9: {
          const m0 = macd[i - 1]
          const s0 = signal[i - 1]
          const m1 = macd[i]
          const s1 = signal[i]
          if (!Number.isFinite(m0) || !Number.isFinite(s0) || !Number.isFinite(m1) || !Number.isFinite(s1)) return null
          return m0 >= s0 && m1 < s1
        }
        case 10: {
          const k0 = kdj.k[i - 1]
          const d0 = kdj.d[i - 1]
          const k1 = kdj.k[i]
          const d1 = kdj.d[i]
          if (!Number.isFinite(k0) || !Number.isFinite(d0) || !Number.isFinite(k1) || !Number.isFinite(d1)) return null
          return k0 <= d0 && k1 > d1
        }
        case 11: {
          const k0 = kdj.k[i - 1]
          const d0 = kdj.d[i - 1]
          const k1 = kdj.k[i]
          const d1 = kdj.d[i]
          if (!Number.isFinite(k0) || !Number.isFinite(d0) || !Number.isFinite(k1) || !Number.isFinite(d1)) return null
          return k0 >= d0 && k1 < d1
        }
        case 12: {
          const vma = vma20[i]
          if (vma === null) return null
          return volumes[i] > vma && closes[i] > opens[i]
        }
        case 13: {
          const vma = vma20[i]
          if (vma === null) return null
          return volumes[i] < vma && closes[i] < opens[i]
        }
        case 14: {
          const vma = vma20[i]
          if (vma === null) return null
          return volumes[i] > vma * 1.5
        }
        case 15: {
          const mid = sma20[i]
          const sd = bollStd20[i]
          if (mid === null || sd === null) return null
          const upper = mid + 2 * sd
          return closes[i] > upper
        }
        case 16: {
          const mid = sma20[i]
          const sd = bollStd20[i]
          if (mid === null || sd === null) return null
          const lower = mid - 2 * sd
          return lows[i] < lower && closes[i] > lower
        }
        case 17: {
          const mid = sma20[i]
          const sd = bollStd20[i]
          if (mid === null || sd === null || mid === 0) return null
          const width = (4 * sd) / mid
          return width < 0.04
        }
        case 18: {
          const a = atr14[i]
          const mean20 = atr14Avg20[i]
          if (!Number.isFinite(a)) return null
          if (!Number.isFinite(mean20)) return null
          return a > mean20
        }
        case 19: {
          const o0 = obv[i - 1]
          const o1 = obv[i]
          if (!Number.isFinite(o0) || !Number.isFinite(o1)) return null
          return o1 > o0
        }
        case 20: {
          const w = williams14[i]
          return w !== null ? w < -80 : null
        }
        default:
          return null
      }
    }
    const indicatorSignalSeriesCache = new Map()
    const buildIndicatorSignalSeries = (code) => {
      const out = new Array(bars.length).fill(null)
      for (let i = 0; i < bars.length; i++) out[i] = evalIndicatorByCodeAt(code, i)
      return out
    }
    const evalIndicatorByCode = (code, i) => {
      if (!Number.isInteger(code) || code <= 0) return null
      let series = indicatorSignalSeriesCache.get(code)
      if (!series) {
        series = buildIndicatorSignalSeries(code)
        indicatorSignalSeriesCache.set(code, series)
      }
      return i >= 0 && i < series.length ? series[i] : null
    }

    const narrativePosPrefix = prefSum(narrativePosByBar)
    const narrativeNegPrefix = prefSum(narrativeNegByBar)
    const sentimentSeriesCache = new Map()
    const buildSentimentSeries = (lookbackBars) => {
      const cached = sentimentSeriesCache.get(lookbackBars)
      if (cached) return cached
      const out = new Array(bars.length).fill(null)
      for (let i = 0; i < bars.length; i++) {
        const start = Math.max(0, i - lookbackBars + 1)
        const pos = narrativePosPrefix[i + 1] - narrativePosPrefix[start]
        const neg = narrativeNegPrefix[i + 1] - narrativeNegPrefix[start]
        const total = pos + neg
        if (total > 1e-8) out[i] = Math.max(0, Math.min(100, 50 + ((pos - neg) / total) * 50))
      }
      sentimentSeriesCache.set(lookbackBars, out)
      return out
    }

    for (const groupMeta of groupMetas) {
      groupMeta.statRef = groupStats.get(groupMeta.id) || null
      for (const condMeta of groupMeta.conditions) {
        condMeta.statRef = conditionStats.get(condMeta.key) || null
        if (condMeta.type === "indicator") {
          const indicatorName = String(condMeta.raw?.value || "").trim()
          condMeta.indicatorCode = INDICATOR_CODE_MAP[indicatorName] || 0
          condMeta.kind = 1
        } else if (condMeta.type === "price") {
          const threshold = Number(condMeta.raw?.threshold)
          condMeta.priceThreshold = Number.isFinite(threshold) ? threshold : null
          const operator = String(condMeta.raw?.operator || ">")
          condMeta.priceOperator = operator === ">" || operator === "<" || operator === ">=" || operator === "<=" || operator === "="
            ? operator
            : ">"
          condMeta.priceComparator = PRICE_COMPARATOR_MAP[condMeta.priceOperator] || PRICE_COMPARATOR_MAP[">"]
          condMeta.kind = 2
        } else if (condMeta.type === "sentiment") {
          condMeta.kind = 3
          condMeta.sentimentRule = String(condMeta.raw?.value || condMeta.label || "").trim()
          condMeta.narrativeLookback = clampInt(
            condMeta.raw?.lookbackBars ?? condMeta.raw?.lookback ?? condMeta.raw?.window,
            1,
            240,
            defaultNarrativeLookback,
          )
          condMeta.sentimentSeries = buildSentimentSeries(condMeta.narrativeLookback)
        } else if (condMeta.type === "causal" || condMeta.type === "factor") {
          condMeta.kind = condMeta.type === "causal" ? 4 : 6
          condMeta.narrativeLookback = clampInt(
            condMeta.raw?.lookbackBars ?? condMeta.raw?.lookback ?? condMeta.raw?.window,
            1,
            240,
            defaultNarrativeLookback,
          )
          const operator = String(condMeta.raw?.operator || ">")
          condMeta.factorOperator = operator === ">" || operator === "<" || operator === ">=" || operator === "<=" || operator === "="
            ? operator
            : ">"
          condMeta.factorComparator = PRICE_COMPARATOR_MAP[condMeta.factorOperator] || PRICE_COMPARATOR_MAP[">"]
          const threshold = Number(condMeta.raw?.threshold)
          condMeta.factorThreshold = Number.isFinite(threshold) ? threshold : 0
          condMeta.factorThresholdProvided = Number.isFinite(threshold)
          condMeta.factorTokens = buildFactorTokens(condMeta.raw?.value || condMeta.label || "")
        } else {
          condMeta.kind = 5
        }
      }
    }

    if (narrativeCoverage.total > 0) {
      for (const groupMeta of groupMetas) {
        for (const condMeta of groupMeta.conditions) {
          if (condMeta.kind !== 4 && condMeta.kind !== 6) continue
          const tokens = Array.isArray(condMeta.factorTokens) ? condMeta.factorTokens : []
          if (tokens.length === 0) continue
          const point = new Array(bars.length).fill(0)
          for (let i = 0; i < narrativeByBar.length; i++) {
            const items = narrativeByBar[i]
            let score = 0
            for (const item of items) {
              if (!matchEventByTokens(item, tokens)) continue
              score += Math.max(0.05, Number(item?.weight) || 0)
            }
            point[i] = score
          }
          const pointPrefix = prefSum(point)
          const lookbackBars = condMeta.narrativeLookback || defaultNarrativeLookback
          const series = new Array(bars.length).fill(0)
          for (let i = 0; i < bars.length; i++) {
            const start = Math.max(0, i - lookbackBars + 1)
            series[i] = pointPrefix[i + 1] - pointPrefix[start]
          }
          condMeta.factorScoreSeries = series
        }
      }
    }

    const groupLogic = strategy?.groupLogic === "OR" ? "OR" : "AND"
    const useGroupOr = groupLogic === "OR"

    const evalStrategyAt = (i, options = {}) => {
      const collectEntrySummary = Boolean(options.collectEntrySummary)
      const returnBoolean = Boolean(options.returnBoolean)
      const recordStats = options.recordStats !== false
      if (groupMetas.length === 0) {
        if (returnBoolean && !collectEntrySummary) return false
        return { ok: false, entrySummary: collectEntrySummary ? { evaluableCount: 0, hitCount: 0, triggerConditions: [] } : null }
      }
      const entrySummary = collectEntrySummary
        ? { evaluableCount: 0, hitCount: 0, triggerConditions: [] }
        : null
      const canShortCircuit = returnBoolean && !collectEntrySummary && !recordStats
      let overallPass = useGroupOr ? false : true
      const closeAtI = closes[i]
      const hasCloseAtI = Number.isFinite(closeAtI)

      for (const groupMeta of groupMetas) {
        const groupIsOr = groupMeta.logic === "OR"
        let groupPass = groupIsOr ? false : true
        for (const condMeta of groupMeta.conditions) {
          const stat = condMeta.statRef
          const hasStat = recordStats && stat
          if (hasStat) stat.evaluated += 1
          let condPass = true
          let outcomeResult = true

          if (condMeta.kind === 1) {
            const ok = evalIndicatorByCode(condMeta.indicatorCode, i)
            if (ok === null) {
              if (recordStats) {
                warningSet.add("indicator_insufficient")
                if (stat) stat.insufficient += 1
              }
              condPass = false
              outcomeResult = null
            } else {
              const pass = Boolean(ok)
              condPass = pass
              outcomeResult = pass
              if (hasStat) {
                if (pass) stat.passed += 1
                else stat.failed += 1
              }
            }
          } else if (condMeta.kind === 2) {
            const thr = condMeta.priceThreshold
            if (!Number.isFinite(thr)) {
              if (recordStats) {
                warningSet.add("price_threshold_invalid")
                if (stat) stat.insufficient += 1
              }
              condPass = false
              outcomeResult = null
            } else {
              const cmp = condMeta.priceComparator || PRICE_COMPARATOR_MAP[">"]
              const pass = hasCloseAtI && cmp(closeAtI, thr)
              condPass = pass
              outcomeResult = pass
              if (hasStat) {
                if (pass) stat.passed += 1
                else stat.failed += 1
              }
            }
          } else if (condMeta.kind === 3) {
            const series = Array.isArray(condMeta.sentimentSeries) ? condMeta.sentimentSeries : null
            const current = series ? series[i] : null
            const prev = series && i > 0 ? series[i - 1] : null
            if (!Number.isFinite(current)) {
              if (recordStats) {
                warningSet.add("sentiment_data_unavailable")
                if (stat) stat.insufficient += 1
              }
              condPass = false
              outcomeResult = null
            } else {
              const prevClose = i > 0 ? closes[i - 1] : null
              const passMaybe = evalSentimentRule(condMeta.sentimentRule, current, prev, closes[i], prevClose)
              if (passMaybe === null) {
                if (recordStats) {
                  warningSet.add("sentiment_rule_unknown")
                  if (stat) stat.insufficient += 1
                }
                condPass = false
                outcomeResult = null
              } else {
                const pass = Boolean(passMaybe)
                condPass = pass
                outcomeResult = pass
                if (hasStat) {
                  if (pass) stat.passed += 1
                  else stat.failed += 1
                }
              }
            }
          } else if (condMeta.kind === 4) {
            const series = Array.isArray(condMeta.factorScoreSeries) ? condMeta.factorScoreSeries : null
            if (!series) {
              if (recordStats) {
                warningSet.add("causal_data_unavailable")
                if (stat) stat.insufficient += 1
              }
              condPass = false
              outcomeResult = null
            } else {
              const score = Number(series[i]) || 0
              const cmp = condMeta.factorComparator || PRICE_COMPARATOR_MAP[">"]
              const threshold = Number.isFinite(condMeta.factorThreshold) ? condMeta.factorThreshold : 0
              const pass = cmp(score, threshold)
              condPass = pass
              outcomeResult = pass
              if (hasStat) {
                if (pass) stat.passed += 1
                else stat.failed += 1
              }
            }
          } else if (condMeta.kind === 6) {
            const series = Array.isArray(condMeta.factorScoreSeries) ? condMeta.factorScoreSeries : null
            if (!series) {
              if (recordStats) {
                warningSet.add("factor_data_unavailable")
                if (stat) stat.insufficient += 1
              }
              condPass = false
              outcomeResult = null
            } else {
              const score = Number(series[i]) || 0
              const cmp = condMeta.factorComparator || PRICE_COMPARATOR_MAP[">"]
              const threshold = Number.isFinite(condMeta.factorThreshold) ? condMeta.factorThreshold : 0
              const pass = cmp(score, threshold)
              condPass = pass
              outcomeResult = pass
              if (hasStat) {
                if (pass) stat.passed += 1
                else stat.failed += 1
              }
            }
          } else {
            if (recordStats) warningSet.add("unknown_condition_type")
            if (hasStat) {
              stat.passed += 1
              stat.synthetic += 1
            }
          }
          if (entrySummary && outcomeResult !== null) {
            entrySummary.evaluableCount += 1
            if (outcomeResult === true) {
              entrySummary.hitCount += 1
              if (entrySummary.triggerConditions.length < 8) entrySummary.triggerConditions.push(condMeta.label)
            }
          }

          if (groupIsOr) {
            if (condPass) groupPass = true
          } else if (!condPass) {
            groupPass = false
          }
          if (canShortCircuit) {
            if (groupIsOr) {
              if (groupPass) break
            } else if (!groupPass) {
              break
            }
          }
        }
        const gStat = groupMeta.statRef
        const hasGroupStat = recordStats && gStat
        if (hasGroupStat) {
          gStat.evaluated += 1
          if (groupPass) gStat.passed += 1
          else gStat.failed += 1
        }
        if (useGroupOr) {
          if (groupPass) overallPass = true
        } else if (!groupPass) {
          overallPass = false
        }
        if (canShortCircuit) {
          if (useGroupOr) {
            if (overallPass) break
          } else if (!overallPass) {
            break
          }
        }
      }
      if (returnBoolean && !collectEntrySummary) return overallPass
      return {
        ok: overallPass,
        entrySummary,
      }
    }

    const investAmount = () => {
      const method = String(strategy?.positionMethod || "percent")
      const v = clampNum(strategy?.positionValue, 0, 100_000_000, 10)
      if (method === "fixed") return Math.min(balance, Math.max(0, v))
      if (method === "percent") return Math.min(balance, Math.max(0, balance * (v / 100)))
      return Math.min(balance, Math.max(0, balance * 0.1))
    }

    const equityCurve = []
    const SIGNAL_EVAL_OPTIONS = { recordStats: true, returnBoolean: true }
    const ENTRY_SUMMARY_EVAL_OPTIONS = { collectEntrySummary: true, recordStats: false }
    const startIdx = Math.max(10, Math.min(marketTemplate.warmupBars, Math.max(10, bars.length - 5)))
    for (let i = 0; i < bars.length; i++) {
      if (i < startIdx) {
        equityCurve.push({ time: bars[i].time, value: balance })
        continue
      }

      const bar = bars[i]
      const signalOk = Boolean(evalStrategyAt(i, SIGNAL_EVAL_OPTIONS))
      const price = bar.close

      if (positionQty <= 0 && signalOk) {
        const amt = investAmount()
        if (amt > 0) {
          const buyPrice = price * (1 + slippage)
          const fee = amt * feeRate
          const qty = (amt - fee) / buyPrice
          if (qty > 0) {
            balance -= amt
            positionQty = qty
            entryPrice = buyPrice
            entryTime = bar.time
            peakAfterEntry = buyPrice
            const signalEvalDetail = evalStrategyAt(i, ENTRY_SUMMARY_EVAL_OPTIONS)
            const summary = signalEvalDetail?.entrySummary
            const evaluableCount = Number(summary?.evaluableCount) || 0
            const hitCount = Number(summary?.hitCount) || 0
            const triggerConditions = Array.isArray(summary?.triggerConditions) ? summary.triggerConditions : []
            const signalHitRate = evaluableCount ? (hitCount / evaluableCount) * 100 : 0
            trades.push({
              type: "buy",
              time: bar.time,
              price: buyPrice,
              fee,
              qty,
              signalHitRate: Number(signalHitRate.toFixed(2)),
              triggerConditions,
            })
          }
        }
      } else if (positionQty > 0) {
        if (price > peakAfterEntry) peakAfterEntry = price
        const pnlPct = ((price - entryPrice) / entryPrice) * 100
        let exitReason = null
        if (stopLoss > 0 && pnlPct <= -stopLoss) exitReason = `止损(${stopLoss}%)`
        else if (takeProfit > 0 && pnlPct >= takeProfit) exitReason = `止盈(${takeProfit}%)`
        else if (trailingStop && trailingStopPct > 0 && price <= peakAfterEntry * (1 - trailingStopPct / 100)) exitReason = `追踪止损(${trailingStopPct}%)`
        else if (!signalOk) exitReason = "信号失效"

        if (exitReason) {
          const sellPrice = price * (1 - slippage)
          const gross = positionQty * sellPrice
          const fee = gross * feeRate
          const net = gross - fee
          balance += net
          trades.push({ type: "sell", time: bar.time, price: sellPrice, fee, qty: positionQty, reason: exitReason, entryPrice, entryTime })
          positionQty = 0
          entryPrice = 0
          entryTime = null
          peakAfterEntry = 0
        }
      }

      const equity = balance + positionQty * price
      equityCurve.push({ time: bar.time, value: equity })
    }

    if (positionQty > 0 && bars.length) {
      const last = bars[bars.length - 1]
      const sellPrice = last.close * (1 - slippage)
      const gross = positionQty * sellPrice
      const fee = gross * feeRate
      const net = gross - fee
      balance += net
      trades.push({ type: "sell", time: last.time, price: sellPrice, fee, qty: positionQty, reason: "期末平仓", entryPrice, entryTime })
      positionQty = 0
      entryPrice = 0
      entryTime = null
      peakAfterEntry = 0
    }

    const finalBalance = balance
    const totalReturn = ((finalBalance - initialBalance) / initialBalance) * 100
    const timeToIndex = new Map()
    for (let idx = 0; idx < bars.length; idx++) {
      const t = bars[idx]?.time
      if (Number.isFinite(t)) timeToIndex.set(t, idx)
    }
    const triggerCounter = Object.create(null)
    let sellTradeCount = 0
    let winTradeCount = 0
    let realizedPnlCount = 0
    let realizedPnlSum = 0
    let grossProfit = 0
    let grossLossAbs = 0
    let holdingBarsSum = 0
    let winPctsCount = 0
    let winPctsSum = 0
    let lossPctsCount = 0
    let lossPctsAbsSum = 0
    let largestWinPct = 0
    let largestLossPct = 0
    let consecutiveWins = 0
    let consecutiveLosses = 0
    let currentWins = 0
    let currentLosses = 0
    let entryTradeCount = 0
    let entrySignalHitRateSum = 0

    for (const trade of trades) {
      if (trade.type === "buy") {
        entryTradeCount += 1
        const signalHitRate = Number(trade.signalHitRate)
        if (Number.isFinite(signalHitRate)) entrySignalHitRateSum += signalHitRate
        const items = Array.isArray(trade.triggerConditions) ? trade.triggerConditions : []
        for (const label of items) {
          const key = String(label || "").trim()
          if (!key) continue
          triggerCounter[key] = (triggerCounter[key] || 0) + 1
        }
        continue
      }
      if (trade.type !== "sell") continue

      sellTradeCount += 1
      const entry = Number(trade.entryPrice)
      const exit = Number(trade.price)
      const hasEntryExit = Number.isFinite(entry) && Number.isFinite(exit)
      if (hasEntryExit && exit > entry) winTradeCount += 1

      const qty = Number(trade.qty)
      if (hasEntryExit && Number.isFinite(qty)) {
        const fee = Number(trade.fee) || 0
        const pnl = (exit - entry) * qty - fee
        realizedPnlCount += 1
        realizedPnlSum += pnl
        if (pnl > 0) grossProfit += pnl
        else if (pnl < 0) grossLossAbs += -pnl

        if (pnl > 0) {
          currentWins += 1
          currentLosses = 0
        } else if (pnl < 0) {
          currentLosses += 1
          currentWins = 0
        } else {
          currentWins = 0
          currentLosses = 0
        }
        if (currentWins > consecutiveWins) consecutiveWins = currentWins
        if (currentLosses > consecutiveLosses) consecutiveLosses = currentLosses
      }

      if (hasEntryExit && entry !== 0) {
        const pnlPct = ((exit - entry) / entry) * 100
        if (Number.isFinite(pnlPct)) {
          if (pnlPct > 0) {
            winPctsCount += 1
            winPctsSum += pnlPct
            if (pnlPct > largestWinPct) largestWinPct = pnlPct
          } else if (pnlPct < 0) {
            const lossPctAbs = Math.abs(pnlPct)
            lossPctsCount += 1
            lossPctsAbsSum += lossPctAbs
            if (lossPctAbs > largestLossPct) largestLossPct = lossPctAbs
          }
        }
      }

      const entryTime = Number(trade.entryTime)
      const exitTime = Number(trade.time)
      if (Number.isFinite(entryTime) && Number.isFinite(exitTime)) {
        const entryIdx = timeToIndex.get(entryTime)
        const exitIdx = timeToIndex.get(exitTime)
        if (entryIdx !== undefined && exitIdx !== undefined) holdingBarsSum += Math.max(1, exitIdx - entryIdx)
      }
    }

    const winRate = sellTradeCount ? (winTradeCount / sellTradeCount) * 100 : 0
    const avgHoldingBars = sellTradeCount ? holdingBarsSum / sellTradeCount : 0
    const profitFactor = grossLossAbs > 0 ? grossProfit / grossLossAbs : (grossProfit > 0 ? 999 : 0)
    const avgWinPct = winPctsCount ? winPctsSum / winPctsCount : 0
    const avgLossPct = lossPctsCount ? lossPctsAbsSum / lossPctsCount : 0
    const expectancyPct = (winRate / 100) * avgWinPct - (1 - winRate / 100) * avgLossPct
    const avgEntrySignalHitRate = entryTradeCount ? entrySignalHitRateSum / entryTradeCount : 0

    let peak = -Infinity
    let maxDd = 0
    let prevValue = null
    let returnsCount = 0
    let avgReturn = 0
    let varianceM2 = 0
    let downsideSquaresSum = 0

    for (const point of equityCurve) {
      const v = Number(point?.value) || 0
      if (v > peak) peak = v
      if (peak > 0) maxDd = Math.max(maxDd, ((peak - v) / peak) * 100)

      if (prevValue > 0) {
        const ret = (v - prevValue) / prevValue
        returnsCount += 1
        const delta = ret - avgReturn
        avgReturn += delta / returnsCount
        varianceM2 += delta * (ret - avgReturn)
        const downside = Math.min(0, ret)
        downsideSquaresSum += downside * downside
      }

      prevValue = v
    }
    const variance = returnsCount ? varianceM2 / returnsCount : 0
    const std = Math.sqrt(Math.max(variance, 0))
    const downsideVar = returnsCount ? downsideSquaresSum / returnsCount : 0
    const downsideStd = Math.sqrt(Math.max(downsideVar, 0))
    const barsPerYear = normalizedTf === "1h" ? 24 * 365 : normalizedTf === "4h" ? 6 * 365 : normalizedTf === "1w" ? 52 : normalizedTf === "1m" ? 12 : 252
    const sharpe = std > 0 ? (avgReturn / std) * Math.sqrt(barsPerYear) : 0
    const sortino = downsideStd > 0 ? (avgReturn / downsideStd) * Math.sqrt(barsPerYear) : (avgReturn > 0 ? 999 : 0)
    const barsSpan = Math.max(1, equityCurve.length - 1)
    const years = barsSpan / barsPerYear
    const annualizedReturn =
      years > 0 && initialBalance > 0 && finalBalance > 0
        ? (Math.pow(finalBalance / initialBalance, 1 / years) - 1) * 100
        : totalReturn
    const calmar = maxDd > 0 ? annualizedReturn / maxDd : (annualizedReturn > 0 ? 999 : 0)

    const conditionAttribution = []
    for (const row of conditionStats.values()) {
      const evaluable = row.passed + row.failed
      conditionAttribution.push({
        id: row.id,
        groupId: row.groupId,
        type: row.type,
        label: row.label,
        evaluated: row.evaluated,
        hits: row.passed,
        misses: row.failed,
        insufficient: row.insufficient,
        synthetic: row.synthetic,
        hitRate: evaluable > 0 ? Number(((row.passed / evaluable) * 100).toFixed(2)) : null,
      })
    }
    conditionAttribution.sort((a, b) => (b.evaluated - a.evaluated) || ((b.hitRate || -1) - (a.hitRate || -1)))

    const groupAttribution = []
    for (const row of groupStats.values()) {
      groupAttribution.push({
        id: row.id,
        logic: row.logic,
        evaluated: row.evaluated,
        passCount: row.passed,
        failCount: row.failed,
        passRate: row.evaluated > 0 ? Number(((row.passed / row.evaluated) * 100).toFixed(2)) : null,
      })
    }
    groupAttribution.sort((a, b) => b.evaluated - a.evaluated)

    const topTriggers = []
    for (const label in triggerCounter) {
      topTriggers.push({ label, count: triggerCounter[label] })
    }
    topTriggers.sort((a, b) => b.count - a.count)
    if (topTriggers.length > 12) topTriggers.length = 12

    let usesNarrativeConditions = false
    for (let g = 0; g < groupMetas.length && !usesNarrativeConditions; g++) {
      const conditions = Array.isArray(groupMetas[g]?.conditions) ? groupMetas[g].conditions : []
      for (let c = 0; c < conditions.length; c++) {
        const kind = conditions[c]?.kind
        if (kind === 3 || kind === 4 || kind === 6) {
          usesNarrativeConditions = true
          break
        }
      }
    }
    const warnings = Array.from(warningSet)
    const tips = []
    if (sellTradeCount < 3) tips.push("交易次数偏少，建议放宽入场条件或拉长周期")
    if (winRate < 40 && sellTradeCount >= 5) tips.push("胜率偏低，检查是否过拟合或信号滞后")
    if (maxDd > 25) tips.push("最大回撤偏大，建议加入过滤条件或降低仓位")
    if (sharpe < 0.5 && sellTradeCount >= 5) tips.push("夏普偏低，收益对波动补偿不足")
    if (sortino < 0.8 && sellTradeCount >= 5) tips.push("索提诺偏低，下行风险控制仍可优化")
    if (calmar < 0.6 && sellTradeCount >= 5) tips.push("卡尔玛偏低，收益与回撤匹配度不足")
    if (profitFactor < 1 && sellTradeCount >= 5) tips.push("盈亏比偏弱，建议优化止盈止损结构")
    if (usesNarrativeConditions && narrativeCoverage.total <= 0) tips.push("当前样本区间缺少新闻/舆论事件，相关条件无法充分触发，建议先补齐事件数据")
    const warningMessages = {
      indicator_insufficient: "部分指标在样本前段无足够数据",
      price_threshold_invalid: "存在无效价格阈值",
      sentiment_data_unavailable: "情绪条件在样本窗口内无可用事件数据",
      sentiment_rule_unknown: "存在未识别的情绪规则表达",
      causal_data_unavailable: "因果条件在样本窗口内无可用事件数据",
      factor_data_unavailable: "通用因子条件在样本窗口内无可用事件数据",
    }
    const warnText =
      warnings.length
        ? (() => {
            const parts = new Array(warnings.length)
            for (let i = 0; i < warnings.length; i++) {
              const key = warnings[i]
              parts[i] = warningMessages[key] || "存在未知条件类型"
            }
            return `注意：${parts.join("；")}`
          })()
        : ""

    const adaptiveText = adaptiveRisk.enabled
      ? ` 风险自适应：${adaptiveRisk.applied ? `已启用(${adaptiveRisk.profile})，波动状态=${adaptiveRisk.regime}` : "已启用但样本不足，沿用基础参数"}。`
      : ""
    const aiAnalysis = `回测结果：总收益${totalReturn.toFixed(2)}%，年化${annualizedReturn.toFixed(2)}%，胜率${winRate.toFixed(2)}%，最大回撤${maxDd.toFixed(2)}%，夏普${sharpe.toFixed(2)}，索提诺${sortino === 999 ? "Infinity" : sortino.toFixed(2)}，卡尔玛${calmar === 999 ? "Infinity" : calmar.toFixed(2)}。当前参数模板：${marketTemplate.label}。${adaptiveText}${tips.length ? `建议：${tips.join("；")}。` : ""}${warnText ? ` ${warnText}` : ""}`

    const report = {
      summary: {
        initialBalance,
        finalBalance: finalBalance.toFixed(2),
        totalReturn: totalReturn.toFixed(2) + "%",
        annualizedReturn: annualizedReturn.toFixed(2) + "%",
        tradeCount: sellTradeCount,
        winRate: winRate.toFixed(2) + "%",
        maxDrawdown: maxDd.toFixed(2) + "%",
        sharpe: sharpe.toFixed(2),
        sortino: sortino === 999 ? "Infinity" : sortino.toFixed(2),
        calmar: calmar === 999 ? "Infinity" : calmar.toFixed(2),
        profitFactor: profitFactor === 999 ? "Infinity" : profitFactor.toFixed(2),
        expectancy: expectancyPct.toFixed(2) + "%",
        avgWinPct: avgWinPct.toFixed(2) + "%",
        avgLossPct: avgLossPct.toFixed(2) + "%",
        largestWinPct: largestWinPct.toFixed(2) + "%",
        largestLossPct: largestLossPct.toFixed(2) + "%",
        consecutiveWins,
        consecutiveLosses,
        avgHoldingBars: Number(avgHoldingBars.toFixed(2)),
        marketTemplate: marketTemplate.label,
        adaptiveRisk: adaptiveRisk.enabled ? { enabled: true, profile: adaptiveRisk.profile, applied: adaptiveRisk.applied, regime: adaptiveRisk.regime } : { enabled: false },
        avgPnL: realizedPnlCount ? (realizedPnlSum / realizedPnlCount).toFixed(2) : "0.00",
        slippage: (slippage * 100).toFixed(4) + "%",
        fees: (feeRate * 100).toFixed(4) + "%",
      },
      equityCurve,
      trades: trades.slice(-200),
      warnings,
      attribution: {
        conditions: conditionAttribution,
        groups: groupAttribution,
        entries: {
          count: entryTradeCount,
          avgSignalHitRate: Number(avgEntrySignalHitRate.toFixed(2)),
          topTriggers,
        },
      },
      meta: {
        symbol,
        timeframe: normalizedTf,
        bars: bars.length,
        dataSource: klines.length ? "db_or_remote_refill" : "unknown",
        marketTemplateId: marketTemplate.id,
        marketTemplateName: marketTemplate.label,
        startIdx,
        avgHoldingBars: Number(avgHoldingBars.toFixed(2)),
        params: {
          slippage,
          feeRate,
          takeProfit,
          stopLoss,
          trailingStop,
          trailingStopPct,
        },
        adaptiveRisk,
        narrativeCoverage,
      },
      aiAnalysis,
    }

    const save = String(req.body?.save || "1") !== "0"
    const label = sanitizeShortText(req.body?.label || `${symbol} ${normalizedTf} backtest`, 120) || null
    const notes = sanitizeLongText(req.body?.notes || "", 1000)
    const tags = sanitizeTags(req.body?.tags || [])
    const now = Date.now()
    let backtestId = null
    if (save) {
      backtestId = `bt_${now}_${randomBytes(6).toString("hex")}`
      insertBacktestStmt.run(
        backtestId,
        String(symbol),
        String(normalizedTf),
        JSON.stringify(sanitizeStrategyPayload(strategy)),
        JSON.stringify(report),
        JSON.stringify(report.summary || null),
        JSON.stringify(report.meta || null),
        String(report.aiAnalysis || ""),
        now,
        now,
        label,
        notes,
        JSON.stringify(tags),
      )
      replaceBacktestTagsTx(backtestId, tags, now)
      invalidateBacktestQueryCaches(backtestId)
    }

    res.json({
      ...report,
      backtestId,
      saved: save,
      label,
      notes,
      tags,
    })
  } catch (err) {
    console.error("[Backtest] Error:", err)
    res.status(500).json({ error: "Internal backtest error" })
  }
})

router.post("/backtest/ab", async (req, res) => {
  const { symbol, timeframe, strategy } = req.body || {}
  if (!symbol || !timeframe || !strategy) {
    res.status(400).json({ error: "symbol, timeframe, and strategy are required" })
    return
  }
  const normalizedTf = normalizeBacktestTimeframe(timeframe, "1d")
  const forceRefresh = String(req.body?.refresh || req.query?.refresh || "").trim() === "1"
  const adaptiveProfile = String(req.body?.adaptive_profile || req.body?.adaptiveProfile || "balanced")
  const strategyFingerprint = buildAbStrategyFingerprint(strategy)
  const strategyHash = createHash("sha1")
    .update(JSON.stringify(strategyFingerprint))
    .digest("hex")
    .slice(0, 16)
  const cacheKey = `strategy_backtest_ab:${String(symbol).trim().toLowerCase()}:${normalizedTf}:${adaptiveProfile}:${strategyHash}`
  if (forceRefresh) invalidateCacheKey(cacheKey)

  try {
    const payload = await cachedAsync(
      cacheKey,
      { ttlMs: 30_000, ttlOnEmptyMs: 1_500, cacheEmpty: false, maxEntries: 384 },
      async () => {
        const host = String(req.get("host") || `127.0.0.1:${process.env.PORT || 8787}`)
        const proto = String(req.protocol || "http")
        const endpoint = `${proto}://${host}/api/strategy/backtest`
        const common = {
          symbol,
          timeframe: normalizedTf,
          strategy,
          save: false,
          label: null,
          notes: "",
          tags: [],
        }

        const [baseResp, adaptiveResp] = await Promise.all([
          postJsonWithTimeout(endpoint, { ...common, adaptive_risk: false }, 180000),
          postJsonWithTimeout(endpoint, { ...common, adaptive_risk: true, adaptive_profile: adaptiveProfile }, 180000),
        ])

        if (!baseResp.ok || !adaptiveResp.ok) {
          throw Object.assign(new Error("ab_backtest_failed"), {
            status: 502,
            payload: {
              error: "ab_backtest_failed",
              details: {
                baseline: { ok: baseResp.ok, status: baseResp.status, error: baseResp.data?.error || null },
                adaptive: { ok: adaptiveResp.ok, status: adaptiveResp.status, error: adaptiveResp.data?.error || null },
              },
            },
          })
        }

        const base = baseResp.data || {}
        const adaptive = adaptiveResp.data || {}
        const b = base.summary || {}
        const a = adaptive.summary || {}

        const delta = {
          totalReturn: Number((metricToNumber(a.totalReturn) - metricToNumber(b.totalReturn)).toFixed(4)),
          annualizedReturn: Number((metricToNumber(a.annualizedReturn) - metricToNumber(b.annualizedReturn)).toFixed(4)),
          winRate: Number((metricToNumber(a.winRate) - metricToNumber(b.winRate)).toFixed(4)),
          maxDrawdown: Number((metricToNumber(a.maxDrawdown) - metricToNumber(b.maxDrawdown)).toFixed(4)),
          sharpe: Number((metricToNumber(a.sharpe) - metricToNumber(b.sharpe)).toFixed(4)),
          sortino: Number((metricToNumber(a.sortino) - metricToNumber(b.sortino)).toFixed(4)),
          calmar: Number((metricToNumber(a.calmar) - metricToNumber(b.calmar)).toFixed(4)),
          profitFactor: Number((metricToNumber(a.profitFactor) - metricToNumber(b.profitFactor)).toFixed(4)),
        }
        const score =
          delta.totalReturn * 1.2 +
          delta.annualizedReturn * 0.8 +
          delta.sharpe * 10 +
          delta.sortino * 8 +
          delta.calmar * 7 -
          delta.maxDrawdown * 0.9
        const verdict = score > 1.5 ? "adaptive_better" : score < -1.5 ? "baseline_better" : "similar"

        return {
          ok: true,
          input: {
            symbol: String(symbol),
            timeframe: normalizedTf,
            adaptiveProfile,
          },
          verdict,
          score: Number(score.toFixed(4)),
          delta,
          baseline: {
            summary: base.summary || null,
            warnings: base.warnings || [],
            meta: base.meta || null,
            attribution: base.attribution || null,
            aiAnalysis: base.aiAnalysis || "",
          },
          adaptive: {
            summary: adaptive.summary || null,
            warnings: adaptive.warnings || [],
            meta: adaptive.meta || null,
            attribution: adaptive.attribution || null,
            aiAnalysis: adaptive.aiAnalysis || "",
          },
        }
      },
    )
    res.json(payload)
  } catch (err) {
    if (Number(err?.status) === 502 && err?.payload) {
      res.status(502).json(err.payload)
      return
    }
    console.error("[Backtest AB] Error:", err)
    res.status(500).json({ error: "ab_backtest_internal_error" })
  }
})

router.get("/backtests", async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 200, 30)
  const symbol = String(req.query.symbol || "").trim()
  const timeframe = normalizeBacktestTimeframe(req.query.timeframe, "")
  const tag = String(req.query.tag || "").trim()
  const dateFrom = clampInt(req.query.date_from, 0, 9999999999999, 0)
  const dateTo = clampInt(req.query.date_to, 0, 9999999999999, 0)
  const cacheKey = `strategy_backtests_list:${limit}:${symbol.toLowerCase()}:${timeframe}:${tag}:${dateFrom}:${dateTo}`
  try {
    const items = await cachedAsync(
      cacheKey,
      { ttlMs: 1800, ttlOnEmptyMs: 400, cacheEmpty: false },
      async () => listBacktests({ limit, symbol, timeframe, tag, dateFrom, dateTo }),
    )
    res.json({ items })
  } catch (err) {
    console.error("[Backtests List] Error:", err)
    res.status(500).json({ error: "backtests_list_failed" })
  }
})

router.get("/backtests/stats", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim()
  const timeframe = normalizeBacktestTimeframe(req.query.timeframe, "")
  const tag = String(req.query.tag || "").trim()
  const dateFrom = clampInt(req.query.date_from, 0, 9999999999999, 0)
  const dateTo = clampInt(req.query.date_to, 0, 9999999999999, 0)
  const cacheKey = `strategy_backtests_stats:${symbol.toLowerCase()}:${timeframe}:${tag}:${dateFrom}:${dateTo}`
  try {
    const stats = await cachedAsync(
      cacheKey,
      { ttlMs: 2000, ttlOnEmptyMs: 500, cacheEmpty: false },
      async () => summarizeBacktests({ symbol, timeframe, tag, dateFrom, dateTo }),
    )
    res.json({ stats })
  } catch (err) {
    console.error("[Backtests Stats] Error:", err)
    res.status(500).json({ error: "backtests_stats_failed" })
  }
})

router.get("/backtests/:id", async (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const cacheKey = `strategy_backtest_detail:${id}`
  try {
    const payload = await cachedAsync(
      cacheKey,
      { ttlMs: 2500, ttlOnEmptyMs: 400, cacheEmpty: false },
      async () => {
        const row = selectBacktestDetailStmt.get(id)
        if (!row) throw Object.assign(new Error("backtest_not_found"), { status: 404, code: "backtest_not_found" })
        const strategy = parseStoredJson(row.strategy_json)
        const report = parseStoredJson(row.report_json)
        return {
          id: String(row.id),
          symbol: String(row.symbol || ""),
          timeframe: normalizeBacktestTimeframe(row.timeframe, String(row.timeframe || "")),
          created_at: Number(row.created_at) || 0,
          updated_at: Number(row.updated_at) || Number(row.created_at) || 0,
          label: sanitizeShortText(row.label || "", 120) || null,
          notes: sanitizeLongText(row.notes || "", 1000) || "",
          tags: sanitizeTags(parseStoredJson(row.tags_json) || []),
          strategy,
          report,
        }
      },
    )
    res.json(payload)
  } catch (err) {
    if (Number(err?.status) === 404) {
      res.status(404).json({ error: "backtest_not_found" })
      return
    }
    console.error("[Backtest Detail] Error:", err)
    res.status(500).json({ error: "backtest_detail_failed" })
  }
})

router.patch("/backtests/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const found = selectBacktestPatchStmt.get(id)
  if (!found) {
    res.status(404).json({ error: "backtest_not_found" })
    return
  }
  const label = sanitizeShortText(req.body?.label ?? found.label ?? "", 120) || null
  const notes = sanitizeLongText(req.body?.notes ?? found.notes ?? "", 1000)
  const tags = sanitizeTags(req.body?.tags ?? parseStoredJson(found.tags_json) ?? [])
  const updatedAt = Date.now()
  updateBacktestMetaStmt.run(label, notes, JSON.stringify(tags), updatedAt, id)
  replaceBacktestTagsTx(id, tags, Number(found.created_at) || updatedAt)
  invalidateBacktestQueryCaches(id, { force: true })

  res.json({
    ok: true,
    id,
    label,
    notes,
    tags,
    updated_at: updatedAt,
    created_at: Number(found.created_at) || 0,
  })
})

router.delete("/backtests/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const found = selectBacktestExistsStmt.get(id)
  if (!found) {
    res.status(404).json({ error: "backtest_not_found" })
    return
  }
  deleteBacktestTagsStmt.run(id)
  deleteBacktestStmt.run(id)
  invalidateBacktestQueryCaches(id)
  res.json({ ok: true, id })
})

export default router
