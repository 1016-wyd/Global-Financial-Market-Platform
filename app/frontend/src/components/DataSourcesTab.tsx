import { useEffect, useMemo, useState } from "react"
import { ExternalLink, Clock, Radio, ChevronDown, ChevronRight, TrendingUp, TrendingDown, Search, Filter, Zap, Globe, BarChart3, Activity } from "lucide-react"
import { cmcMarketOverview } from "../data/market-data"

interface DataSourceItem {
  id: string
  name: string
  nameEn?: string
  category: string
  categoryLabel?: string
  group?: string
  status: string
  access?: string
  updateFreq?: string
  reliability?: number
  url?: string | null
  icon?: string
  color?: string
  description?: string
  coverage?: string[]
  apiPaths?: string[]
  from?: string
}

interface DataSourcePayload {
  items: DataSourceItem[]
  summary?: {
    total?: number
    configured?: number
    builtin?: number
    catalogOnly?: number
    withApiPaths?: number
  }
}

interface DataSourceStatusPayload {
  items?: {
    sourceChecklist?: {
      loaded?: boolean
      total?: number
      enabled?: number
      enabledPass?: number
      enabledFailed?: number
    }
  }
  summary?: {
    totalCatalogSources?: number
    configuredSources?: number
    builtinSources?: number
    catalogOnlySources?: number
  }
}

interface ExecutionPlanItem {
  priority: "P0" | "P1" | "P2" | string
  sourceId: string
  sourceName: string
  modules: string[]
  registration: string
  cost: string
  currentStatus: string
  estimateDays: number
  owner: string
  acceptance: string
}

interface ExecutionPlanPayload {
  generatedAt?: string
  items: ExecutionPlanItem[]
  summary?: {
    total?: number
    byPriority?: Record<string, number>
    estimateDaysTotal?: number
  }
}

interface LogicMapAlgorithm {
  name: string
  type: string
  input: string
  output: string
  logicFlow: string[]
  optimizationIdeas: string[]
}

interface LogicMapFunction {
  name: string
  api?: string
  description: string
  hotPath?: boolean
}

interface LogicMapModule {
  id: string
  name: string
  goal: string
  bigFunctions: LogicMapFunction[]
  smallFunctions: LogicMapFunction[]
  algorithms: LogicMapAlgorithm[]
}

interface LogicMapPayload {
  generatedAt?: string
  summary?: {
    moduleCount?: number
    bigFunctionCount?: number
    smallFunctionCount?: number
    algorithmCount?: number
  }
  modules: LogicMapModule[]
}

interface FlashNewsItem {
  id: string
  title: string
  src: string
  time: string
  tag?: string
  impact?: string
  region?: string
  link?: string
}

interface CmcOverview {
  totalMarketCap: number
  totalVolume24h: number
  btcDominance: number
  ethDominance: number
  totalCryptos: number
  totalExchanges: number
  fearGreedIndex: number
  fearGreedLabel: string
  topGainers: Array<{ name: string; symbol: string; change24h: number; price: number }>
  topLosers: Array<{ name: string; symbol: string; change24h: number; price: number }>
  meta?: {
    sourceStatus?: string
    configured?: boolean
  }
}

export default function DataSourcesTab() {
  const [activeTab, setActiveTab] = useState<"sources" | "flash" | "logic">("sources")
  return (
    <div className="animate-fade-in-up">
      <div className="mb-4 inline-flex items-center gap-1 bg-[var(--finstar-panel)] p-1 rounded-2xl border border-[color:var(--finstar-border-soft)]">
        <button
          onClick={() => setActiveTab("sources")}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
            activeTab === "sources" ? "bg-indigo-500 text-white shadow-lg" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          信息源总览
        </button>
        <button
          onClick={() => setActiveTab("flash")}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
            activeTab === "flash" ? "bg-indigo-500 text-white shadow-lg" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          快讯流
        </button>
        <button
          onClick={() => setActiveTab("logic")}
          className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
            activeTab === "logic" ? "bg-indigo-500 text-white shadow-lg" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          功能算法
        </button>
      </div>
      {activeTab === "sources" && <SourcesOverview />}
      {activeTab === "flash" && <FlashNewsSection />}
      {activeTab === "logic" && <LogicMapSection />}
    </div>
  )
}

