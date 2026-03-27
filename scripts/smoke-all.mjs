import fs from "node:fs/promises"

const BASE_URL = String(process.env.BASE_URL || "http://127.0.0.1:9802").replace(/\/$/, "")
const ROUNDS = Number.parseInt(String(process.env.ROUNDS || "5"), 10) || 5
const MODE = String(process.env.MODE || "all").trim().toLowerCase()
const PARALLEL_ROUNDS = Math.max(1, Math.min(16, Number.parseInt(String(process.env.PARALLEL_ROUNDS || "1"), 10) || 1))
const REQUEST_TIMEOUT_MS = Math.max(2000, Math.min(180000, Number.parseInt(String(process.env.REQUEST_TIMEOUT_MS || "15000"), 10) || 15000))
const PROFILE_OUTPUT = String(process.env.PROFILE_OUTPUT || "").trim()
const ENABLE_WARMUP = String(process.env.WARMUP || "1") !== "0"
const endpointStats = new Map()

function normalizePathForStats(path) {
  const qIdx = String(path || "").indexOf("?")
  const base = qIdx >= 0 ? String(path).slice(0, qIdx) : String(path || "")
  const query = qIdx >= 0 ? String(path).slice(qIdx) : ""
  const normalizedBase = base
    .replace(/\/strategy\/backtests\/bt_[^/]+/g, "/strategy/backtests/:id")
    .replace(/\/api\/analysis\/[^/]+/g, "/api/analysis/:id")
    .replace(/\/api\/library\/evidence\/[^/]+/g, "/api/library/evidence/:id")
    .replace(/\/api\/library\/indicators\/[^/]+/g, "/api/library/indicators/:id")
    .replace(/\/api\/library\/causal-hypotheses\/[^/]+/g, "/api/library/causal-hypotheses/:id")
  return `${normalizedBase}${query}`
}

function recordEndpointSample(method, path, status, ok, durationMs) {
  const key = `${String(method || "GET").toUpperCase()} ${normalizePathForStats(path)}`
  const hit = endpointStats.get(key) || {
    endpoint: key,
    count: 0,
    okCount: 0,
    failCount: 0,
    durations: [],
    maxMs: 0,
    minMs: Number.POSITIVE_INFINITY,
    statuses: Object.create(null),
  }
  hit.count += 1
  if (ok) hit.okCount += 1
  else hit.failCount += 1
  const safeDuration = Math.max(0, Number(durationMs) || 0)
  hit.durations.push(safeDuration)
  if (safeDuration > hit.maxMs) hit.maxMs = safeDuration
  if (safeDuration < hit.minMs) hit.minMs = safeDuration
  const statusKey = String(Number(status) || 0)
  hit.statuses[statusKey] = (hit.statuses[statusKey] || 0) + 1
  endpointStats.set(key, hit)
}

function percentileFromSorted(arr, p) {
  if (!Array.isArray(arr) || arr.length === 0) return 0
  if (arr.length === 1) return arr[0]
  const clampedP = Math.max(0, Math.min(1, Number(p) || 0))
  const idx = (arr.length - 1) * clampedP
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return arr[lo]
  const weight = idx - lo
  return arr[lo] * (1 - weight) + arr[hi] * weight
}

