import fetch from "node-fetch"
import { cachedAsync } from "./requestCache.js"

function computeHeat(timestamp, base = 600) {
  const ts = Number(timestamp || 0)
  if (!Number.isFinite(ts) || ts <= 0) return base
  const ageMinutes = Math.max(0, (Date.now() - ts) / 60000)
  return Math.max(120, Math.round(base - ageMinutes * 3))
}

export async function fetchJsonWithTimeout(url, options = {}) {
  const ms = Number.isFinite(Number(options.ms)) ? Math.max(1000, Math.min(20000, Number(options.ms))) : 8000
  const headers = options.headers && typeof options.headers === "object" ? options.headers : undefined
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

const FRED_API_KEY = "7c4c3e800938e3e7f6f1f4f8a8f1e4f4"

async function fetchTextWithTimeout(url, options = {}) {
  const ms = Number.isFinite(Number(options.ms)) ? Math.max(1000, Math.min(20000, Number(options.ms))) : 8000
  const headers = options.headers && typeof options.headers === "object" ? options.headers : undefined
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers })
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

function parseJsonLoose(text) {
  const raw = String(text || "").trim()
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    const firstBrace = raw.indexOf("{")
    const lastBrace = raw.lastIndexOf("}")
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const candidate = raw.slice(firstBrace, lastBrace + 1)
      try {
        return JSON.parse(candidate)
      } catch {
        return null
      }
    }
    return null
  }
}

function parseFredCsv(csvText, limit, sortOrder) {
  const src = String(csvText || "").trim()
  if (!src) return []
  const rows = []
  let start = 0
  let headerSkipped = false
  while (start <= src.length) {
    let end = src.indexOf("\n", start)
    if (end < 0) end = src.length
    const raw = src.slice(start, end)
    start = end + 1
    if (!headerSkipped) {
      headerSkipped = true
      continue
    }
    const line = raw.replace(/\r$/, "").trim()
    if (!line) continue
    const commaIndex = line.indexOf(",")
    if (commaIndex <= 0) continue
    const date = line.slice(0, commaIndex).trim()
    const rawValue = line.slice(commaIndex + 1).trim()
    const value = Number.parseFloat(rawValue)
    if (!date || !Number.isFinite(value)) continue
    rows.push({ date, value })
  }
  rows.sort((a, b) => sortOrder === "asc" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date))
  return rows.slice(0, limit)
}

export async function fetchFredSeries(seriesId, options = {}) {
  const sid = String(seriesId || "").trim()
  if (!sid) return []
  const limit = Number.isFinite(Number(options.limit)) ? Math.max(1, Math.min(120, Number(options.limit))) : 24
  const order = String(options.sortOrder || "desc") === "asc" ? "asc" : "desc"
  return cachedAsync(
    `fred:${sid}:${limit}:${order}`,
    { ttlMs: 20 * 60 * 1000, ttlOnEmptyMs: 45_000, cacheEmpty: true, maxEntries: 800 },
    async () => {
      const apiKey = String(process.env.FRED_API_KEY || FRED_API_KEY || "").trim()
      try {
        if (apiKey) {
          const url = new URL("https://api.stlouisfed.org/fred/series/observations")
          url.searchParams.set("series_id", sid)
          url.searchParams.set("api_key", apiKey)
          url.searchParams.set("file_type", "json")
          url.searchParams.set("limit", String(limit))
          url.searchParams.set("sort_order", order)
          const data = await fetchJsonWithTimeout(url.toString(), { ms: 10000 })
          if (data && Array.isArray(data.observations)) {
            const observations = []
            for (let i = 0; i < data.observations.length; i++) {
              const obs = data.observations[i]
              const date = String(obs?.date || "")
              const value = Number.parseFloat(String(obs?.value || ""))
              if (!date || !Number.isFinite(value)) continue
              observations.push({ date, value })
            }
            if (observations.length > 0) return observations
          }
        }

        const csvUrl = new URL("https://fred.stlouisfed.org/graph/fredgraph.csv")
        csvUrl.searchParams.set("id", sid)
        const csv = await fetchTextWithTimeout(csvUrl.toString(), { ms: 10000 })
        if (!csv) return []
        return parseFredCsv(csv, limit, order)
      } catch {
        return []
      }
    },
  )
}

// --- Real-time Flash News Scrapers ---

/**
 * Fetch Jin10 (金十数据) flash news
 */