// ==================== Sources Overview ====================
function SourcesOverview() {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [catFilter, setCatFilter] = useState("all")
  const [sources, setSources] = useState<DataSourceItem[]>([])
  const [statusSummary, setStatusSummary] = useState<DataSourceStatusPayload | null>(null)
  const [cmcOverviewState, setCmcOverviewState] = useState<CmcOverview>(cmcMarketOverview)
  const [executionPlan, setExecutionPlan] = useState<ExecutionPlanPayload | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const [sourcesResponse, statusResponse, executionPlanResponse] = await Promise.all([
          fetch("/api/data-sources"),
          fetch("/api/data-sources/status"),
          fetch("/api/source-onboarding/execution-plan"),
        ])
        if (sourcesResponse.ok) {
          const data: DataSourcePayload = await sourcesResponse.json()
          if (!cancelled) setSources(Array.isArray(data?.items) ? data.items : [])
        }
        if (statusResponse.ok) {
          const data: DataSourceStatusPayload = await statusResponse.json()
          if (!cancelled) setStatusSummary(data)
        }
        if (executionPlanResponse.ok) {
          const data: ExecutionPlanPayload = await executionPlanResponse.json()
          if (!cancelled) setExecutionPlan(data)
        }
        const cmcResponse = await fetch("/api/cmc/overview")
        if (cmcResponse.ok) {
          const data: CmcOverview = await cmcResponse.json()
          if (!cancelled) setCmcOverviewState(data)
        }
      } catch {}
    }
    load()
    return () => { cancelled = true }
  }, [])

  const filtered = useMemo(() => {
    if (catFilter === "all") return sources
    return sources.filter((s) => s.category === catFilter)
  }, [catFilter, sources])

  const catFilters = [
    { value: "all", label: "全部", count: sources.length },
    { value: "crypto", label: "🪙 加密数据", count: sources.filter((s) => s.category === "crypto").length },
    { value: "macro", label: "🏛️ 宏观财经", count: sources.filter((s) => s.category === "macro").length },
    { value: "news", label: "📰 新闻媒体", count: sources.filter((s) => s.category === "news").length },
    { value: "exchange", label: "🏦 交易所", count: sources.filter((s) => s.category === "exchange").length },
    { value: "policy", label: "📜 政策监管", count: sources.filter((s) => s.category === "policy").length },
    { value: "research", label: "📚 研报终端", count: sources.filter((s) => s.category === "research").length },
  ]

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-500/10">
        <div className="absolute inset-0 bg-gradient-to-r from-indigo-500/[0.06] via-purple-500/[0.04] to-cyan-500/[0.06]" />
        <div className="relative flex items-center gap-4 p-5 sm:p-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-[0_4px_20px_rgba(99,102,241,0.25)] shrink-0">
            <Globe className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-bold mb-1">优质信息来源聚合中心</h2>
            <p className="text-[12px] text-slate-400">
              这里改成直接读取后端数据源目录与状态，不再依赖前端静态清单。当前收录 {sources.length} 个来源。
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-3">
            <div className="text-center">
              <div className="text-lg font-black text-green-400">{sources.filter((s) => s.status === "online" || s.status === "configured").length}</div>
              <div className="text-[9px] text-slate-500 font-medium">可用源</div>
            </div>
            <div className="w-px h-8 bg-white/[0.06]" />
            <div className="text-center">
              <div className="text-lg font-black text-indigo-400">{sources.length}</div>
              <div className="text-[9px] text-slate-500 font-medium">总数据源</div>
            </div>
          </div>
        </div>
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-lg">🧩</span>
          <h3 className="text-sm font-bold">后端数据接口</h3>
          <span className="text-[9px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/15 font-bold">PROXY</span>
        </div>
        {statusSummary?.summary ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 text-[10px] font-bold">
            <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
              <div className="text-slate-500">已配置</div>
              <div className="mt-1 text-emerald-400 text-lg">{statusSummary.summary.configuredSources ?? 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
              <div className="text-slate-500">内建可用</div>
              <div className="mt-1 text-indigo-300 text-lg">{statusSummary.summary.builtinSources ?? 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
              <div className="text-slate-500">目录项</div>
              <div className="mt-1 text-amber-400 text-lg">{statusSummary.summary.catalogOnlySources ?? 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
              <div className="text-slate-500">检查表通过</div>
              <div className="mt-1 text-cyan-300 text-lg">{statusSummary.items?.sourceChecklist?.enabledPass ?? 0}</div>
            </div>
          </div>
        ) : null}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
          <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
            <div className="text-[10px] text-slate-500 font-semibold mb-1">OpenBB</div>
            <div className="text-slate-400 break-all">/api/openbb/*</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
            <div className="text-[10px] text-slate-500 font-semibold mb-1">Coinglass</div>
            <div className="text-slate-400 break-all">/api/coinglass/proxy/*</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
            <div className="text-[10px] text-slate-500 font-semibold mb-1">CoinMarketCap</div>
            <div className="text-slate-400 break-all">/api/cmc/proxy/*</div>
          </div>
        </div>
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-lg">🧾</span>
          <h3 className="text-sm font-bold">本地/远程真实源接入提示</h3>
        </div>
        <div className="text-[11px] text-slate-400 leading-6">
          宏观层现在支持把 PBOC 数据接成真实源。可用两种方式：
          `PBOC_BALANCE_SHEET_URL / PBOC_LPR_URL` 指向远程 JSON，
          或在 `FINSCOPE_DATA_DIR` 下放 `pboc_balance_sheet.json`、`pboc_lpr.json`。
        </div>
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="text-lg">📋</span>
            <h3 className="text-sm font-bold">信息源接入执行清单（开发者后台）</h3>
          </div>
          <div className="text-[10px] text-slate-500">
            总项 {executionPlan?.summary?.total ?? 0} · 预计 {executionPlan?.summary?.estimateDaysTotal ?? 0} 人日
          </div>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[color:var(--finstar-border-soft)]">
          <table className="min-w-[980px] w-full text-[11px]">
            <thead className="bg-white/[0.03]">
              <tr className="text-slate-400">
                <th className="text-left px-3 py-2 font-semibold">优先级</th>
                <th className="text-left px-3 py-2 font-semibold">信息源</th>
                <th className="text-left px-3 py-2 font-semibold">模块覆盖</th>
                <th className="text-left px-3 py-2 font-semibold">注册/付费</th>
                <th className="text-left px-3 py-2 font-semibold">当前状态</th>
                <th className="text-left px-3 py-2 font-semibold">工时(人日)</th>
                <th className="text-left px-3 py-2 font-semibold">验收标准</th>
              </tr>
            </thead>
            <tbody>
              {(executionPlan?.items || []).map((item) => (
                <tr key={`${item.priority}_${item.sourceId}`} className="border-t border-white/[0.05] align-top">
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      item.priority === "P0" ? "bg-red-500/15 text-red-300" : item.priority === "P1" ? "bg-amber-500/15 text-amber-300" : "bg-slate-500/15 text-slate-300"
                    }`}>
                      {item.priority}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-200 font-semibold">{item.sourceName}</td>
                  <td className="px-3 py-2 text-slate-400">{(item.modules || []).join(" / ")}</td>
                  <td className="px-3 py-2 text-slate-400">{item.registration} · {item.cost}</td>
                  <td className="px-3 py-2 text-slate-400">{item.currentStatus}</td>
                  <td className="px-3 py-2 text-slate-300 tabular-nums">{item.estimateDays}</td>
                  <td className="px-3 py-2 text-slate-500">{item.acceptance}</td>
                </tr>
              ))}
              {(executionPlan?.items || []).length === 0 && (
                <tr>
                  <td className="px-3 py-4 text-slate-500" colSpan={7}>执行清单加载失败或暂无数据</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
        {catFilters.map((f) => (
          <button key={f.value} onClick={() => setCatFilter(f.value)} className={`px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all ${catFilter === f.value ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
            {f.label} ({f.count})
          </button>
        ))}
      </div>

      {/* CMC Market Overview Card */}
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <span className="text-lg">📊</span>
          <h3 className="text-sm font-bold">CoinMarketCap 市场概览</h3>
          <span className={`text-[9px] px-2 py-0.5 rounded-full border font-bold ${cmcOverviewState.meta?.sourceStatus === "real" ? "bg-blue-500/10 text-blue-400 border-blue-500/15" : "bg-amber-500/10 text-amber-400 border-amber-500/15"}`}>
            {cmcOverviewState.meta?.sourceStatus === "real" ? "LIVE" : "FALLBACK"}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          {[
            { label: "总市值", value: `$${(cmcOverviewState.totalMarketCap / 1e12).toFixed(2)}T`, color: "text-indigo-400" },
            { label: "24h交易量", value: `$${(cmcOverviewState.totalVolume24h / 1e9).toFixed(1)}B`, color: "text-cyan-400" },
            { label: "BTC市占率", value: `${cmcOverviewState.btcDominance}%`, color: "text-amber-400" },
            { label: "恐贪指数", value: `${cmcOverviewState.fearGreedIndex} ${cmcOverviewState.fearGreedLabel}`, color: cmcOverviewState.fearGreedIndex > 50 ? "text-green-400" : "text-red-400" },
          ].map((item) => (
            <div key={item.label} className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] text-center">
              <div className="text-[9px] text-slate-500 font-medium uppercase tracking-wider mb-1">{item.label}</div>
              <div className={`text-lg font-black tabular-nums ${item.color}`}>{item.value}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Top Gainers */}
          <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
            <div className="text-[10px] font-bold text-green-400 mb-2 flex items-center gap-1">
              <TrendingUp className="w-3 h-3" /> 24h涨幅榜
            </div>
            {cmcOverviewState.topGainers.map((g) => (
              <div key={g.symbol} className="flex items-center justify-between py-1.5 text-[11px] border-b border-white/[0.02] last:border-b-0">
                <span className="text-slate-300 font-medium">{g.symbol}</span>
                <span className="text-green-400 font-bold tabular-nums">+{g.change24h}%</span>
              </div>
            ))}
          </div>
          {/* Top Losers */}
          <div className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
            <div className="text-[10px] font-bold text-red-400 mb-2 flex items-center gap-1">
              <TrendingDown className="w-3 h-3" /> 24h跌幅榜
            </div>
            {cmcOverviewState.topLosers.map((l) => (
              <div key={l.symbol} className="flex items-center justify-between py-1.5 text-[11px] border-b border-white/[0.02] last:border-b-0">
                <span className="text-slate-300 font-medium">{l.symbol}</span>
                <span className="text-red-400 font-bold tabular-nums">{l.change24h}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Source Cards */}
      <div className="space-y-2">
        {filtered.map((source) => {
          const isExpanded = expandedId === source.id
          const catLabel = source.category === "crypto" ? "加密数据" : source.category === "macro" ? "宏观财经" : source.category === "news" ? "新闻媒体" : "交易所"
          return (
            <div key={source.id} className="glass-card relative rounded-2xl overflow-hidden">
              <div
                className="flex items-center gap-4 p-4 sm:p-5 cursor-pointer hover:bg-white/[0.02] transition-all"
                onClick={() => setExpandedId(isExpanded ? null : source.id)}
              >
                <div className="w-11 h-11 rounded-xl flex items-center justify-center text-2xl shrink-0" style={{ background: `${source.color}15`, border: `1px solid ${source.color}25` }}>
                  {source.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-[14px] font-bold">{source.name}</span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-500 font-medium">{source.categoryLabel || catLabel}</span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${source.status === "online" || source.status === "configured" ? "bg-green-500/10 text-green-400" : source.status === "catalog_only" ? "bg-slate-500/10 text-slate-400" : "bg-amber-500/10 text-amber-400"}`}>
                      {source.status === "online" ? "● 在线" : source.status === "configured" ? "● 已配置" : source.status === "catalog_only" ? "● 目录项" : "● 延迟"}
                    </span>
                    <span className="text-[9px] text-slate-600">{source.updateFreq}</span>
                    {source.access && <span className="text-[9px] text-slate-600 uppercase">{source.access}</span>}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{source.description}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <div className="hidden sm:flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className={`w-1.5 h-1.5 rounded-full ${i < (source.reliability || 0) ? "bg-indigo-400" : "bg-slate-700"}`} />
                      ))}
                    </div>
                  <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                </div>
              </div>

              {isExpanded && (
                <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-0 border-t border-white/[0.03] animate-fade-in-up">
                  <div className="mt-3 mb-3">
                    <span className="text-[10px] text-slate-600 block mb-2">数据类型覆盖</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(source.coverage || []).map((dt) => (
                        <span key={dt} className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-indigo-500/8 text-indigo-400 border border-indigo-500/10">
                          {dt}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {source.url ? (
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-500/[0.06] text-indigo-400 border border-indigo-500/10 hover:bg-indigo-500/12 transition-all"
                      >
                        <ExternalLink className="w-3 h-3" /> 访问 {source.nameEn || source.name}
                      </a>
                    ) : null}
                    {(source.apiPaths || []).map((apiPath) => (
                      <span key={apiPath} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-white/[0.03] text-slate-300 border border-white/[0.06]">
                        API {apiPath}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ==================== Flash News (多源快讯) ====================
function FlashNewsSection() {
  const [sourceFilter, setSourceFilter] = useState("all")
  const [catFilter, setCatFilter] = useState("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [flashItems, setFlashItems] = useState<FlashNewsItem[]>([])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const response = await fetch("/api/news?limit=80&refresh=1")
        if (!response.ok) return
        const data = await response.json()
        if (!cancelled) {
          setFlashItems(Array.isArray(data?.items) ? data.items : [])
        }
      } catch {}
    }
    load()
    const timer = window.setInterval(load, 60000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const sourceFilters = useMemo(() => {
    const counts: Record<string, number> = {}
    flashItems.forEach((n) => {
      const key = String(n.src || "unknown")
      counts[key] = (counts[key] || 0) + 1
    })
    return [
      { value: "all", label: "全部" },
      ...Object.keys(counts).sort().map((key) => ({ value: key, label: key })),
    ]
  }, [flashItems])

  const categoryFilters = useMemo(() => {
    const tags = new Set<string>()
    flashItems.forEach((n) => {
      if (n.tag) tags.add(String(n.tag))
    })
    return [
      { value: "all", label: "全部" },
      ...Array.from(tags).sort().map((tag) => ({ value: tag, label: tag })),
    ]
  }, [flashItems])

  const filtered = useMemo(() => {
    let list = [...flashItems]
    if (sourceFilter !== "all") list = list.filter((n) => n.src === sourceFilter)
    if (catFilter !== "all") list = list.filter((n) => n.tag === catFilter)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter((n) => String(n.title || "").toLowerCase().includes(q) || String(n.tag || "").toLowerCase().includes(q) || String(n.src || "").toLowerCase().includes(q))
    }
    return list
  }, [sourceFilter, catFilter, searchQuery, flashItems])

  const sourceCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    flashItems.forEach((n) => {
      const key = String(n.src || "unknown")
      counts[key] = (counts[key] || 0) + 1
    })
    return counts
  }, [flashItems])

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-cyan-500/10">
        <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/[0.06] via-blue-500/[0.04] to-purple-500/[0.06]" />
        <div className="relative flex items-center gap-4 p-5 sm:p-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-[0_4px_20px_rgba(6,182,212,0.25)] shrink-0">
            <Zap className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-bold mb-1 flex items-center gap-2">
              多源实时快讯聚合
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-500/10 text-green-400 border border-green-500/15">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                LIVE
              </span>
            </h2>
            <p className="text-[12px] text-slate-400">
              这里直接读取后端 `/api/news` 聚合结果，当前覆盖 {Object.keys(sourceCounts).length} 个真实新闻源
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
            <Radio className="w-3.5 h-3.5 text-green-500 animate-pulse" />
            {flashItems.length}条快讯
          </div>
        </div>
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        {/* Search */}
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索快讯内容、标签..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[12px] text-foreground placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all"
          />
        </div>

        {/* Source Filter */}
        <div className="flex gap-1.5 mb-2 overflow-x-auto scrollbar-hide">
          {sourceFilters.map((f) => (
            <button key={f.value} onClick={() => setSourceFilter(f.value)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${sourceFilter === f.value ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
              {f.label} {f.value !== "all" && sourceCounts[f.value] ? `(${sourceCounts[f.value]})` : f.value === "all" ? `(${flashItems.length})` : ""}
            </button>
          ))}
        </div>

        {/* Category Filter */}
        <div className="flex gap-1.5 mb-4 overflow-x-auto scrollbar-hide">
          {categoryFilters.map((f) => (
            <button key={f.value} onClick={() => setCatFilter(f.value)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${catFilter === f.value ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
              {f.label}
            </button>
          ))}
        </div>

        {/* News List */}
        <div className="space-y-1.5">
          {filtered.map((item) => (
            <div key={item.id} className="flex items-start gap-3 p-3.5 bg-[var(--finstar-panel)] rounded-xl hover:bg-white/[0.03] transition-all border border-[color:var(--finstar-border-soft)]">
              <div className="shrink-0 mt-0.5">
                <span
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-sm font-bold"
                  style={{ background: "rgba(99,102,241,0.12)", border: "1px solid rgba(99,102,241,0.2)" }}
                >
                  {String(item.src || "N").slice(0, 1)}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-300">
                    {item.src}
                  </span>
                  {(item.impact === "极高" || item.impact === "高") && (
                    <span className="text-[8px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 font-bold tracking-wider">重要</span>
                  )}
                  <span className="text-[10px] text-slate-600 tabular-nums">{item.time}</span>
                  {item.region ? <span className="text-[10px] text-slate-600">{item.region}</span> : null}
                </div>
                <div className={`text-[12px] leading-5 ${(item.impact === "极高" || item.impact === "高") ? "text-slate-200 font-medium" : "text-slate-400"}`}>
                  {item.title}
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {item.tag ? (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-white/[0.04] text-slate-500">
                      {item.tag}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="text-center py-10 text-slate-600 text-sm">暂无匹配的快讯</div>
          )}
        </div>

        <div className="mt-4 text-center text-[10px] text-slate-600">
          共 {filtered.length} / {flashItems.length} 条快讯
        </div>
      </div>
    </div>
  )
}

function LogicMapSection() {
  const [loading, setLoading] = useState(true)
  const [payload, setPayload] = useState<LogicMapPayload | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const r = await fetch("/api/developer/logic-map")
        if (!r.ok) throw new Error("http_error")
        const data: LogicMapPayload = await r.json()
        if (!cancelled) setPayload(data)
      } catch {
        if (!cancelled) setPayload(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  if (loading) return <div className="p-8 text-sm text-muted-foreground">正在加载功能算法地图...</div>
  if (!payload) return <div className="p-8 text-sm text-red-400">加载失败，请检查 `/api/developer/logic-map`。</div>

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-panel)] p-4">
        <div className="text-sm font-bold">功能算法总览（工程优化视图）</div>
        <div className="mt-1 text-xs text-muted-foreground">
          模块 {payload.summary?.moduleCount ?? 0} · 大功能 {payload.summary?.bigFunctionCount ?? 0} · 小功能 {payload.summary?.smallFunctionCount ?? 0} · 算法 {payload.summary?.algorithmCount ?? 0}
        </div>
      </div>

      <div className="space-y-2">
        {(payload.modules || []).map((module) => {
          const expanded = expandedId === module.id
          return (
            <div key={module.id} className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-panel)] overflow-hidden">
              <button
                className="w-full text-left p-4 hover:bg-white/[0.02] transition-all"
                onClick={() => setExpandedId(expanded ? null : module.id)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-foreground">{module.name}</div>
                    <div className="text-xs text-muted-foreground mt-1">{module.goal}</div>
                  </div>
                  {expanded ? <ChevronDown className="w-4 h-4 text-slate-500" /> : <ChevronRight className="w-4 h-4 text-slate-500" />}
                </div>
              </button>
              {expanded && (
                <div className="px-4 pb-4 pt-0 border-t border-white/[0.05] space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-indigo-300 mt-3 mb-2">大功能</div>
                    <div className="grid grid-cols-1 gap-2">
                      {(module.bigFunctions || []).map((fn) => (
                        <div key={fn.name} className="p-3 rounded-xl bg-black/10 border border-[color:var(--finstar-border-soft)]">
                          <div className="text-[12px] font-semibold text-slate-200">{fn.name}</div>
                          {fn.api ? <div className="text-[10px] text-indigo-300 mt-0.5">{fn.api}</div> : null}
                          <div className="text-[11px] text-slate-400 mt-1">{fn.description}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-amber-300 mb-2">小功能（可优化点）</div>
                    <div className="grid grid-cols-1 gap-2">
                      {(module.smallFunctions || []).map((fn) => (
                        <div key={fn.name} className="p-3 rounded-xl bg-black/10 border border-[color:var(--finstar-border-soft)]">
                          <div className="text-[12px] font-semibold text-slate-200">
                            {fn.name}
                            {fn.hotPath ? <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-300">hot path</span> : null}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1">{fn.description}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-emerald-300 mb-2">算法逻辑</div>
                    <div className="grid grid-cols-1 gap-2">
                      {(module.algorithms || []).map((alg) => (
                        <div key={alg.name} className="p-3 rounded-xl bg-black/10 border border-[color:var(--finstar-border-soft)]">
                          <div className="text-[12px] font-semibold text-slate-200">{alg.name}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5">{alg.type} · in: {alg.input} · out: {alg.output}</div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {(alg.logicFlow || []).map((step, idx) => (
                              <span key={`${alg.name}_flow_${idx}`} className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-200 text-[10px]">
                                {idx + 1}. {step}
                              </span>
                            ))}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {(alg.optimizationIdeas || []).map((idea, idx) => (
                              <span key={`${alg.name}_idea_${idx}`} className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 text-[10px]">
                                优化: {idea}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