function summarizeEndpointStats() {
  const items = []
  for (const stat of endpointStats.values()) {
    const sorted = stat.durations.slice().sort((a, b) => a - b)
    const sum = sorted.reduce((s, x) => s + x, 0)
    const avg = sorted.length ? sum / sorted.length : 0
    items.push({
      endpoint: stat.endpoint,
      count: stat.count,
      okCount: stat.okCount,
      failCount: stat.failCount,
      failRate: stat.count ? Number((stat.failCount / stat.count).toFixed(4)) : 0,
      minMs: stat.minMs === Number.POSITIVE_INFINITY ? 0 : Number(stat.minMs.toFixed(2)),
      avgMs: Number(avg.toFixed(2)),
      p50Ms: Number(percentileFromSorted(sorted, 0.5).toFixed(2)),
      p90Ms: Number(percentileFromSorted(sorted, 0.9).toFixed(2)),
      p95Ms: Number(percentileFromSorted(sorted, 0.95).toFixed(2)),
      p99Ms: Number(percentileFromSorted(sorted, 0.99).toFixed(2)),
      maxMs: Number((stat.maxMs || 0).toFixed(2)),
      statuses: stat.statuses,
    })
  }
  const byP95 = items.slice().sort((a, b) => (b.p95Ms - a.p95Ms) || (b.avgMs - a.avgMs))
  const byFail = items.slice().filter((x) => x.failCount > 0).sort((a, b) => (b.failRate - a.failRate) || (b.failCount - a.failCount))
  return {
    endpointCount: items.length,
    hotspotsByP95: byP95.slice(0, 18),
    unstableEndpoints: byFail.slice(0, 12),
    all: items,
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function http(method, path, body, options = {}) {
  const track = options.track !== false
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const startedAt = Date.now()
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
    const out = { ok: response.ok, status: response.status, data, text }
    if (track) recordEndpointSample(method, path, response.status, response.ok, Date.now() - startedAt)
    return out
  } catch (error) {
    if (String(error?.name || "") === "AbortError") {
      const out = { ok: false, status: 599, data: { error: "request_timeout", path }, text: "request_timeout" }
      if (track) recordEndpointSample(method, path, 599, false, Date.now() - startedAt)
      return out
    }
    if (track) recordEndpointSample(method, path, 598, false, Date.now() - startedAt)
    throw error
  } finally {
    clearTimeout(timer)
  }
}

function assert(condition, message, extra = {}) {
  if (!condition) {
    const error = new Error(message)
    error.extra = extra
    throw error
  }
}

function pickMethodId(methodsPayload) {
  const methods = Array.isArray(methodsPayload?.methods) ? methodsPayload.methods : []
  const first = methods[0]
  assert(first?.id || first?.name, "analysis_methods_empty")
  return String(first.id || first.name)
}

function shouldRun(group) {
  if (MODE === "all") return true
  if (MODE === "core") return ["core", "market", "macro", "news", "opinion", "analysis", "extended"].includes(group)
  if (MODE === "write") return ["write", "analysis", "strategy"].includes(group)
  if (MODE === "market") return ["market", "macro", "opinion", "news", "extended"].includes(group)
  return group === MODE
}

async function runWarmup() {
  if (!ENABLE_WARMUP) return
  const targets = []
  if (shouldRun("macro")) targets.push(["GET", "/api/public-data/summary"])
  if (shouldRun("extended")) targets.push(["GET", "/api/v1/public-data-hub?limit=6"])
  if (shouldRun("market")) {
    targets.push(["GET", "/api/market/activity?limit=20&refresh_timeout_ms=1500"])
    targets.push(["GET", "/api/market/summary"])
    targets.push(["GET", "/api/market/depth?symbol=BTCUSDT"])
    targets.push(["GET", "/api/market/quotes?symbol=BTCUSDT"])
    targets.push(["GET", "/api/market/assets?limit=20"])
    targets.push(["POST", "/api/market/quotes", { names: ["BTC", "ETH", "纳斯达克"] }])
    targets.push(["GET", "/api/ashare/turnover"])
    targets.push(["GET", "/api/ashare/longhu"])
    targets.push(["GET", "/api/ashare/northbound"])
  }
  if (shouldRun("extended")) targets.push(["GET", "/api/source-onboarding/public-scan?limit=5&timeout_ms=1500&concurrency=5"])
  if (shouldRun("analysis")) {
    targets.push(["POST", "/api/validator/analyze", {
      text: "据说所有人都会买入 BTC，所以 BTC 一定上涨。",
      enable_backtest: true,
    }])
  }
  if (shouldRun("strategy")) {
    targets.push(["GET", "/strategy/backtests?tag=smoke&limit=10"])
    targets.push(["GET", "/strategy/backtests/stats?tag=smoke"])
  }
  if (shouldRun("opinion")) {
    targets.push(["GET", "/api/opinion/reports?limit=5"])
    targets.push(["GET", "/api/opinion/announcements?limit=5"])
    targets.push(["GET", "/api/opinion/calendar?limit=5"])
  }

  for (const [method, path, body] of targets) {
    try {
      await http(method, path, body, { track: false })
    } catch {}
  }

  if (shouldRun("analysis")) {
    try {
      const methods = await http("GET", "/api/causal/methods", undefined, { track: false })
      if (methods.ok) {
        const methodId = pickMethodId(methods.data)
        await http("POST", "/api/causal/analyze", {
          input: "美联储降息预期升温，风险资产偏强，BTC 量能回升。",
          inputType: "text",
          selectedMethods: [methodId],
          analysisContext: {
            informationSources: ["华尔街见闻", "金十数据"],
            marketConcepts: ["大面", "黄金坑"],
            technicalIndicators: ["量能", "全球指数"],
            participantRoles: ["交易者"],
          },
        }, { track: false })
      }
    } catch {}
  }
}

async function runRound(round) {
  const created = {
    evidenceId: null,
    indicatorId: null,
    hypothesisId: null,
    methodId: null,
    backtestId: null,
  }

  try {
    if (shouldRun("core")) {
      const health = await http("GET", "/api/health")
      assert(health.ok && health.data?.ok === true, "health_failed", health)

      const root = await http("GET", "/")
      assert(root.ok && /<html/i.test(String(root.text || "")), "frontend_html_failed", root)

      const systemStatus = await http("GET", "/api/system/status")
      assert(systemStatus.ok && systemStatus.data?.ok === true, "system_status_failed", systemStatus)

      const dataSources = await http("GET", "/api/data-sources")
      assert(dataSources.ok && Array.isArray(dataSources.data?.items), "data_sources_failed", dataSources)
      assert((dataSources.data?.items || []).length > 0, "data_sources_empty", dataSources.data)

      const dataSourceStatus = await http("GET", "/api/data-sources/status")
      assert(dataSourceStatus.ok && dataSourceStatus.data?.summary, "data_sources_status_failed", dataSourceStatus)
    }

    if (shouldRun("macro")) {
      const publicData = await http("GET", "/api/public-data/summary")
      assert(publicData.ok, "public_data_failed", publicData)
      assert(Array.isArray(publicData.data?.cpiData), "public_data_shape_invalid", publicData.data)
      assert(Array.isArray(publicData.data?.laborMarket), "labor_market_missing", publicData.data)
      assert(Array.isArray(publicData.data?.growthData), "growth_data_missing", publicData.data)
      assert(Number(publicData.data?.meta?.availabilitySummary?.total) >= 1, "public_data_availability_missing", publicData.data)
    }

    if (shouldRun("opinion")) {
      const opinionSummary = await http("GET", "/api/opinion/summary")
      assert(opinionSummary.ok, "opinion_summary_failed", opinionSummary)
      const opinionStream = await http("GET", "/api/opinion/stream?limit=10")
      assert(opinionStream.ok, "opinion_stream_failed", opinionStream)
      const opinionBehavior = await http("GET", "/api/opinion/behavior")
      assert(opinionBehavior.ok && Array.isArray(opinionBehavior.data?.items || opinionBehavior.data), "opinion_behavior_failed", opinionBehavior)
      const opinionReports = await http("GET", "/api/opinion/reports?limit=5")
      assert(opinionReports.ok, "opinion_reports_failed", opinionReports)
      const opinionAnnouncements = await http("GET", "/api/opinion/announcements?limit=5")
      assert(opinionAnnouncements.ok, "opinion_announcements_failed", opinionAnnouncements)
      const opinionCalendar = await http("GET", "/api/opinion/calendar?limit=5")
      assert(opinionCalendar.ok, "opinion_calendar_failed", opinionCalendar)
    }

    if (shouldRun("market")) {
      const marketCatalog = await http("GET", "/api/market/catalog")
      assert(marketCatalog.ok && Array.isArray(marketCatalog.data?.items), "market_catalog_failed", marketCatalog)
      const marketAssets = await http("GET", "/api/market/assets?limit=20")
      assert(marketAssets.ok && Array.isArray(marketAssets.data?.items), "market_assets_failed", marketAssets)
      const marketAssetsPost = await http("POST", "/api/market/quotes", { names: ["BTC", "ETH", "纳斯达克"] })
      assert(marketAssetsPost.ok && Array.isArray(marketAssetsPost.data?.items), "market_quotes_post_failed", marketAssetsPost)
      const marketActivity = await http("GET", "/api/market/activity?limit=20&refresh_timeout_ms=1500")
      assert(marketActivity.ok && marketActivity.data?.meta, "market_activity_failed", marketActivity)

      const marketSummary = await http("GET", "/api/market/summary")
      assert(marketSummary.ok, "market_summary_failed", marketSummary)
      const marketResolve = await http("GET", "/api/market/resolve?q=BTC")
      assert(marketResolve.ok, "market_resolve_failed", marketResolve)
      const marketKline = await http("GET", "/api/market/kline?symbol=BTCUSDT&timeframe=1d&limit=30")
      assert(marketKline.ok && Array.isArray(marketKline.data?.data), "market_kline_failed", marketKline)
      const marketQuotes = await http("GET", "/api/market/quotes?symbol=BTCUSDT")
      assert(marketQuotes.ok, "market_quotes_failed", marketQuotes)
      const marketIndicators = await http("GET", "/api/market/indicators?symbol=BTCUSDT&timeframe=1d")
      assert(marketIndicators.ok, "market_indicators_failed", marketIndicators)
      const marketDepth = await http("GET", "/api/market/depth?symbol=BTCUSDT")
      assert(marketDepth.ok, "market_depth_failed", marketDepth)
    }

    if (shouldRun("market")) {
      const ashareTurnover = await http("GET", "/api/ashare/turnover")
      assert(ashareTurnover.ok, "ashare_turnover_failed", ashareTurnover)
      const ashareLonghu = await http("GET", "/api/ashare/longhu")
      assert(ashareLonghu.ok, "ashare_longhu_failed", ashareLonghu)
      const ashareNorthbound = await http("GET", "/api/ashare/northbound")
      assert(ashareNorthbound.ok, "ashare_northbound_failed", ashareNorthbound)
    }

    if (shouldRun("news")) {
      const news = await http("GET", "/api/news?limit=10")
      assert(news.ok, "news_failed", news)
      const newsLatest = await http("GET", "/api/news/latest")
      assert(newsLatest.ok, "news_latest_failed", newsLatest)
      const newsAnalyze = await http("POST", "/api/news/analyze", { title: "美联储降息预期升温，BTC短线走强。" })
      assert(newsAnalyze.ok, "news_analyze_failed", newsAnalyze)
      const okxFuture = await http("GET", "/api/okx/future-events?limit=10")
      assert(okxFuture.ok && Array.isArray(okxFuture.data?.items), "okx_future_failed", okxFuture)
      const coinglassSummary = await http("GET", "/api/coinglass/summary")
      assert(coinglassSummary.ok, "coinglass_summary_failed", coinglassSummary)
    }

    if (shouldRun("analysis")) {
      const methods = await http("GET", "/api/causal/methods")
      assert(methods.ok, "causal_methods_failed", methods)
      const methodId = pickMethodId(methods.data)

      const causalAnalyze = await http("POST", "/api/causal/analyze", {
        input: "美联储降息预期升温，风险资产偏强，BTC 量能回升。",
        inputType: "text",
        selectedMethods: [methodId],
        analysisContext: {
          informationSources: ["华尔街见闻", "金十数据"],
          marketConcepts: ["大面", "黄金坑"],
          technicalIndicators: ["量能", "全球指数"],
          participantRoles: ["交易者"],
        },
      })
      assert(causalAnalyze.ok && causalAnalyze.data?.result, "causal_analyze_failed", causalAnalyze)

      const causalVerify = await http("POST", "/api/causal/verify", {
        cause: "CPI回落",
        logic: "通胀压力减弱带来降息预期升温，风险偏好提升",
        effect: "BTC",
      })
      assert(causalVerify.ok && causalVerify.data?.verdict, "causal_verify_failed", causalVerify)

      const causalDiscover = await http("POST", "/api/causal/discover", {
        asset: "BTC",
        persona: "macro",
      })
      assert(causalDiscover.ok && Array.isArray(causalDiscover.data?.discovery), "causal_discover_failed", causalDiscover)

      const validator = await http("POST", "/api/validator/analyze", {
        text: "据说所有人都会买入 BTC，所以 BTC 一定上涨。",
        enable_backtest: true,
      })
      assert(validator.ok && validator.data?.fact && validator.data?.bias, "validator_failed", validator)

      const verifyRun = await http("POST", "/api/verify/run", {
        items: [
          { type: "indicator", asset: "BTC", text: "RSI超卖后反弹", indicator: "RSI超卖(<30)" },
          { type: "event", asset: "BTC", text: "CPI回落利好BTC", ts: Date.now() - 86400000 * 30, direction: 1, stance: "bullish" },
        ],
      })
      assert(verifyRun.ok && verifyRun.data?.runId, "verify_run_failed", verifyRun)

      const verifyReport = await http("POST", "/api/verify/report", { runId: verifyRun.data.runId })
      assert(verifyReport.ok && verifyReport.data?.summary, "verify_report_failed", verifyReport)
    }

    if (shouldRun("strategy")) {
      const macroEvaluate = await http("POST", "/api/strategy/macro/evaluate", {
        factors: [
          { id: "cpi", name: "CPI", dim: "inflation", value: -0.3, weight: 1 },
          { id: "payroll", name: "非农就业", dim: "growth", value: 0.4, weight: 1 },
        ],
      })
      assert(macroEvaluate.ok && macroEvaluate.data?.ok, "macro_evaluate_failed", macroEvaluate)

      const backtest = await http("POST", "/api/strategy/backtest", {
        symbol: "BTCUSDT",
        timeframe: "1d",
        label: `smoke-round-${round}`,
        notes: "smoke test",
        tags: ["smoke", `round-${round}`],
        save: true,
        strategy: {
          name: `Smoke Strategy ${round}`,
          exchange: "binance",
          groupLogic: "AND",
          conditionGroups: [
            {
              id: `g_smoke_${round}`,
              logic: "AND",
              conditions: [{ id: `c_smoke_${round}`, type: "indicator", value: "RSI超卖(<30)", operator: ">", threshold: "" }],
            },
          ],
          takeProfit: 8,
          stopLoss: 4,
          trailingStop: false,
          trailingStopPct: 2,
          positionMethod: "fixed",
          positionValue: 1000,
          maxPositions: 3,
          targetAssets: ["BTC"],
        },
      })
      assert(backtest.ok && backtest.data?.backtestId, "strategy_backtest_failed", backtest)
      created.backtestId = String(backtest.data.backtestId)

      const backtestAb = await http("POST", "/api/strategy/backtest/ab", {
        symbol: "BTCUSDT",
        timeframe: "1d",
        strategy: {
          name: `Smoke AB ${round}`,
          exchange: "binance",
          groupLogic: "AND",
          conditionGroups: [
            {
              id: `g_ab_${round}`,
              logic: "AND",
              conditions: [{ id: `c_ab_${round}`, type: "indicator", value: "MA多头排列", operator: ">", threshold: "" }],
            },
          ],
          takeProfit: 8,
          stopLoss: 4,
          trailingStop: true,
          trailingStopPct: 2,
          positionMethod: "fixed",
          positionValue: 1000,
          maxPositions: 3,
          targetAssets: ["BTC"],
        },
      })
      assert(backtestAb.ok && ["adaptive_better", "baseline_better", "similar"].includes(String(backtestAb.data?.verdict || "")), "strategy_backtest_ab_failed", backtestAb)

      const backtests = await http("GET", `/strategy/backtests?tag=smoke`)
      assert(backtests.ok && Array.isArray(backtests.data?.items), "strategy_backtests_failed", backtests)
      const backtestStats = await http("GET", `/strategy/backtests/stats?tag=smoke`)
      assert(backtestStats.ok && backtestStats.data?.stats, "strategy_backtests_stats_failed", backtestStats)
      const backtestDetail = await http("GET", `/strategy/backtests/${created.backtestId}`)
      assert(backtestDetail.ok && backtestDetail.data?.id === created.backtestId, "strategy_backtest_detail_failed", backtestDetail)
      const backtestPatch = await http("PATCH", `/strategy/backtests/${created.backtestId}`, {
        label: `smoke-round-${round}-edited`,
        notes: "edited by smoke",
        tags: ["smoke", "edited"],
      })
      assert(backtestPatch.ok, "strategy_backtest_patch_failed", backtestPatch)
    }

    if (shouldRun("write")) {
      const evidence = await http("POST", "/api/library/evidence", {
        type: "text",
        title: `Smoke Evidence ${round}`,
        text: "CPI 回落，BTC 风险偏好改善。",
        metadata: { round, source: "smoke" },
      })
      assert(evidence.ok && evidence.data?.id, "library_evidence_create_failed", evidence)
      created.evidenceId = String(evidence.data.id)

      const evidenceList = await http("GET", "/api/library/evidence?metadata_q=smoke&limit=20")
      assert(evidenceList.ok && Array.isArray(evidenceList.data?.items), "library_evidence_list_failed", evidenceList)
      const evidenceDetail = await http("GET", `/api/library/evidence/${created.evidenceId}`)
      assert(evidenceDetail.ok && evidenceDetail.data?.item?.id === created.evidenceId, "library_evidence_detail_failed", evidenceDetail)
      const evidenceUpdate = await http("PUT", `/api/library/evidence/${created.evidenceId}`, {
        title: `Smoke Evidence ${round} Updated`,
        metadata: { round, source: "smoke", updated: true },
      })
      assert(evidenceUpdate.ok, "library_evidence_update_failed", evidenceUpdate)

      const indicator = await http("POST", "/api/library/indicators", {
        name: `Smoke Indicator ${round} ${Date.now()}`,
        category: "smoke",
        description: "smoke indicator",
        params: { length: 14 },
      })
      assert(indicator.ok && indicator.data?.id, "library_indicator_create_failed", indicator)
      created.indicatorId = String(indicator.data.id)
      const indicatorList = await http("GET", "/api/library/indicators?category=smoke&limit=20")
      assert(indicatorList.ok && Array.isArray(indicatorList.data?.items), "library_indicator_list_failed", indicatorList)

      const hypothesis = await http("POST", "/api/library/causal-hypotheses", {
        cause: "CPI回落",
        logic: "流动性预期改善",
        effect: "BTC",
        evidenceIds: [created.evidenceId],
        confidence: 0.76,
      })
      assert(hypothesis.ok && hypothesis.data?.id, "library_hypothesis_create_failed", hypothesis)
      created.hypothesisId = String(hypothesis.data.id)
      const hypothesisList = await http("GET", "/api/library/causal-hypotheses?q=BTC&limit=20")
      assert(hypothesisList.ok && Array.isArray(hypothesisList.data?.items), "library_hypothesis_list_failed", hypothesisList)

      const analysisCreate = await http("POST", "/api/analysis", {
        name: `Smoke Method ${round} ${Date.now()}`,
        category: "数据分析",
        description: "smoke method",
        steps: ["步骤1", "步骤2"],
        applicable_scenarios: ["烟测"],
        purpose: ["验证接口"],
      })
      assert(analysisCreate.ok && analysisCreate.data?.id, "analysis_create_failed", analysisCreate)
      created.methodId = String(analysisCreate.data.id)
      const analysisList = await http("GET", "/api/analysis?name_q=Smoke Method")
      assert(analysisList.ok && Array.isArray(analysisList.data?.methods), "analysis_list_failed", analysisList)
      const analysisDetail = await http("GET", `/api/analysis/${created.methodId}`)
      assert(analysisDetail.ok && analysisDetail.data?.method?.id === created.methodId, "analysis_detail_failed", analysisDetail)
      const analysisUpdate = await http("PUT", `/api/analysis/${created.methodId}`, {
        description: "updated smoke method",
        steps: ["步骤1", "步骤2", "步骤3"],
        applicable_scenarios: ["烟测", "回归"],
        purpose: ["验证接口", "复测"],
      })
      assert(analysisUpdate.ok, "analysis_update_failed", analysisUpdate)
    }

    if (shouldRun("extended")) {
      const checklist = await http("GET", "/api/source-onboarding/checklist")
      assert(checklist.ok && Array.isArray(checklist.data?.items), "onboarding_checklist_failed", checklist)
      const diagnostics = await http("GET", "/api/source-onboarding/diagnostics")
      assert(diagnostics.ok && diagnostics.data?.summary, "onboarding_diagnostics_failed", diagnostics)
      const apiList = await http("GET", "/api/source-onboarding/api-list")
      assert(apiList.ok && Array.isArray(apiList.data?.items), "onboarding_apilist_failed", apiList)
      const envTpl = await http("GET", "/api/source-onboarding/env-template")
      assert(envTpl.ok && typeof envTpl.text === "string" && envTpl.text.length >= 1, "onboarding_env_template_failed", envTpl)
      const workload = await http("GET", "/api/source-onboarding/workload-plan")
      assert(workload.ok && workload.data?.summary, "onboarding_workload_failed", workload)
      const publicScan = await http("GET", "/api/source-onboarding/public-scan?limit=5&timeout_ms=1500&concurrency=5")
      assert(publicScan.ok && Array.isArray(publicScan.data?.items), "onboarding_public_scan_failed", publicScan)
      const fixTemplate = await http("GET", "/api/source-onboarding/fix-template?limit=5")
      assert(fixTemplate.ok && fixTemplate.data?.templates, "onboarding_fix_template_failed", fixTemplate)

      const logicMap = await http("GET", "/api/developer/logic-map")
      assert(logicMap.ok && logicMap.data?.summary, "developer_logic_map_failed", logicMap)
      const infoSources = await http("GET", "/api/info/sources")
      assert(infoSources.ok && Array.isArray(infoSources.data?.items), "info_sources_failed", infoSources)
      const glossary = await http("GET", "/api/info/glossary")
      assert(glossary.ok && Array.isArray(glossary.data?.items), "info_glossary_failed", glossary)

      const hub = await http("GET", "/api/v1/public-data-hub?limit=6")
      assert(hub.ok && hub.data?.meta, "public_data_hub_failed", hub)
      const liteFactors = await http("GET", "/api/v1/factors/lite?asset=BTC&limit=10")
      assert(liteFactors.ok && Array.isArray(liteFactors.data?.items), "factors_lite_failed", liteFactors)
      const eventsQuery = await http("GET", "/api/v1/events/query?asset=BTC&limit=10")
      assert(eventsQuery.ok && Array.isArray(eventsQuery.data?.items), "events_query_failed", eventsQuery)
      const factorsQuery = await http("GET", "/api/v1/factors/query?asset=BTC&limit=10")
      assert(factorsQuery.ok && Array.isArray(factorsQuery.data?.items), "factors_query_failed", factorsQuery)
      const cmc = await http("GET", "/api/cmc/overview")
      assert(cmc.ok && Number.isFinite(Number(cmc.data?.fearGreedIndex)), "cmc_overview_failed", cmc)
    }

    return { round, ok: true }
  } finally {
    const cleanupOps = [
      created.methodId ? http("DELETE", `/api/analysis/${created.methodId}`) : null,
      created.hypothesisId ? http("DELETE", `/api/library/causal-hypotheses/${created.hypothesisId}`) : null,
      created.indicatorId ? http("DELETE", `/api/library/indicators/${created.indicatorId}`) : null,
      created.evidenceId ? http("DELETE", `/api/library/evidence/${created.evidenceId}`) : null,
      created.backtestId ? http("DELETE", `/strategy/backtests/${created.backtestId}`) : null,
    ].filter(Boolean)
    await Promise.allSettled(cleanupOps)
  }
}

async function main() {
  const startedAt = Date.now()
  const results = []
  await runWarmup()
  if (PARALLEL_ROUNDS <= 1) {
    for (let round = 1; round <= ROUNDS; round++) {
      const roundStartedAt = Date.now()
      try {
        await runRound(round)
        results.push({ round, ok: true, durationMs: Date.now() - roundStartedAt })
        process.stdout.write(`round ${round}: ok (${Date.now() - roundStartedAt}ms)\n`)
      } catch (error) {
        const out = {
          round,
          ok: false,
          durationMs: Date.now() - roundStartedAt,
          error: String(error?.message || error),
          extra: error?.extra || null,
        }
        results.push(out)
        process.stdout.write(`round ${round}: failed -> ${out.error}\n`)
        if (out.extra) process.stdout.write(`${JSON.stringify(out.extra, null, 2)}\n`)
        break
      }
      await sleep(150)
    }
  } else {
    let nextRound = 1
    let failed = false
    const workers = Array.from({ length: Math.min(PARALLEL_ROUNDS, ROUNDS) }, async () => {
      while (true) {
        if (failed) return
        const round = nextRound++
        if (round > ROUNDS) return
        const roundStartedAt = Date.now()
        try {
          await runRound(round)
          const out = { round, ok: true, durationMs: Date.now() - roundStartedAt }
          results.push(out)
          process.stdout.write(`round ${round}: ok (${out.durationMs}ms)\n`)
        } catch (error) {
          const out = {
            round,
            ok: false,
            durationMs: Date.now() - roundStartedAt,
            error: String(error?.message || error),
            extra: error?.extra || null,
          }
          results.push(out)
          failed = true
          process.stdout.write(`round ${round}: failed -> ${out.error}\n`)
          if (out.extra) process.stdout.write(`${JSON.stringify(out.extra, null, 2)}\n`)
          return
        }
        await sleep(50)
      }
    })
    await Promise.all(workers)
    results.sort((a, b) => a.round - b.round)
  }

  const failed = results.find((item) => !item.ok)
  const summary = {
    baseUrl: BASE_URL,
    mode: MODE,
    parallelRounds: PARALLEL_ROUNDS,
    requestTimeoutMs: REQUEST_TIMEOUT_MS,
    roundsRequested: ROUNDS,
    roundsCompleted: results.filter((item) => item.ok).length,
    ok: !failed && results.length === ROUNDS,
    durationMs: Date.now() - startedAt,
    profile: summarizeEndpointStats(),
    results,
  }
  if (PROFILE_OUTPUT) {
    try {
      await fs.writeFile(PROFILE_OUTPUT, `${JSON.stringify(summary, null, 2)}\n`, "utf8")
      process.stdout.write(`profile_written: ${PROFILE_OUTPUT}\n`)
    } catch (error) {
      process.stdout.write(`profile_write_failed: ${String(error?.message || error)}\n`)
    }
  }
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
  if (failed || results.length !== ROUNDS) process.exit(1)
}

main().catch((error) => {
  process.stderr.write(`${String(error?.stack || error)}\n`)
  process.exit(1)
})