export async function fetchJin10News(limit = 20) {
  const safeLimit = Math.max(1, Math.min(80, Number(limit) || 20))
  return cachedAsync(
    `jin10:${safeLimit}`,
    { ttlMs: 30_000, ttlOnEmptyMs: 15_000, cacheEmpty: true },
    async () => {
      try {
        const url = `https://flash-api.jin10.com/get_flash_list?channel=1&limit=${safeLimit}`
        const text = await fetchTextWithTimeout(url, {
          ms: 8000,
          headers: {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Referer: "https://www.jin10.com/",
            Accept: "application/json,text/plain,*/*",
          },
        })
        const data = parseJsonLoose(text)
        if (data && Array.isArray(data.data)) {
          const out = []
          for (let i = 0; i < data.data.length; i++) {
            const item = data.data[i]
            const timestamp = new Date(item?.time || "").getTime()
            const body = item?.data && typeof item.data === "object" ? item.data : {}
            const content = String(body.content || body.title || "").trim()
            if (!content) continue
            out.push({
              id: `jin10_${item.id}`,
              platform: "Jin10",
              category: item.type === 1 ? "加息动态" : "国际新闻",
              content,
              timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
              heat: computeHeat(timestamp, 900),
              stance: "中性",
            })
          }
          return out
        }
        return []
      } catch (err) {
        console.error("[Jin10 Scraper] Failed:", err.message)
        return []
      }
    },
  )
}

/**
 * Fetch WallStreetCN (华尔街见闻) live news
 */
export async function fetchWSCNNews(limit = 20) {
  const safeLimit = Math.max(1, Math.min(80, Number(limit) || 20))
  return cachedAsync(
    `wscn:${safeLimit}`,
    { ttlMs: 30_000, ttlOnEmptyMs: 15_000, cacheEmpty: true },
    async () => {
      try {
        const url = `https://api-prod.wallstreetcn.com/apiv1/content/lives?channel=global-live&limit=${safeLimit}`
        const data = await fetchJsonWithTimeout(url, {
          ms: 8000,
          headers: {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
        })
        const rows = Array.isArray(data?.data?.items) ? data.data.items : []
        const out = new Array(rows.length)
        for (let i = 0; i < rows.length; i++) {
          const item = rows[i]
          const timestamp = Number(item?.display_time) * 1000
          out[i] = {
            id: `wscn_${item.id}`,
            platform: "WallStreetCN",
            category: "宏观",
            content: item.content_text || item.title,
            timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
            heat: computeHeat(timestamp, 1100),
            stance: "中性",
          }
        }
        return out
      } catch (err) {
        console.error("[WSCN Scraper] Failed:", err.message)
        return []
      }
    },
  )
}

// --- A-Share Special Data ---

/**
 * Fetch A-share real-time snapshot for turnover from Eastmoney
 * This gets the top level indices to calculate total volume
 */
export async function fetchAShareSnapshot() {
  return cachedAsync(
    "ashare:snapshot",
    { ttlMs: 60_000, ttlOnEmptyMs: 5_000, cacheEmpty: true },
    async () => {
      try {
        const urls = [
          "https://push2.eastmoney.com/api/qt/stock/get?secid=1.000001&fields=f84,f85,f107",
          "https://push2.eastmoney.com/api/qt/stock/get?secid=0.399001&fields=f84,f85,f107",
          "https://push2.eastmoney.com/api/qt/stock/get?secid=0.899050&fields=f84,f85,f107",
        ]
        const tasks = new Array(urls.length)
        for (let i = 0; i < urls.length; i++) tasks[i] = fetchJsonWithTimeout(urls[i], { ms: 7000 })
        const results = await Promise.all(tasks)
        let totalTurnover = 0
        for (const row of results) {
          const amount = Number(row?.data?.f84)
          if (Number.isFinite(amount)) totalTurnover += amount
        }
        const indices = new Array(results.length)
        for (let i = 0; i < results.length; i++) indices[i] = results[i]?.data || null
        return {
          totalTurnover: totalTurnover / 100000000, // Billion CNY
          indices,
        }
      } catch {
        return null
      }
    },
  )
}

/**
 * Fetch Juchao (巨潮资讯) announcements
 */
export async function fetchJuchaoAnnouncements(limit = 20) {
  const safeLimit = Math.max(1, Math.min(80, Number(limit) || 20))
  return cachedAsync(
    `ann:eastmoney:${safeLimit}`,
    { ttlMs: 45_000, ttlOnEmptyMs: 8_000, cacheEmpty: true },
    async () => {
      try {
        // Use Eastmoney search proxy as fallback for announcement-style feed.
        const data = await fetchJsonWithTimeout(
          `https://search-api.eastmoney.com/bussiness/getsearchlist?type=801&pageindex=1&pagesize=${safeLimit}`,
          { ms: 8000 },
        )
        const rows = Array.isArray(data?.Data) ? data.Data : []
        const out = new Array(rows.length)
        for (let i = 0; i < rows.length; i++) {
          const item = rows[i]
          out[i] = {
            id: `ann_${item.Id}`,
            title: item.Title,
            code: item.Code,
            name: item.ShortName,
            time: item.ShowTime,
            url: item.Url,
          }
        }
        return out
      } catch {
        return []
      }
    },
  )
}

/**
 * Fetch Eastmoney (东方财富) deep research reports
 */
export async function fetchEastmoneyReports(limit = 20) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20))
  return cachedAsync(
    `report:eastmoney:${safeLimit}`,
    { ttlMs: 60_000, ttlOnEmptyMs: 10_000, cacheEmpty: true },
    async () => {
      try {
        const url = `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_INA_REPORT_DATA&columns=ALL&filter=(INDUSTRY_NAME%3D%22%22)&pageNumber=1&pageSize=${safeLimit}&sortColumns=PUBLISH_DATE&sortChars=-1`
        const data = await fetchJsonWithTimeout(url, { ms: 9000 })
        const rows = Array.isArray(data?.result?.data) ? data.result.data : []
        const out = new Array(rows.length)
        for (let i = 0; i < rows.length; i++) {
          const item = rows[i]
          out[i] = {
            id: `rep_${item.REPORT_ID}`,
            title: item.TITLE,
            author: item.AUTHOR_NAME,
            org: item.ORG_NAME,
            time: item.PUBLISH_DATE,
            category: item.REPORT_TYPE,
          }
        }
        return out
      } catch {
        return []
      }
    },
  )
}

