import express from "express"
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { fetchUSMacroData, fetchFredSeries, fetchJsonWithTimeout } from "../utils/scrapers.js"
import { macroSummaryCache } from "../services/runtimeState.js"

const router = express.Router()

function formatPercent(value, digits = 1) {
  return Number.isFinite(value) ? `${Number(value).toFixed(digits)}%` : null
}

function monthLabel(dateString) {
  const d = new Date(`${dateString}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return dateString
  return d.toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
}

function computeYoYFromIndexSeries(seriesDesc) {
  const latest = Array.isArray(seriesDesc) ? seriesDesc[0] : null
  const prevYear = Array.isArray(seriesDesc) ? seriesDesc[12] : null
  if (!latest || !prevYear || !Number.isFinite(latest.value) || !Number.isFinite(prevYear.value) || prevYear.value === 0) {
    return { latest: latest || null, yoy: null }
  }
  return {
    latest,
    yoy: ((latest.value / prevYear.value) - 1) * 100,
  }
}

function parseNumberLoose(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value
  const cleaned = String(value ?? "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/)
  if (!cleaned) return null
  const n = Number(cleaned[0])
  return Number.isFinite(n) ? n : null
}

function pickFirst(obj, keys) {
  if (!obj || typeof obj !== "object") return undefined
  for (const key of keys) {
    if (key in obj && obj[key] !== undefined && obj[key] !== null && obj[key] !== "") return obj[key]
  }
  return undefined
}

async function fetchConfiguredMacroSource(url, headers) {
  if (!url) return null
  const data = await fetchJsonWithTimeout(url, { ms: 10000, headers })
  return data && typeof data === "object" ? data : null
}

function resolveMacroDataDir() {
  return String(process.env.FINSCOPE_DATA_DIR || "").trim()
    ? path.resolve(String(process.env.FINSCOPE_DATA_DIR || "").trim())
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".finscope_data")
}

async function fetchMacroSource(configValue, headers, defaultFileName) {
  const raw = String(configValue || "").trim()
  const dataDir = resolveMacroDataDir()
  const candidates = []

  if (raw) {
    if (/^https?:\/\//i.test(raw)) {
      const remote = await fetchConfiguredMacroSource(raw, headers)
      if (remote) return { data: remote, sourceStatus: "configured_remote_real" }
    } else {
      candidates.push(path.isAbsolute(raw) ? raw : path.resolve(dataDir, raw))
    }
  }

  if (defaultFileName) candidates.push(path.resolve(dataDir, defaultFileName))

  for (const filePath of candidates) {
    try {
      const text = await fs.readFile(filePath, "utf8")
      const data = JSON.parse(text)
      if (data && typeof data === "object") {
        return { data, sourceStatus: "configured_local_real" }
      }
    } catch {}
  }

  return { data: null, sourceStatus: "placeholder" }
}

function buildAvailability(sourceStatus, value) {
  const available = value !== null && value !== undefined && value !== "" && value !== "N/A"
  return {
    available,
    sourceStatus,
  }
}

function summarizeAvailability(payload) {
  const entries = []
  if (payload?.fedBalanceSheet?.availability) entries.push(payload.fedBalanceSheet.availability)
  if (payload?.centralBankPBOC?.availability) entries.push(payload.centralBankPBOC.availability)
  for (const item of Array.isArray(payload?.cpiData) ? payload.cpiData : []) {
    if (item?.availability) entries.push(item.availability)
  }
  for (const item of Array.isArray(payload?.interestRates) ? payload.interestRates : []) {
    if (item?.availability) entries.push(item.availability)
  }
  for (const item of Array.isArray(payload?.laborMarket) ? payload.laborMarket : []) {
    if (item?.availability) entries.push(item.availability)
  }
  for (const item of Array.isArray(payload?.growthData) ? payload.growthData : []) {
    if (item?.availability) entries.push(item.availability)
  }
  const total = entries.length
  let available = 0
  let realLike = 0
  let placeholder = 0
  for (let i = 0; i < entries.length; i++) {
    const item = entries[i]
    if (item?.available) available += 1
    const sourceStatus = String(item?.sourceStatus || "")
    if (/real/.test(sourceStatus)) realLike += 1
    if (sourceStatus.includes("placeholder")) placeholder += 1
  }
  return { total, available, realLike, placeholder }
}

async function withTimeout(promise, ms, fallbackValue) {
  const timeoutMs = Number.isFinite(Number(ms)) ? Math.max(500, Math.min(20000, Number(ms))) : 5000
  let timer = null
  try {
    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallbackValue), timeoutMs)
    })
    return await Promise.race([promise, timeoutPromise])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

router.get("/summary", async (req, res) => {
  const cacheTtlMs = Number.isFinite(Number(req.query.cache_ttl_ms)) ? Math.max(1000, Math.min(600000, Number(req.query.cache_ttl_ms))) : 300000
  const sourceTimeoutMs = Number.isFinite(Number(req.query.upstream_timeout_ms)) ? Math.max(1000, Math.min(8000, Number(req.query.upstream_timeout_ms))) : 3200
  const forceRefresh = String(req.query.refresh || "") === "1"
  if (!forceRefresh && macroSummaryCache.data && Date.now() - macroSummaryCache.generatedAt < cacheTtlMs) {
    res.json({
      ...macroSummaryCache.data,
      meta: {
        ...(macroSummaryCache.data.meta || {}),
        cache: "hit",
        generatedAt: new Date(macroSummaryCache.generatedAt).toISOString(),
        lastError: macroSummaryCache.lastError,
      },
    })
    return
  }
  try {
  const [fedData, usCpiSeries, cnCpiSeries, euCpiSeries, fedFundsSeries, ecbDepositSeries, ecbMroSeries, ecbMarginalSeries, usUnemploymentSeries, usPayrollSeries, usGdpSeries] = await Promise.all([
    withTimeout(fetchUSMacroData(), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("CPIAUCSL", { limit: 24, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("CHNCPIALLMINMEI", { limit: 24, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("CP0000EZ19M086NEST", { limit: 24, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("FEDFUNDS", { limit: 6, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("ECBDFR", { limit: 6, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("ECBMRRFR", { limit: 6, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("ECBMLFR", { limit: 6, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("UNRATE", { limit: 6, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("PAYEMS", { limit: 13, sortOrder: "desc" }), sourceTimeoutMs, []),
    withTimeout(fetchFredSeries("GDPC1", { limit: 8, sortOrder: "desc" }), sourceTimeoutMs, []),
  ])
  const latestFed = fedData && fedData.length > 0 ? fedData[0] : null
  const prevFed = fedData && fedData.length > 1 ? fedData[1] : null
  
  const fedValue = latestFed ? `${latestFed.value.toFixed(2)} Trillion USD` : "7.12 Trillion USD"
  const fedChange = (latestFed && prevFed) ? `${((latestFed.value - prevFed.value) * 1000).toFixed(1)} Billion USD` : "-12.5 Billion USD"
  const today = new Date().toISOString().slice(0, 10)
  const { latest: latestUsCpi, yoy: usCpiYoY } = computeYoYFromIndexSeries(usCpiSeries)
  const { latest: latestCnCpi, yoy: cnCpiYoY } = computeYoYFromIndexSeries(cnCpiSeries)
  const { latest: latestEuCpi, yoy: euCpiYoY } = computeYoYFromIndexSeries(euCpiSeries)
  const latestFedFunds = fedFundsSeries[0] || null
  const latestEcbDeposit = ecbDepositSeries[0] || null
  const latestEcbMro = ecbMroSeries[0] || null
  const latestEcbMarginal = ecbMarginalSeries[0] || null
  const latestUsUnemployment = usUnemploymentSeries[0] || null
  const latestUsPayroll = usPayrollSeries[0] || null
  const prevUsPayroll = usPayrollSeries[1] || null
  const latestUsGdp = usGdpSeries[0] || null
  const prevUsGdp = usGdpSeries[1] || null
  const payrollMonthlyChange = latestUsPayroll && prevUsPayroll && Number.isFinite(latestUsPayroll.value) && Number.isFinite(prevUsPayroll.value)
    ? latestUsPayroll.value - prevUsPayroll.value
    : null
  const gdpQuarterlyChange = latestUsGdp && prevUsGdp && Number.isFinite(latestUsGdp.value) && Number.isFinite(prevUsGdp.value) && prevUsGdp.value !== 0
    ? ((latestUsGdp.value / prevUsGdp.value) - 1) * 100
    : null

  const macroHeaders = String(process.env.MACRO_SOURCE_AUTH || "").trim()
    ? { Authorization: process.env.MACRO_SOURCE_AUTH.trim() }
    : undefined
  const [pbocBalanceSource, pbocLprSource] = await Promise.all([
    withTimeout(
      fetchMacroSource(String(process.env.PBOC_BALANCE_SHEET_URL || "").trim(), macroHeaders, "pboc_balance_sheet.json"),
      Math.min(2200, sourceTimeoutMs),
      { data: null, sourceStatus: "placeholder" },
    ),
    withTimeout(
      fetchMacroSource(String(process.env.PBOC_LPR_URL || "").trim(), macroHeaders, "pboc_lpr.json"),
      Math.min(2200, sourceTimeoutMs),
      { data: null, sourceStatus: "placeholder" },
    ),
  ])
  const pbocBalanceRemote = pbocBalanceSource.data
  const pbocLprRemote = pbocLprSource.data

  const pbocBalanceCurrent = pickFirst(pbocBalanceRemote, ["current", "value", "balance_sheet", "totalAssets"])
  const pbocBalanceChange = pickFirst(pbocBalanceRemote, ["change", "delta", "monthlyChange"])
  const pbocBalanceDate = pickFirst(pbocBalanceRemote, ["lastUpdate", "date", "updatedAt"])
  const pbocBalanceTrend = pickFirst(pbocBalanceRemote, ["trend", "status"])
  const pbocLprValue = pickFirst(pbocLprRemote, ["lpr1y", "rate", "value", "oneYearLpr"])
  const pbocLprMeeting = pickFirst(pbocLprRemote, ["nextMeeting", "date", "updatedAt"])
  const pbocBalanceCurrentNum = parseNumberLoose(pbocBalanceCurrent)
  const pbocLprNum = parseNumberLoose(pbocLprValue)

  const pbocBalanceDisplay = pbocBalanceCurrentNum !== null
    ? `${pbocBalanceCurrentNum.toFixed(2)} Trillion CNY`
    : "45.8 Trillion CNY"
  const pbocChangeDisplay = pbocBalanceChange !== undefined && pbocBalanceChange !== null && pbocBalanceChange !== ""
    ? String(pbocBalanceChange)
    : "+150 Billion CNY (Monthly)"
  const pbocTrendDisplay = pbocBalanceTrend ? String(pbocBalanceTrend) : "稳健扩张"
  const pbocDateDisplay = pbocBalanceDate ? String(pbocBalanceDate) : "2026-02-28"
  const pbocRateDisplay = pbocLprNum !== null ? `${pbocLprNum.toFixed(2)}% (LPR 1Y)` : "3.45% (LPR 1Y)"
  const pbocMeetingDisplay = pbocLprMeeting ? String(pbocLprMeeting) : "2026-04-20"

  const sourceStatus = {
    fedBalanceSheet: latestFed ? "real" : "fallback",
    centralBankPBOC: pbocBalanceRemote ? pbocBalanceSource.sourceStatus : "placeholder",
    cpiData: (latestUsCpi || latestCnCpi || latestEuCpi) ? "partial_real" : "placeholder",
    interestRates: {
      fed: latestFedFunds ? "real" : "placeholder",
      pboc: pbocLprRemote ? pbocLprSource.sourceStatus : "placeholder",
      ecb: (latestEcbDeposit || latestEcbMro || latestEcbMarginal) ? "real" : "placeholder",
    },
  }

  const payload = {
    fedBalanceSheet: {
      title: "美联储资产负债表 (Fed Balance Sheet)",
      current: fedValue,
      change: fedChange + " (Weekly)",
      lastUpdate: latestFed ? latestFed.date : "2026-03-20",
      trend: (latestFed && prevFed && latestFed.value < prevFed.value) ? "收缩 (QT)" : "扩张 (QE)",
      availability: buildAvailability(sourceStatus.fedBalanceSheet, fedValue),
    },
    centralBankPBOC: {
      title: "中国人民银行资产负债表 (PBOC Balance Sheet)",
      current: pbocBalanceDisplay,
      change: pbocChangeDisplay,
      lastUpdate: pbocDateDisplay,
      trend: pbocTrendDisplay,
      availability: buildAvailability(sourceStatus.centralBankPBOC, pbocBalanceDisplay),
    },
    cpiData: [
      {
        country: "US",
        value: formatPercent(usCpiYoY, 1) || "N/A",
        type: "YoY",
        period: latestUsCpi ? monthLabel(latestUsCpi.date) : "N/A",
        status: usCpiYoY === null ? "待补数据" : usCpiYoY >= 3 ? "通胀偏高" : usCpiYoY >= 2 ? "接近目标上方" : "温和回落",
        availability: buildAvailability(latestUsCpi ? "real" : "placeholder", formatPercent(usCpiYoY, 1) || "N/A"),
      },
      {
        country: "China",
        value: formatPercent(cnCpiYoY, 1) || "0.5%",
        type: "YoY",
        period: latestCnCpi ? monthLabel(latestCnCpi.date) : "Feb 2026",
        status: cnCpiYoY === null ? "温和增长" : cnCpiYoY >= 2 ? "需求回升" : cnCpiYoY >= 0 ? "温和增长" : "偏弱",
        availability: buildAvailability(latestCnCpi ? "real_proxy" : "placeholder", formatPercent(cnCpiYoY, 1) || "0.5%"),
      },
      {
        country: "EU",
        value: formatPercent(euCpiYoY, 1) || "2.8%",
        type: "YoY",
        period: latestEuCpi ? monthLabel(latestEuCpi.date) : "Feb 2026",
        status: euCpiYoY === null ? "持续回落" : euCpiYoY >= 3 ? "黏性偏强" : euCpiYoY >= 2 ? "接近目标上方" : "持续回落",
        availability: buildAvailability(latestEuCpi ? "real" : "placeholder", formatPercent(euCpiYoY, 1) || "2.8%"),
      }
    ],
    interestRates: [
      {
        bank: "Fed",
        rate: formatPercent(latestFedFunds?.value, 2) || "N/A",
        nextMeeting: "2026-05-02",
        availability: buildAvailability(sourceStatus.interestRates.fed, formatPercent(latestFedFunds?.value, 2) || "N/A"),
      },
      {
        bank: "PBOC",
        rate: pbocRateDisplay,
        nextMeeting: pbocMeetingDisplay,
        availability: buildAvailability(sourceStatus.interestRates.pboc, pbocRateDisplay),
      },
      {
        bank: "ECB",
        rate: latestEcbMro ? `${formatPercent(latestEcbMro.value, 2)} (MRO)` : "N/A",
        nextMeeting: "2026-04-11",
        corridor: {
          deposit: formatPercent(latestEcbDeposit?.value, 2) || "N/A",
          marginal: formatPercent(latestEcbMarginal?.value, 2) || "N/A",
        }
        ,
        availability: buildAvailability(sourceStatus.interestRates.ecb, latestEcbMro ? `${formatPercent(latestEcbMro.value, 2)} (MRO)` : "N/A"),
      }
    ],
    laborMarket: [
      {
        region: "US",
        indicator: "Unemployment Rate",
        value: formatPercent(latestUsUnemployment?.value, 1) || "N/A",
        period: latestUsUnemployment ? monthLabel(latestUsUnemployment.date) : "N/A",
        status: latestUsUnemployment && latestUsUnemployment.value <= 4.2 ? "就业仍稳健" : latestUsUnemployment ? "就业趋缓" : "待补数据",
        availability: buildAvailability(latestUsUnemployment ? "real" : "placeholder", formatPercent(latestUsUnemployment?.value, 1) || "N/A"),
      },
      {
        region: "US",
        indicator: "Nonfarm Payrolls Proxy",
        value: payrollMonthlyChange !== null ? `${Math.round(payrollMonthlyChange)}k` : "N/A",
        period: latestUsPayroll ? monthLabel(latestUsPayroll.date) : "N/A",
        status: payrollMonthlyChange === null ? "待补数据" : payrollMonthlyChange >= 150 ? "新增就业偏强" : payrollMonthlyChange >= 50 ? "新增就业温和" : "新增就业偏弱",
        availability: buildAvailability(latestUsPayroll && prevUsPayroll ? "real_proxy" : "placeholder", payrollMonthlyChange !== null ? `${Math.round(payrollMonthlyChange)}k` : "N/A"),
      },
    ],
    growthData: [
      {
        region: "US",
        indicator: "Real GDP QoQ",
        value: formatPercent(gdpQuarterlyChange, 2) || "N/A",
        period: latestUsGdp ? monthLabel(latestUsGdp.date) : "N/A",
        status: gdpQuarterlyChange === null ? "待补数据" : gdpQuarterlyChange >= 0.7 ? "增长偏强" : gdpQuarterlyChange >= 0 ? "增长温和" : "增长走弱",
        availability: buildAvailability(latestUsGdp && prevUsGdp ? "real_proxy" : "placeholder", formatPercent(gdpQuarterlyChange, 2) || "N/A"),
      },
    ],
    meta: {
      generatedAt: new Date().toISOString(),
      cache: "miss",
      lastError: null,
      sourceStatus,
      notes: [
        "Fed balance sheet sourced from FRED when available.",
        `US CPI, China CPI proxy, Euro Area CPI, Fed Funds, ECB key rates, US unemployment, payroll proxy and real GDP now attempt FRED sources when available; PBOC balance sheet and PBOC rate support configured remote URLs or local JSON files (pboc_balance_sheet.json / pboc_lpr.json) and otherwise fall back to display placeholders as of ${today}.`,
      ],
    }
  }
  payload.meta.availabilitySummary = summarizeAvailability(payload)
  macroSummaryCache.data = payload
  macroSummaryCache.generatedAt = Date.now()
  macroSummaryCache.lastError = null
  macroSummaryCache.lastSuccessAt = macroSummaryCache.generatedAt
  macroSummaryCache.stats = {
    sourceStatus,
    availabilitySummary: payload.meta.availabilitySummary,
  }
  res.json(payload)
  } catch {
    macroSummaryCache.lastError = "public_data_summary_failed"
    macroSummaryCache.lastFailureAt = Date.now()
    if (macroSummaryCache.data) {
      res.json({
        ...macroSummaryCache.data,
        meta: {
          ...(macroSummaryCache.data.meta || {}),
          cache: "stale_fallback",
          generatedAt: new Date(macroSummaryCache.generatedAt).toISOString(),
          lastError: macroSummaryCache.lastError,
        },
      })
      return
    }
    res.status(500).json({ error: "public_data_summary_failed" })
  }
})

export default router