/**
 * Fetch Jin10 Macro Calendar
 */
export async function fetchMacroCalendar() {
  const today = new Date().toISOString().slice(0, 10)
  return cachedAsync(
    `macro_calendar:${today}`,
    { ttlMs: 45_000, ttlOnEmptyMs: 6_000, cacheEmpty: true },
    async () => {
      try {
        const url = `https://rili.jin10.com/api/get_calendar?date=${today}`
        const text = await fetchTextWithTimeout(url, {
          ms: 8000,
          headers: {
            "x-app-id": "jin10",
            "x-version": "1.0.0",
            Accept: "application/json,text/plain,*/*",
          },
        })
        const data = parseJsonLoose(text)
        const rows = Array.isArray(data?.data) ? data.data : []
        const out = new Array(rows.length)
        for (let i = 0; i < rows.length; i++) {
          const item = rows[i]
          out[i] = {
            id: `cal_${item.id}`,
            time: item.pub_time,
            event: item.event,
            country: item.country,
            importance: item.star,
            previous: item.previous,
            predict: item.predict,
            actual: item.actual,
          }
        }
        return out
      } catch {
        return []
      }
    },
  )
}

/**
 * Fetch US Macro data from FRED (Federal Reserve Economic Data)
 */
export async function fetchUSMacroData() {
  return cachedAsync(
    "macro:us:walcl",
    { ttlMs: 30 * 60 * 1000, ttlOnEmptyMs: 60_000, cacheEmpty: true },
    async () => {
      try {
        const observations = await fetchFredSeries("WALCL", { limit: 10, sortOrder: "desc" })
        const out = new Array(observations.length)
        for (let i = 0; i < observations.length; i++) {
          const obs = observations[i]
          out[i] = {
            date: obs.date,
            value: obs.value / 1000000,
          }
        }
        return out
      } catch {
        return []
      }
    },
  )
}

/**
 * Fetch A-share K-line data from Sina Finance
 */
export async function fetchSinaKline(symbol, scale = 240, datalen = 100) {
  const rawSymbol = String(symbol || "").trim()
  if (!rawSymbol) return []
  const safeScale = Number.isFinite(Number(scale)) ? Math.max(5, Math.min(240, Number(scale))) : 240
  const safeLen = Number.isFinite(Number(datalen)) ? Math.max(10, Math.min(1000, Number(datalen))) : 100
  return cachedAsync(
    `sina_kline:${rawSymbol}:${safeScale}:${safeLen}`,
    { ttlMs: 20_000, ttlOnEmptyMs: 3_000, cacheEmpty: true },
    async () => {
      try {
        // Sina Finance API: symbol (e.g. sh000001), scale (5, 15, 30, 60, 240=daily), datalen
        const sinaSym = rawSymbol.startsWith("0") || rawSymbol.startsWith("3") ? `sz${rawSymbol}` : `sh${rawSymbol}`
        const url = `https://quotes.sina.cn/cn/api/jsonp_v2.php/var%20_${sinaSym}_${safeScale}_${Date.now()}=/CN_MarketDataService.getKLineData?symbol=${sinaSym}&scale=${safeScale}&ma=no&datalen=${safeLen}`
        const text = await fetchTextWithTimeout(url, { ms: 8000 })

        // Parse JSONP
        const jsonMatch = String(text || "").match(/\((.*)\)/)
        if (!jsonMatch) return []
        const data = JSON.parse(jsonMatch[1])
        const rows = Array.isArray(data) ? data : []
        const out = []
        for (let i = 0; i < rows.length; i++) {
          const d = rows[i]
          const open = Number.parseFloat(d.open)
          const high = Number.parseFloat(d.high)
          const low = Number.parseFloat(d.low)
          const close = Number.parseFloat(d.close)
          if (!Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) continue
          out.push({
            timestamp: new Date(d.day).toISOString(),
            open,
            high,
            low,
            close,
            volume: Number.parseFloat(d.volume || 0),
          })
        }
        return out
      } catch (err) {
        console.error("[Sina Scraper] Failed:", err.message)
        return []
      }
    },
  )
}
