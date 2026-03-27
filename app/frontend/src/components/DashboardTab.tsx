import { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue, startTransition } from "react"
import { Bell, BellRing, Plus, Trash2, Play, Brain, ChevronDown, ChevronRight, X, Copy, Settings2, TrendingUp, TrendingDown, BarChart3, Target, Shield, Zap, Clock, Users, Search, Filter, Globe, ExternalLink, ArrowUp, ArrowDown, Puzzle, Radio } from "lucide-react"
import {
  getSentimentData, getCategorySentiment, getSentimentLabel,
  generateKlineData, type KlineBar,
  type MarketAsset,
  okxFutureEvents, type OKXFutureEvent,
  pastMarketEvents, type PastMarketEvent,
  participantBehaviors, participantRoleFilters, participantSentimentFilters, type ParticipantBehavior,
  publicOpinionPlatforms, type PublicOpinionItem,
  type AbnormalAlert, alertCategories,
  indiOptions, sentiOptions, exchangeOptions, causalFactorOptions,
  positionMethods, backtestPeriods,
  defaultCausals, indicatorNewElements,
  coinglassData,
  type AdvancedStrategy, type ConditionGroup, type StrategyCondition,
  type BacktestReport, runBacktestEngine,
} from "../data/market-data"
import { useI18n } from "../lib/i18n"

interface Props {
  activeTab: string
  alerts?: AbnormalAlert[]
  assets?: MarketAsset[]
}

type RemoteBacktestItem = {
  id: string
  symbol: string
  timeframe: string
  created_at: number
  updated_at?: number
  label?: string | null
  notes?: string
  tags?: string[]
  strategy?: AdvancedStrategy | null
  summary?: {
    totalReturn?: string
    winRate?: string
    maxDrawdown?: string
    tradeCount?: number
  } | null
}

type RemoteBacktestStats = {
  total: number
  averages?: {
    totalReturn?: number | null
    winRate?: number | null
    maxDrawdown?: number | null
    tradeCount?: number | null
  }
  bySymbol?: Array<{ key: string; count: number }>
  byTimeframe?: Array<{ key: string; count: number }>
  byTag?: Array<{ key: string; count: number }>
}

export default function DashboardTab({ activeTab, alerts = [], assets = [] }: Props) {
  return (
    <div className="animate-fade-in-up">
      {activeTab === "sentiment" && <SentimentSection alerts={alerts} />}
      {activeTab === "strategy" && <StrategySection />}
    </div>
  )
}

// ==================== SVG Gauge Component ====================
function SvgGauge({ value, size = "md", label, tip, align = "center" }: { value: number; size?: "lg" | "md"; label: string; tip: string; align?: "center" | "left" }) {
  const info = getSentimentLabel(value)
  const [displayVal, setDisplayVal] = useState(0)
  const uidRef = useRef(`g_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`)
  const radius = size === "lg" ? 70 : 55
  const strokeWidth = size === "lg" ? 10 : 8
  const needleLength = size === "lg" ? 58 : 44

  useEffect(() => {
    let startTime: number | null = null
    const end = value
    const duration = 1200
    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp
      const progress = Math.min((timestamp - startTime) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayVal(Math.round(eased * end))
      if (progress < 1) requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)
  }, [value])

  const needleAngle = -90 + (displayVal / 100) * 180
  const cx = size === "lg" ? 80 : 65
  const cy = size === "lg" ? 78 : 62
  const gid = uidRef.current

  return (
    <div className={`${align === "left" ? "text-left" : "text-center"} p-5 rounded-xl border border-[color:var(--finstar-border-soft)] hover:-translate-y-1 hover:shadow-lg transition-all bg-card/40`}>
      <div className="text-[10px] text-muted-foreground font-semibold uppercase tracking-widest mb-3">{label}</div>
      <svg width={cx * 2} height={cy + 10} viewBox={`0 0 ${cx * 2} ${cy + 10}`} className={align === "left" ? "" : "mx-auto"}>
        <defs>
          <linearGradient id={`${gid}-metal`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id={`${gid}-num`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#00A6FF" />
            <stop offset="55%" stopColor="#A78BFA" />
            <stop offset="100%" stopColor="#FFD36A" />
          </linearGradient>
          <radialGradient id={`${gid}-hub`} cx="50%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="45%" stopColor="#00A6FF" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.6" />
          </radialGradient>
        </defs>

        {(() => {
          const startAngle = Math.PI
          const endAngle = 2 * Math.PI
          const x1 = cx + radius * Math.cos(startAngle)
          const y1 = cy + radius * Math.sin(startAngle)
          const x2 = cx + radius * Math.cos(endAngle)
          const y2 = cy + radius * Math.sin(endAngle)
          return (
            <>
              <path
                d={`M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`}
                stroke={`url(#${gid}-metal)`}
                strokeWidth={strokeWidth + 2}
                fill="none"
                opacity={0.85}
                strokeLinecap="round"
              />
              <path
                d={`M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`}
                stroke="#ffffff"
                strokeWidth={1}
                fill="none"
                opacity={0.10}
                strokeLinecap="round"
              />
            </>
          )
        })()}

        {[
          { color: "#FF8C4A", start: 0, end: 0.2 },
          { color: "#FFD36A", start: 0.2, end: 0.4 },
          { color: "#A78BFA", start: 0.4, end: 0.6 },
          { color: "#00A6FF", start: 0.6, end: 0.8 },
          { color: "#0E2A66", start: 0.8, end: 1 },
        ].map((seg, i) => {
          const startAngle = Math.PI + seg.start * Math.PI
          const endAngle = Math.PI + seg.end * Math.PI
          const x1 = cx + radius * Math.cos(startAngle)
          const y1 = cy + radius * Math.sin(startAngle)
          const x2 = cx + radius * Math.cos(endAngle)
          const y2 = cy + radius * Math.sin(endAngle)
          return (
            <g key={i}>
              <path d={`M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`} stroke={seg.color} strokeWidth={strokeWidth} fill="none" opacity={0.55} strokeLinecap="round" style={{ filter: "drop-shadow(0 0 6px rgba(0,166,255,0.10))" }} />
              <path d={`M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`} stroke="#ffffff" strokeWidth={2} fill="none" opacity={0.07} strokeLinecap="round" />
            </g>
          )
        })}
        <line
          x1={cx}
          y1={cy}
          x2={cx + needleLength * Math.cos((needleAngle * Math.PI) / 180)}
          y2={cy + needleLength * Math.sin((needleAngle * Math.PI) / 180)}
          stroke="#ffffff"
          strokeWidth={2.2}
          strokeLinecap="round"
          style={{ filter: "drop-shadow(0 0 8px rgba(0,166,255,0.25)) drop-shadow(0 0 6px rgba(255,255,255,0.35))", transition: "all 1.2s cubic-bezier(0.25, 1, 0.5, 1)" }}
        />
        <circle cx={cx} cy={cy} r={6} fill={`url(#${gid}-hub)`} style={{ filter: "drop-shadow(0 0 10px rgba(0,166,255,0.22))" }} />
        <circle cx={cx} cy={cy} r={2.5} fill="#ffffff" opacity={0.9} />
      </svg>
      <div className="text-2xl font-black mt-2 mb-1 tabular-nums" style={{ background: `linear-gradient(135deg, #00A6FF, #A78BFA, #FFD36A)`, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
        {displayVal}
      </div>
      <div className="text-[11px] font-bold px-3 py-0.5 rounded-full inline-block mb-1" style={{ background: info.color, color: "#fff" }}>
        {info.tag}
      </div>
      <div className="text-[10px] text-slate-500 mt-1">{tip || info.tip}</div>
    </div>
  )
}

// ==================== Sentiment + Market Behavior Section ====================
function SentimentSection({ alerts }: { alerts: AbnormalAlert[] }) {
  const [sentimentList, setSentimentList] = useState(() => getSentimentData())
  const [behaviors, setBehaviors] = useState<ParticipantBehavior[]>(() => [...participantBehaviors])
  const catData = useMemo(() => {
    return sentimentList.slice(1).map((d: any) => ({
      key: String(d.key || ""),
      value: Number(d.value) || 0,
      label: String(d.label || ""),
      tip: String(d.tip || ""),
    })).filter((x) => x.key && x.label)
  }, [sentimentList])
  const [customCats, setCustomCats] = useState<string[]>(() => catData.map((c) => c.key))
  const [subTab, setSubTab] = useState<"gauge" | "behavior" | "opinion" | "abnormal">("gauge")
  const [roleFilter, setRoleFilter] = useState("全部")
  const [sentimentFilter, setSentimentFilter] = useState("全部")
  const [filterSeverity, setFilterSeverity] = useState("all")
  const [filterCategory, setFilterCategory] = useState("all")
  const [coinglassSummary, setCoinglassSummary] = useState(() => ({
    fundingRates: coinglassData.fundingRates,
    longShortRatio: coinglassData.longShortRatio,
    liquidations: coinglassData.liquidations,
  }))

  useEffect(() => {
    let mounted = true
    const loadOpinion = async () => {
      try {
        const r = await fetch("/api/opinion/summary")
        if (!r.ok) return
        const data = await r.json()
        if (!mounted) return
        if (data.sentiment) {
          const list = [
            { key: "total", value: data.sentiment.main, label: "综合情绪指数", tip: "全市场加权平均情绪" },
            ...(data.sentiment.categories || []).map((c: any) => ({
              key: c.key,
              value: c.value,
              label: c.label,
              tip: `基于 ${c.label} 的情绪反馈`
            }))
          ]
          setSentimentList(list)
        }
        if (Array.isArray(data.behaviors)) {
          setBehaviors(data.behaviors)
        }
      } catch {}
    }
    loadOpinion()
    const id = setInterval(loadOpinion, 60_000)
    return () => { mounted = false; clearInterval(id) }
  }, [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      try {
        const r = await fetch("/api/coinglass/summary")
        if (!r.ok) return
        const data = await r.json()
        if (!mounted) return
        if (data && Array.isArray(data.fundingRates) && Array.isArray(data.longShortRatio) && Array.isArray(data.liquidations)) {
          setCoinglassSummary({
            fundingRates: data.fundingRates,
            longShortRatio: data.longShortRatio,
            liquidations: data.liquidations,
          })
        }
      } catch {}
    }
    load()
    const id = setInterval(load, 60_000)
    return () => { mounted = false; clearInterval(id) }
  }, [])

  useEffect(() => {
    setCustomCats((prev) => {
      const next = prev.length ? Array.from(new Set([...prev, ...catData.map((c) => c.key)])) : catData.map((c) => c.key)
      return next.filter((k) => catData.some((c) => c.key === k))
    })
  }, [catData])

  const toggleCat = (key: string) => {
    setCustomCats((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])
  }

  const filteredBehaviors = useMemo(() => {
    let list = [...behaviors]
    if (roleFilter !== "全部") list = list.filter((b) => b.role === roleFilter)
    if (sentimentFilter !== "全部") list = list.filter((b) => b.sentiment === sentimentFilter)
    return list
  }, [behaviors, roleFilter, sentimentFilter])

  const filteredAlerts = useMemo(() => {
    let list = [...alerts]
    if (filterSeverity !== "all") list = list.filter((a) => a.severity === filterSeverity)
    if (filterCategory !== "all") list = list.filter((a) => a.alertCategory === filterCategory)
    return list
  }, [alerts, filterSeverity, filterCategory])

  const highCount = alerts.filter((a) => a.severity === "high").length
  const medCount = alerts.filter((a) => a.severity === "medium").length
  const lowCount = alerts.filter((a) => a.severity === "low").length

  const catCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    alerts.forEach((a) => { counts[a.alertCategory || "price"] = (counts[a.alertCategory || "price"] || 0) + 1 })
    return counts
  }, [alerts])

  const formatTime = (ts: number) => {
    const diff = Math.floor((Date.now() - ts) / 1000)
    if (diff < 60) return `${diff}秒前`
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`
    return `${Math.floor(diff / 3600)}小时前`
  }

  const categoryIcon: Record<string, string> = {
    price: "📊", volume: "📈", margin: "💰", funding: "💹", whale: "🐋",
    liquidation: "💥", openinterest: "📋", onchain: "⛓️", macro: "🏛️", supply: "📦",
  }

  const roleColor: Record<string, string> = {
    "庄家": "bg-purple-500/10 text-purple-400 border-purple-500/15",
    "机构": "bg-blue-500/10 text-blue-400 border-blue-500/15",
    "散户": "bg-amber-500/10 text-amber-400 border-amber-500/15",
    "做市商": "bg-cyan-500/10 text-cyan-400 border-cyan-500/15",
    "量化基金": "bg-indigo-500/10 text-indigo-400 border-indigo-500/15",
    "矿工": "bg-green-500/10 text-green-400 border-green-500/15",
  }

  const sentimentColor: Record<string, string> = {
    "看多": "text-green-400", "看空": "text-red-400", "中性": "text-slate-400",
    "恐慌": "text-orange-400", "贪婪": "text-yellow-400",
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-500/10">
        <div className="absolute inset-0 bg-gradient-to-r from-indigo-500/[0.06] via-cyan-500/[0.04] to-indigo-500/[0.06]" />
        <div className="relative flex items-center gap-4 p-5 sm:p-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-[0_4px_20px_rgba(99,102,241,0.25)] shrink-0">
            <Brain className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-bold mb-1">市场情绪与交易行为监控中心</h2>
            <p className="text-[12px] text-slate-400">综合庄家 · 机构 · 散户 · 做市商 · 量化基金 · 矿工等全角色行为心理监控</p>
          </div>
          <div className="hidden sm:flex items-center gap-3">
            <div className="text-center">
              <div className="text-lg font-black text-red-400">{highCount}</div>
              <div className="text-[9px] text-slate-500 font-medium">高危预警</div>
            </div>
            <div className="w-px h-8 bg-white/[0.06]" />
            <div className="text-center">
              <div className="text-lg font-black text-indigo-400">{participantBehaviors.length}</div>
              <div className="text-[9px] text-slate-500 font-medium">行为信号</div>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-tab navigation */}
      <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
        {[
          { id: "gauge" as const, label: "🎯 情绪仪表盘", desc: "恐贪指数" },
          { id: "behavior" as const, label: "👥 参与者行为", desc: "全角色监控" },
          { id: "opinion" as const, label: "💬 舆论监控", desc: "弹幕/热词" },
          { id: "abnormal" as const, label: "🚨 交易异常", desc: `${alerts.length}条预警` },
        ].map((t) => (
          <button key={t.id} onClick={() => setSubTab(t.id)} className={`flex-1 min-w-[100px] px-3 py-2.5 rounded-xl text-center transition-all ${subTab === t.id ? "bg-indigo-500/15 border border-indigo-500/25" : "bg-white/[0.02] border border-white/[0.05] hover:bg-white/[0.05]"}`}>
            <div className={`text-[12px] font-bold ${subTab === t.id ? "text-indigo-300" : "text-slate-400"}`}>{t.label}</div>
            <div className="text-[9px] text-slate-600 mt-0.5">{t.desc}</div>
          </button>
        ))}
      </div>

      {/* Gauge sub-tab */}
      {subTab === "gauge" && (
        <div className="space-y-4">
          <div className="glass-card relative rounded-2xl p-5 sm:p-6">
            <div className="flex items-start justify-between mb-5 gap-3 flex-wrap">
              <div>
                <h2 className="text-base font-bold">全市场情绪与热议观点总览</h2>
                <div className="text-[11px] text-slate-500 mt-1">左侧看情绪结构，右侧看当前热议话题与主流观点</div>
              </div>
              <span className="text-[10px] text-slate-600">仪表盘与舆情流整合展示</span>
            </div>

            <div className="rounded-[28px] border border-[color:var(--finstar-border-soft)] bg-card/20 p-4 sm:p-5">
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(460px,0.92fr),minmax(0,1.08fr)] gap-5 items-stretch">
                <div className="space-y-4 min-w-0 flex flex-col justify-center">
                  <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-card/35 p-4 sm:p-5">
                    <div className="text-[11px] text-slate-500 mb-3 text-center">综合情绪主仪表盘</div>
                    <div className="flex justify-center">
                      <SvgGauge value={sentimentList[0].value} size="lg" label={sentimentList[0].label} tip={sentimentList[0].tip} />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-card/25 p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-bold">情绪分布</h3>
                      <span className="text-[10px] text-slate-600">市场维度对比</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 justify-items-center">
                      {sentimentList.slice(1, 7).map((d) => (
                        <SvgGauge key={d.key} value={d.value} label={d.label} tip={d.tip} />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="min-w-0 h-full">
                  <OpinionBarragePanel />
                </div>
              </div>
            </div>
          </div>

          <div className="glass-card relative rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <span className="text-base">🔮</span>
                  Coinglass 补充指标摘要
                </h2>
                <span className="text-[10px] text-slate-600">资金费率 / 多空比 / 爆仓</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-card/40 border border-[color:var(--finstar-border-soft)]">
                  <div className="text-[10px] text-muted-foreground font-semibold mb-2">资金费率</div>
                  {coinglassSummary.fundingRates.slice(0, 3).map((fr, i) => {
                    const isHigh = Math.abs(fr.rate) > 0.01
                    const isPositive = fr.rate > 0
                    return (
                      <div key={i} className="flex items-center justify-between py-1 text-[11px] border-b border-[color:var(--finstar-border-soft)]/20 last:border-b-0">
                        <span className="text-muted-foreground">{fr.exchange} {fr.symbol}</span>
                        <span className={`tabular-nums font-bold ${isPositive ? "text-emerald-400" : "text-rose-400"}`}>
                          {isPositive ? "+" : ""}{(fr.rate * 100).toFixed(4)}%{isHigh ? "!" : ""}
                        </span>
                      </div>
                    )
                  })}
                </div>
                <div className="p-4 rounded-xl bg-card/40 border border-[color:var(--finstar-border-soft)]">
                  <div className="text-[10px] text-muted-foreground font-semibold mb-2">多空比</div>
                  {coinglassSummary.longShortRatio.slice(0, 3).map((ls) => (
                    <div key={ls.symbol} className="py-1.5 border-b border-[color:var(--finstar-border-soft)]/20 last:border-b-0">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="text-foreground/80 font-medium">{ls.symbol}</span>
                        <span className={`tabular-nums font-black ${ls.ratio > 1 ? "text-emerald-400" : ls.ratio < 1 ? "text-rose-400" : "text-muted-foreground"}`}>{ls.ratio.toFixed(2)}</span>
                      </div>
                      <div className="h-2 rounded-lg overflow-hidden flex bg-background/60">
                        <div className="h-full bg-emerald-500/35" style={{ width: `${ls.longPct}%` }} />
                        <div className="h-full bg-rose-500/35" style={{ width: `${ls.shortPct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="p-4 rounded-xl bg-card/40 border border-[color:var(--finstar-border-soft)]">
                  <div className="text-[10px] text-muted-foreground font-semibold mb-2">全网爆仓</div>
                  {coinglassSummary.liquidations.slice(0, 3).map((liq) => (
                    <div key={liq.period} className="py-1.5 border-b border-[color:var(--finstar-border-soft)]/20 last:border-b-0">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground">{liq.period}</span>
                        <span className="text-foreground font-black tabular-nums">${liq.total.toFixed(1)}M</span>
                      </div>
                      <div className="mt-1 h-2 rounded-lg overflow-hidden flex bg-background/60">
                        <div className="h-full bg-emerald-500/35" style={{ width: `${(liq.longLiq / liq.total) * 100}%` }} />
                        <div className="h-full bg-rose-500/35" style={{ width: `${(liq.shortLiq / liq.total) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
            </div>
          </div>

          <div className="glass-card relative rounded-2xl p-5 sm:p-6">
            <div className="flex items-start justify-between mb-4 flex-wrap gap-3">
              <h2 className="text-base font-bold">分品类情绪指数</h2>
              <div className="flex flex-wrap gap-1.5">
                {catData.map((c) => (
                  <button key={c.key} onClick={() => toggleCat(c.key)} className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${customCats.includes(c.key) ? "bg-primary/10 text-foreground border border-primary/20" : "bg-muted text-muted-foreground border border-[color:var(--finstar-border-soft)] hover:bg-muted/60 line-through"}`}>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {catData.filter((c) => customCats.includes(c.key)).map((d) => (
                <SvgGauge key={d.key} value={d.value} label={d.label} tip={d.tip} />
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === "opinion" && (
        <OpinionSection />
      )}

      {/* Behavior sub-tab */}
      {subTab === "behavior" && (
        <div className="glass-card relative rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-400" />
              全市场参与者行为监控
            </h2>
            <span className="text-[10px] text-slate-500">{filteredBehaviors.length}条信号</span>
          </div>

          {/* Role filter */}
          <div className="flex gap-1.5 mb-2 overflow-x-auto scrollbar-hide">
            {participantRoleFilters.map((r) => (
              <button key={r} onClick={() => setRoleFilter(r)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${roleFilter === r ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
                {r}
              </button>
            ))}
          </div>

          {/* Sentiment filter */}
          <div className="flex gap-1.5 mb-4 overflow-x-auto scrollbar-hide">
            {participantSentimentFilters.map((s) => (
              <button key={s} onClick={() => setSentimentFilter(s)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${sentimentFilter === s ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
                {s}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {filteredBehaviors.map((b) => (
              <div key={b.id} className="flex items-start gap-3 p-3.5 bg-[rgba(8,14,30,0.7)] rounded-xl hover:bg-[rgba(18,28,55,0.7)] transition-all border border-transparent hover:border-white/[0.03]">
                <div className="shrink-0 mt-0.5">
                  <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold border ${roleColor[b.role] || "bg-slate-500/10 text-slate-400 border-slate-500/15"}`}>
                    {b.role}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-[13px] font-semibold">{b.action}</span>
                    <span className="text-[11px] font-bold text-indigo-400">{b.asset}</span>
                    <span className={`text-[10px] font-bold ${sentimentColor[b.sentiment] || "text-slate-400"}`}>
                      {b.sentiment === "看多" ? "📈" : b.sentiment === "看空" ? "📉" : b.sentiment === "恐慌" ? "😨" : b.sentiment === "贪婪" ? "🤑" : "😐"} {b.sentiment}
                    </span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${b.impact === "高" ? "bg-red-500/8 text-red-400" : b.impact === "中" ? "bg-amber-500/8 text-amber-400" : "bg-slate-500/8 text-slate-400"}`}>
                      影响{b.impact}
                    </span>
                  </div>
                  <div className="text-[12px] text-slate-500 leading-5">{b.detail}</div>
                  <div className="text-[10px] text-slate-600 mt-1 flex items-center gap-1">
                    <Clock className="w-2.5 h-2.5" />
                    {formatTime(b.timestamp)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Abnormal sub-tab */}
      {subTab === "abnormal" && (
        <div className="glass-card relative rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
              {[
                { value: "all", label: "全部", count: alerts.length },
                { value: "high", label: "🔴 高危", count: highCount },
                { value: "medium", label: "🟡 中等", count: medCount },
                { value: "low", label: "🟢 低危", count: lowCount },
              ].map((f) => (
                <button key={f.value} onClick={() => setFilterSeverity(f.value)} className={`px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all ${filterSeverity === f.value ? "bg-red-500/15 text-red-300 border border-red-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
                  {f.label} ({f.count})
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-1.5 mb-4 overflow-x-auto pb-1 scrollbar-hide">
            {alertCategories.map((cat) => (
              <button key={cat.value} onClick={() => setFilterCategory(cat.value)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${filterCategory === cat.value ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
                {categoryIcon[cat.value] || ""} {cat.label}
                {cat.value !== "all" && catCounts[cat.value] ? ` (${catCounts[cat.value]})` : ""}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {filteredAlerts.slice(0, 25).map((item) => {
              const severityStyles = {
                high: "border-l-red-500 bg-red-500/[0.03] hover:bg-red-500/[0.06]",
                medium: "border-l-amber-500 bg-amber-500/[0.02] hover:bg-amber-500/[0.04]",
                low: "border-l-green-500 bg-green-500/[0.02] hover:bg-green-500/[0.04]",
              }
              const severityIcon = { high: "🔴", medium: "🟡", low: "🟢" }
              const catIcon = categoryIcon[item.alertCategory || "price"] || "📊"
              return (
                <div key={item.id} className={`flex items-center justify-between p-3.5 rounded-xl border-l-[3px] ${severityStyles[item.severity]} hover:translate-x-1 transition-all gap-3 ${item.isNew ? "animate-fade-in-up" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold mb-1 flex items-center gap-2 flex-wrap">
                      <span>{severityIcon[item.severity]}</span>
                      <span className={item.severity === "high" ? "text-red-400" : item.severity === "medium" ? "text-amber-400" : "text-green-400"}>
                        【{item.type}】{item.name}
                      </span>
                      {item.alertCategory && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-500 font-medium">
                          {catIcon} {alertCategories.find((c) => c.value === item.alertCategory)?.label || item.alertCategory}
                        </span>
                      )}
                      {item.isNew && (
                        <span className="text-[8px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-400 font-bold tracking-wider">NEW</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-slate-500 truncate">{item.desc}</span>
                      <span className="text-[10px] text-slate-600 flex items-center gap-0.5 shrink-0">
                        <Clock className="w-2.5 h-2.5" />
                        {formatTime(item.timestamp)}
                      </span>
                    </div>
                  </div>
                  <div className={`px-3 py-1.5 rounded-lg text-[13px] font-black tabular-nums whitespace-nowrap ${
                    item.change.startsWith("+") || item.change.startsWith("↑") ? "bg-green-500/8 text-green-400" : item.change.startsWith("-") || item.change.startsWith("↓") ? "bg-red-500/8 text-red-400" : "bg-indigo-500/8 text-indigo-400"
                  }`}>
                    {item.change}
                  </div>
                </div>
              )
            })}
            {filteredAlerts.length === 0 && (
              <div className="text-center py-10 text-slate-600 text-sm">暂无该类型的预警信息</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function OpinionBarragePanel() {
  const [categoryFilter, setCategoryFilter] = useState("全部")
  const [items, setItems] = useState<PublicOpinionItem[]>([])
  const [topics, setTopics] = useState<Array<{ topic: string; heat: number }>>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      try {
        const streamUrl = new URL("/api/opinion/stream", window.location.origin)
        streamUrl.searchParams.set("limit", "48")
        if (categoryFilter !== "全部") streamUrl.searchParams.set("category", categoryFilter)
        const topicUrl = new URL("/api/opinion/topics", window.location.origin)
        topicUrl.searchParams.set("limit", "8")
        if (categoryFilter !== "全部") topicUrl.searchParams.set("category", categoryFilter)

        const [streamRes, topicRes] = await Promise.all([fetch(streamUrl), fetch(topicUrl)])

        if (!streamRes.ok) throw new Error("http")
        const data = await streamRes.json()
        const list: PublicOpinionItem[] = Array.isArray(data?.items) ? data.items : []
        if (mounted) setItems(list)

        if (topicRes.ok) {
          const topicData = await topicRes.json()
          const nextTopics = Array.isArray(topicData?.items) ? topicData.items : []
          if (mounted) setTopics(nextTopics.filter((x: any) => x && typeof x.topic === "string" && typeof x.heat === "number").slice(0, 8))
        } else if (mounted) {
          setTopics([])
        }
      } catch {
        if (mounted) {
          setItems([])
          setTopics([])
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    const id = setInterval(load, 8000)
    return () => { mounted = false; clearInterval(id) }
  }, [categoryFilter])

  const stanceCount = useMemo(() => {
    const map: Record<string, number> = {}
    items.forEach((item) => {
      map[item.stance] = (map[item.stance] || 0) + 1
    })
    return map
  }, [items])

  const hotViewpoints = useMemo(() => {
    return items
      .slice()
      .sort((a, b) => b.heat - a.heat)
      .slice(0, 5)
  }, [items])

  const barrageFeed = useMemo(() => {
    return items
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 12)
  }, [items])

  const stanceLabelClass: Record<string, string> = {
    "看多": "bg-emerald-500/12 text-emerald-400 border-emerald-500/20",
    "看空": "bg-rose-500/12 text-rose-400 border-rose-500/20",
    "中性": "bg-slate-500/12 text-slate-400 border-slate-500/20",
    "恐慌": "bg-orange-500/12 text-orange-400 border-orange-500/20",
    "贪婪": "bg-amber-500/12 text-amber-400 border-amber-500/20",
  }

  return (
    <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-card/25 p-4 sm:p-5 h-full min-h-[620px] flex flex-col">
      <div className="flex items-center justify-between mb-4 gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-base">💬</span>
            <h2 className="text-sm font-bold">热议话题与主流观点</h2>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">在一个信息框里同时看热议主题、讨论方向和当前代表性观点</div>
        </div>
        <span className="text-[10px] text-slate-600">{loading ? "更新中..." : `${items.length}条`}</span>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-4">
        {["全部", "加密货币", "贵金属", "能源", "外汇", "指数", "股票", "宏观", "大宗商品", "其他"].map((c) => (
          <button
            key={c}
            onClick={() => setCategoryFilter(c)}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all ${categoryFilter === c ? "bg-white/[0.03] text-slate-200 border border-white/[0.08]" : "bg-white/[0.01] text-slate-500 border border-white/[0.04] hover:bg-white/[0.03] hover:text-slate-300"}`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4">
        {[
          { label: "看多", value: stanceCount["看多"] || 0, tone: "text-emerald-400" },
          { label: "看空", value: stanceCount["看空"] || 0, tone: "text-rose-400" },
          { label: "贪婪", value: stanceCount["贪婪"] || 0, tone: "text-amber-400" },
          { label: "恐慌", value: stanceCount["恐慌"] || 0, tone: "text-orange-400" },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-[color:var(--finstar-border-soft)] bg-card/35 px-3 py-2.5">
            <div className="text-[10px] text-slate-500">{stat.label}</div>
            <div className={`mt-1 text-[15px] font-black ${stat.tone}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-black/20 p-4 flex-1 min-h-[420px] flex flex-col">
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <div className="text-[11px] text-slate-500">当前热议话题</div>
            <div className="text-[10px] text-slate-600">实时讨论焦点</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {topics.slice(0, 8).map((topic) => (
              <span key={topic.topic} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.06] text-[11px] text-slate-300 font-semibold">
                #{topic.topic}
                <span className="text-[10px] text-indigo-300 tabular-nums">热度{topic.heat}</span>
              </span>
            ))}
            {topics.length === 0 && <span className="text-[11px] text-slate-600">暂无热议话题</span>}
          </div>
        </div>

        <div className="grid grid-cols-1 2xl:grid-cols-[minmax(0,0.95fr),minmax(0,1.05fr)] gap-3 flex-1 min-h-0">
          <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-card/35 p-3 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3">
              <div className="text-[11px] text-slate-500">热议观点摘要</div>
              <div className="text-[10px] text-slate-600">按热度排序</div>
            </div>
            <div className="space-y-2 overflow-y-auto pr-1 min-h-0">
              {hotViewpoints.map((i) => (
                <div key={i.id} className="p-3 rounded-xl bg-card/40 border border-[color:var(--finstar-border-soft)]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] text-muted-foreground truncate">{i.platform} · {i.category}</div>
                    <div className="text-[10px] text-muted-foreground tabular-nums shrink-0">热度{i.heat}</div>
                  </div>
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <div className="text-[12px] text-foreground font-semibold">{i.asset}</div>
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${stanceLabelClass[i.stance] || "bg-slate-500/12 text-slate-400 border-slate-500/20"}`}>
                      {i.stance}
                    </span>
                  </div>
                  <div className="mt-1 text-[12px] text-muted-foreground leading-5 line-clamp-3 break-words">{i.content}</div>
                  <div className="mt-2 text-[11px] text-slate-500 leading-5">
                    观点摘要：当前讨论围绕 <span className="text-slate-300 font-semibold">{i.asset}</span> 展开，整体偏向 {i.stance}。
                  </div>
                </div>
              ))}
              {hotViewpoints.length === 0 && !loading && (
                <div className="text-center py-10 text-slate-600 text-sm">暂无主流观点摘要</div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-card/35 p-3 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3">
              <div className="text-[11px] text-slate-500">实时讨论弹幕</div>
              <div className="text-[10px] text-slate-600">最新观点流</div>
            </div>
            <div className="space-y-2 overflow-y-auto pr-1 min-h-0 max-h-[360px]">
              {barrageFeed.map((item, index) => (
                <div key={`${item.id}_${index}`} className="rounded-xl border border-[color:var(--finstar-border-soft)] bg-card/40 px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold text-foreground">{item.asset}</span>
                      <span className="text-[10px] text-muted-foreground">{item.platform}</span>
                      <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${stanceLabelClass[item.stance] || "bg-slate-500/12 text-slate-400 border-slate-500/20"}`}>
                        {item.stance}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-600 shrink-0">热度{item.heat}</span>
                  </div>
                  <div className="mt-2 text-[12px] text-foreground/90 leading-6 break-words">
                    {item.content}
                  </div>
                  <div className="mt-2 text-[10px] text-slate-500">
                    {item.category} · 当前社区正在围绕这条观点持续讨论
                  </div>
                </div>
              ))}
              {barrageFeed.length === 0 && !loading && (
                <div className="text-center py-10 text-slate-600 text-sm">暂无实时讨论弹幕</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function OpinionSection() {
  const [categoryFilter, setCategoryFilter] = useState("全部")
  const [platformFilter, setPlatformFilter] = useState("全部")
  const [stream, setStream] = useState<PublicOpinionItem[]>([])
  const [topics, setTopics] = useState<{ topic: string; heat: number }[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      try {
        const streamUrl = new URL("/api/opinion/stream", window.location.origin)
        streamUrl.searchParams.set("limit", "60")
        if (categoryFilter !== "全部") streamUrl.searchParams.set("category", categoryFilter)
        if (platformFilter !== "全部") streamUrl.searchParams.set("platform", platformFilter)
        const r1 = await fetch(streamUrl)
        if (r1.ok) {
          const data = await r1.json()
          const items: PublicOpinionItem[] = Array.isArray(data?.items) ? data.items : []
          if (mounted) setStream(items)
        }

        const topicsUrl = new URL("/api/opinion/topics", window.location.origin)
        topicsUrl.searchParams.set("limit", "12")
        if (categoryFilter !== "全部") topicsUrl.searchParams.set("category", categoryFilter)
        const r2 = await fetch(topicsUrl)
        if (r2.ok) {
          const data2 = await r2.json()
          const list = Array.isArray(data2?.items) ? data2.items : []
          if (mounted) setTopics(list.filter((x: any) => x && typeof x.topic === "string" && typeof x.heat === "number").slice(0, 12))
        }
      } catch {
        if (mounted) {
          setStream([])
          setTopics([])
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    const id = setInterval(load, 8000)
    return () => { mounted = false; clearInterval(id) }
  }, [categoryFilter, platformFilter])

  const filtered = useMemo(() => {
    return stream
  }, [stream])

  const stats = useMemo(() => {
    const counts: Record<string, number> = {}
    filtered.forEach((m) => { counts[m.stance] = (counts[m.stance] || 0) + 1 })
    const total = filtered.length || 1
    return {
      total,
      longPct: Math.round(((counts["看多"] || 0) / total) * 100),
      shortPct: Math.round(((counts["看空"] || 0) / total) * 100),
      fearPct: Math.round(((counts["恐慌"] || 0) / total) * 100),
      greedPct: Math.round(((counts["贪婪"] || 0) / total) * 100),
      neutralPct: Math.round(((counts["中性"] || 0) / total) * 100),
    }
  }, [filtered])

  const stanceColor: Record<PublicOpinionItem["stance"], string> = {
    "看多": "bg-green-500/10 text-green-400 border-green-500/15",
    "看空": "bg-red-500/10 text-red-400 border-red-500/15",
    "中性": "bg-slate-500/10 text-slate-400 border-slate-500/15",
    "恐慌": "bg-orange-500/10 text-orange-400 border-orange-500/15",
    "贪婪": "bg-amber-500/10 text-amber-400 border-amber-500/15",
  }

  const fmtAgo = (ts: number) => {
    const diff = Math.floor((Date.now() - ts) / 1000)
    if (diff < 60) return `${diff}秒前`
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`
    return `${Math.floor(diff / 3600)}小时前`
  }

  const barrageItems = [...filtered.slice(0, 16), ...filtered.slice(0, 16)]

  return (
    <div className="space-y-5">
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between mb-4 flex-wrap gap-3">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <span className="text-lg">💬</span>
              舆论监控与弹幕
            </h2>
            <p className="text-[11px] text-slate-500 mt-1">聚合多平台观点，辅助判断情绪与拥挤度</p>
          </div>
          <div className="text-[10px] text-slate-600 tabular-nums">{loading ? "更新中..." : `${filtered.length}条观点`}</div>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-4">
          {["全部", "中国新闻", "美国新闻", "国际新闻", "加息动态", "央行政策", "加密货币", "股票", "宏观"].map((c) => (
            <button
              key={c}
              onClick={() => setCategoryFilter(c)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all ${categoryFilter === c ? "bg-amber-500/15 text-amber-500 border border-amber-500/25" : "bg-muted text-muted-foreground border border-[color:var(--finstar-border-soft)] hover:bg-muted/60"}`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 mb-4">
          {["全部", ...publicOpinionPlatforms].map((p) => (
            <button
              key={p}
              onClick={() => setPlatformFilter(p)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all ${platformFilter === p ? "bg-indigo-500/15 text-indigo-500 border border-indigo-500/25" : "bg-muted text-muted-foreground border border-[color:var(--finstar-border-soft)] hover:bg-muted/60"}`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2 overflow-hidden bg-card/60 border border-[color:var(--finstar-border-soft)] rounded-xl h-10 flex items-center">
            <div className="flex gap-6 animate-ticker whitespace-nowrap text-[11px] font-semibold px-3">
              {barrageItems.map((m, i) => (
                <span key={`${m.id}_${i}`} className="inline-flex items-center gap-2 text-muted-foreground">
                  <span className="text-muted-foreground/60">[{m.platform}]</span>
                  <span className={`px-1.5 py-0.5 rounded border text-[9px] ${stanceColor[m.stance as keyof typeof stanceColor]}`}>{m.stance}</span>
                  <span className="text-foreground/80">{m.content}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-card/40 border border-[color:var(--finstar-border-soft)]">
            <div className="text-[10px] text-muted-foreground font-semibold mb-3">观点占比</div>
            <div className="space-y-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-emerald-400 font-bold">看多</span>
                <span className="tabular-nums text-muted-foreground">{stats.longPct}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-rose-400 font-bold">看空</span>
                <span className="tabular-nums text-muted-foreground">{stats.shortPct}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-orange-400 font-bold">恐慌</span>
                <span className="tabular-nums text-muted-foreground">{stats.fearPct}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-amber-400 font-bold">贪婪</span>
                <span className="tabular-nums text-muted-foreground">{stats.greedPct}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground font-bold">中性</span>
                <span className="tabular-nums text-muted-foreground">{stats.neutralPct}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold">舆论热词</h2>
          <span className="text-[10px] text-slate-600">按热度排序</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {topics.map((t) => (
            <span key={t.topic} className="px-3 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.05] text-[11px] text-slate-300 font-semibold">
              {t.topic} <span className="text-[10px] text-indigo-300 tabular-nums">热度{t.heat}</span>
            </span>
          ))}
          {topics.length === 0 && <div className="text-[11px] text-slate-600">暂无热词</div>}
        </div>
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold">最新观点</h2>
          <span className="text-[10px] text-slate-600">热度越高越靠前</span>
        </div>
        <div className="space-y-2">
          {filtered
            .slice()
            .sort((a, b) => b.heat - a.heat)
            .slice(0, 12)
            .map((m) => (
              <div key={m.id} className="p-3.5 rounded-xl bg-card/40 border border-[color:var(--finstar-border-soft)] hover:bg-muted/40 transition-all">
                <div className="flex items-center justify-between gap-3 mb-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] text-muted-foreground">{m.platform}</span>
                    {m.author && <span className="text-[11px] font-bold text-indigo-400">@{m.author}</span>}
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${stanceColor[m.stance as keyof typeof stanceColor]}`}>{m.stance}</span>
                    {m.asset && <span className="text-[9px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{m.asset}</span>}
                  </div>
                  <div className="text-[10px] text-muted-foreground tabular-nums">{fmtAgo(m.timestamp)} · 热度{m.heat}</div>
                </div>
                <div className="text-[12px] text-foreground leading-6">{m.content}</div>
              </div>
            ))}
        </div>
      </div>
    </div>
  )
}

// ==================== Calendar Section ====================
function MiniKlineChart({ data }: { data: KlineBar[] }) {
  if (data.length === 0) return null
  const allPrices = data.flatMap((d) => [d.high, d.low])
  const minP = Math.min(...allPrices)
  const maxP = Math.max(...allPrices)
  const range = maxP - minP || 1
  const chartH = 160
  const chartW = 700
  const barW = Math.max(4, Math.floor(chartW / data.length) - 2)
  return (
    <div className="w-full overflow-x-auto scrollbar-hide">
      <svg width={chartW} height={chartH + 30} viewBox={`0 0 ${chartW} ${chartH + 30}`} className="mx-auto">
        {data.map((bar, i) => {
          const x = i * (barW + 2) + 1
          const isUp = bar.close >= bar.open
          const bodyTop = ((maxP - Math.max(bar.open, bar.close)) / range) * chartH
          const bodyBot = ((maxP - Math.min(bar.open, bar.close)) / range) * chartH
          const wickTop = ((maxP - bar.high) / range) * chartH
          const wickBot = ((maxP - bar.low) / range) * chartH
          const color = isUp ? "#22c55e" : "#ef4444"
          return (
            <g key={i}>
              <line x1={x + barW / 2} y1={wickTop} x2={x + barW / 2} y2={wickBot} stroke={color} strokeWidth={1} opacity={0.6} />
              <rect x={x} y={bodyTop} width={barW} height={Math.max(1, bodyBot - bodyTop)} fill={color} rx={1} opacity={0.8} />
            </g>
          )
        })}
        {data.filter((_, i) => i % Math.max(1, Math.floor(data.length / 8)) === 0).map((bar, idx) => {
          const i = data.indexOf(bar)
          const x = i * (barW + 2) + barW / 2
          return (
            <text key={idx} x={x} y={chartH + 18} textAnchor="middle" fill="#475569" fontSize="9" fontFamily="monospace">
              {bar.time}
            </text>
          )
        })}
      </svg>
    </div>
  )
}

function CalendarSection({ assets }: { assets: MarketAsset[] }) {
  const [mode, setMode] = useState<"future" | "past">("future")
  const [futureTab, setFutureTab] = useState<"okx" | "ai">("okx")

  const [okxItems, setOkxItems] = useState<OKXFutureEvent[]>(() => [...okxFutureEvents])
  const [okxLoading, setOkxLoading] = useState(false)
  const [okxError, setOkxError] = useState<string | null>(null)
  const [okxCat, setOkxCat] = useState("all")
  const [okxLevel, setOkxLevel] = useState("all")
  const [okxQuery, setOkxQuery] = useState("")
  const [okxExpandedId, setOkxExpandedId] = useState<string | null>(null)
  const [okxAlarms, setOkxAlarms] = useState<Set<string>>(new Set())

  const profileId = useMemo(() => {
    try {
      const v = localStorage.getItem("finscope_profile_id")
      return v && /^[a-zA-Z0-9_-]{3,64}$/.test(v) ? v : "default"
    } catch {
      return "default"
    }
  }, [])

  type AiEvent = {
    id: string
    title: string
    date: string
    time: string
    importance: "极高" | "高" | "中"
    affectedAssets: string[]
    confidence: number
    rationale: string
    createdAt: number
  }

  const aiStorageKey = useMemo(() => `finscope_ai_calendar_events_${profileId}`, [profileId])
  const [aiEvents, setAiEvents] = useState<AiEvent[]>(() => {
    try {
      const raw = localStorage.getItem(aiStorageKey)
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(aiStorageKey, JSON.stringify(aiEvents.slice(0, 200)))
    } catch {}
  }, [aiEvents, aiStorageKey])

  const [aiTitle, setAiTitle] = useState("")
  const [aiDate, setAiDate] = useState("今天")
  const [aiTime, setAiTime] = useState("20:30")
  const [aiImportance, setAiImportance] = useState<AiEvent["importance"]>("高")
  const [aiAssets, setAiAssets] = useState("BTC,ETH")
  const [aiConfidence, setAiConfidence] = useState(65)
  const [aiRationale, setAiRationale] = useState("")

  const refreshOkxRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const fetchOkx = async (refresh: boolean) => {
    setOkxLoading(true)
    setOkxError(null)
    try {
      const url = new URL("/api/okx/future-events", window.location.origin)
      url.searchParams.set("limit", "200")
      if (refresh) url.searchParams.set("refresh", "1")
      const r = await fetch(url)
      if (!r.ok) throw new Error("http")
      const data = await r.json()
      const items: OKXFutureEvent[] = Array.isArray(data?.items) ? data.items : []
      if (items.length) setOkxItems(items)
    } catch {
      setOkxError("OKX事件拉取失败")
      setOkxItems([])
    } finally {
      setOkxLoading(false)
    }
  }

  useEffect(() => {
    fetchOkx(false)
    refreshOkxRef.current = setInterval(() => { fetchOkx(false) }, 60_000)
    return () => {
      if (refreshOkxRef.current) clearInterval(refreshOkxRef.current)
    }
  }, [])

  const toggleOkxAlarm = (id: string) => {
    setOkxAlarms((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const okxCats = useMemo(() => {
    const set = new Set<string>()
    okxItems.forEach((e) => { if (e.category) set.add(String(e.category)) })
    return ["all", ...Array.from(set)]
  }, [okxItems])

  const okxCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    okxItems.forEach((e) => { counts[e.category] = (counts[e.category] || 0) + 1 })
    return counts
  }, [okxItems])

  const filteredOkx = useMemo(() => {
    let list = [...okxItems]
    if (okxCat !== "all") list = list.filter((e) => e.category === okxCat)
    if (okxLevel !== "all") list = list.filter((e) => e.importance === okxLevel)
    if (okxQuery.trim()) {
      const q = okxQuery.trim().toLowerCase()
      list = list.filter((e) =>
        e.name.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.source.toLowerCase().includes(q) ||
        (e.affectedAssets || []).some((a) => a.toLowerCase().includes(q))
      )
    }
    return list
  }, [okxItems, okxCat, okxLevel, okxQuery])

  const assetOptions = useMemo(() => {
    const set = new Set<string>()
    assets.forEach((a) => { if (a.name) set.add(a.name) })
    pastMarketEvents.forEach((e) => e.affectedAssets.forEach((a) => set.add(a)))
    return Array.from(set)
  }, [assets])

  const [pastAsset, setPastAsset] = useState(() => assetOptions[0] || "BTC")
  const [pastCat, setPastCat] = useState<"all" | PastMarketEvent["category"]>("all")
  const [pastQuery, setPastQuery] = useState("")
  const [reports, setReports] = useState<{ id: string; title: string; source: string; time: string; highlights: string[] }[]>([])
  const [reportsLoading, setReportsLoading] = useState(false)
  const [reportsQuery, setReportsQuery] = useState("")
  const [reportsQueryInput, setReportsQueryInput] = useState("")

  useEffect(() => {
    if (!pastAsset && assetOptions.length) setPastAsset(assetOptions[0])
  }, [assetOptions, pastAsset])

  const [pastKline, setPastKline] = useState<KlineBar[]>(() => generateKlineData(pastAsset || "BTC"))
  const [pastKlineProvider, setPastKlineProvider] = useState<"binance" | "stooq" | "fallback">("fallback")

  const fetchPastKline = useCallback(async (sym: string) => {
    try {
      const u = new URL("/api/market/features/kline", window.location.origin)
      u.searchParams.set("symbol", sym)
      u.searchParams.set("timeframe", "1d")
      u.searchParams.set("limit", "90")
      const r = await fetch(u)
      if (!r.ok) throw new Error("http")
      const js = await r.json()
      const rows = Array.isArray(js?.data) ? js.data : []
      const provider = js?.meta?.provider === "stooq" ? "stooq" : js?.meta?.provider === "binance" ? "binance" : null
      const bars = rows
        .map((x: any) => {
          const ts = String(x?.timestamp || "")
          const d = new Date(ts)
          if (Number.isNaN(d.getTime())) return null
          const time = `${d.getMonth() + 1}/${d.getDate()}`
          const open = Number(x?.open)
          const high = Number(x?.high)
          const low = Number(x?.low)
          const close = Number(x?.close)
          const volume = Number(x?.volume)
          if (![open, high, low, close].every(Number.isFinite)) return null
          return { time, open, high, low, close, volume: Number.isFinite(volume) ? volume : 0 }
        })
        .filter(Boolean) as KlineBar[]
      if (!bars.length) throw new Error("empty")
      setPastKlineProvider(provider || "binance")
      setPastKline(bars)
    } catch {
      setPastKlineProvider("fallback")
      setPastKline(generateKlineData(sym || "BTC"))
    }
  }, [])

  useEffect(() => {
    fetchPastKline(pastAsset || "BTC")
  }, [fetchPastKline, pastAsset])

  const loadReports = useCallback(async (qValue: string, assetValue: string) => {
    setReportsLoading(true)
    try {
      const url = new URL("/api/reports", window.location.origin)
      url.searchParams.set("limit", "24")
      if (assetValue) url.searchParams.set("asset", assetValue)
      if (qValue.trim()) url.searchParams.set("q", qValue.trim())
      const r = await fetch(url)
      if (!r.ok) return
      const data = await r.json()
      const items = Array.isArray(data?.items) ? data.items : []
      const mapped = items
        .filter((x: any) => x && typeof x.title === "string")
        .map((x: any) => ({
          id: String(x.id || ""),
          title: String(x.title || ""),
          source: String(x.source || ""),
          time: String(x.time || ""),
          highlights: Array.isArray(x.highlights) ? x.highlights.map((h: any) => String(h)).filter(Boolean).slice(0, 8) : [],
        }))
      setReports(mapped)
    } catch {
      setReports([])
    } finally {
      setReportsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadReports("", pastAsset)
  }, [loadReports, pastAsset])

  const filteredPast = useMemo(() => {
    let list = [...pastMarketEvents]
    if (pastCat !== "all") list = list.filter((e) => e.category === pastCat)
    if (pastAsset) list = list.filter((e) => e.affectedAssets.includes(pastAsset) || e.tags.includes(pastAsset))
    if (pastQuery.trim()) {
      const q = pastQuery.trim().toLowerCase()
      list = list.filter((e) => e.title.toLowerCase().includes(q) || e.summary.toLowerCase().includes(q) || e.tags.some((t) => t.toLowerCase().includes(q)))
    }
    return list.sort((a, b) => b.date.localeCompare(a.date))
  }, [pastCat, pastAsset, pastQuery])

  const filteredReports = useMemo(() => {
    if (!reports.length) return []
    const q = reportsQuery.trim().toLowerCase()
    if (!q) return reports.slice(0, 12)
    return reports.filter((r) => r.title.toLowerCase().includes(q) || r.highlights.some((h) => h.toLowerCase().includes(q))).slice(0, 12)
  }, [reports, reportsQuery])

  const addAiEvent = () => {
    const title = aiTitle.trim()
    if (!title) return
    const assetsArr = aiAssets.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20)
    const next: AiEvent = {
      id: `ai_${Date.now()}_${Math.random().toString(16).slice(2)}`,
      title: title.slice(0, 140),
      date: aiDate.trim() || "未来",
      time: aiTime.trim() || "--:--",
      importance: aiImportance,
      affectedAssets: assetsArr,
      confidence: Math.max(1, Math.min(99, Math.round(Number(aiConfidence) || 65))),
      rationale: aiRationale.trim().slice(0, 400),
      createdAt: Date.now(),
    }
    setAiEvents((prev) => [next, ...prev].slice(0, 200))
    setAiTitle("")
    setAiRationale("")
  }

  const removeAiEvent = (id: string) => {
    setAiEvents((prev) => prev.filter((e) => e.id !== id))
  }

  const genAiPredictions = () => {
    const rank = (x: OKXFutureEvent["importance"]) => x === "极高" ? 3 : x === "高" ? 2 : 1
    const base = [...okxItems].sort((a, b) => rank(b.importance) - rank(a.importance)).slice(0, 5)
    const picks = base.length ? base : [...okxFutureEvents].slice(0, 3)
    const generated: AiEvent[] = picks.slice(0, 3).map((e, i) => {
      const conf = Math.max(55, Math.min(92, 72 + (rank(e.importance) - 2) * 8 - i * 3))
      return {
        id: `ai_gen_${Date.now()}_${i}`,
        title: `AI预测：${e.name} 前后波动放大`,
        date: e.date,
        time: e.time,
        importance: e.importance === "中" ? "高" : e.importance,
        affectedAssets: e.affectedAssets.slice(0, 8),
        confidence: conf,
        rationale: `基于未来事件日历：${e.name}（${e.importance}）可能引发预期差与流动性波动；重点观察 ${e.affectedAssets.slice(0, 4).join("、")} 的方向与成交。`,
        createdAt: Date.now(),
      }
    })
    setAiEvents((prev) => [...generated, ...prev].slice(0, 200))
  }

  const okxCatLabel: Record<string, string> = {
    all: "全部",
    economic: "宏观经济",
    crypto: "加密市场",
    earnings: "企业财报",
    policy: "政策/央行",
  }

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-2xl border border-amber-500/10">
        <div className="absolute inset-0 bg-gradient-to-r from-amber-500/[0.06] via-yellow-500/[0.04] to-amber-500/[0.06]" />
        <div className="relative flex items-center justify-between gap-3 p-5 sm:p-6">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center shadow-[0_4px_20px_rgba(245,158,11,0.25)] shrink-0">
              <Bell className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold mb-1">事件日历（过去 + 未来）</h2>
              <p className="text-[12px] text-slate-400">过去：追溯大事件 + K线启发 · 未来：OKX提醒 + AI预测（可手动添加）</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {[
              { v: "future" as const, label: "未来" },
              { v: "past" as const, label: "过去" },
            ].map((t) => (
              <button key={t.v} onClick={() => setMode(t.v)} className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${mode === t.v ? "bg-indigo-500/12 text-indigo-200 border-indigo-500/20" : "bg-white/[0.02] text-slate-500 border-white/[0.05] hover:bg-white/[0.05]"}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {mode === "future" && (
        <div className="glass-card relative rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[
                { v: "okx" as const, label: "OKX提醒" },
                { v: "ai" as const, label: "AI预测" },
              ].map((t) => (
                <button key={t.v} onClick={() => setFutureTab(t.v)} className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${futureTab === t.v ? "bg-amber-500/12 text-amber-200 border-amber-500/20" : "bg-white/[0.02] text-slate-500 border-white/[0.05] hover:bg-white/[0.05]"}`}>
                  {t.label}
                </button>
              ))}
            </div>
            {futureTab === "okx" && (
              <button onClick={() => fetchOkx(true)} className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.06] text-slate-300 transition-all">
                {okxLoading ? "刷新中..." : "刷新"}
              </button>
            )}
          </div>

          {futureTab === "okx" && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                <input
                  value={okxQuery}
                  onChange={(e) => setOkxQuery(e.target.value)}
                  placeholder="搜索事件名称、来源、受影响品种..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-[12px] text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all"
                />
              </div>

              <div className="space-y-1">
                <div className="finstar-filter-label">分类筛选</div>
                <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
                  {okxCats.map((c) => (
                    <button key={c} onClick={() => setOkxCat(c)} className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-all ${okxCat === c ? "text-[11px] bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "text-[10px] bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
                      {okxCatLabel[c] || c} {c !== "all" && okxCounts[c] ? `(${okxCounts[c]})` : c === "all" ? `(${okxItems.length})` : ""}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="finstar-filter-label">等级筛选</div>
                <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
                  {[
                    { value: "all", label: "全部级别" },
                    { value: "极高", label: "🔴 极高" },
                    { value: "高", label: "🟠 高" },
                    { value: "中", label: "🟡 中" },
                  ].map((l) => {
                    const levelSize = l.value === "极高" ? "text-[11px]" : l.value === "高" ? "text-[10px]" : l.value === "中" ? "text-[9px]" : "text-[10px]"
                    return (
                      <button key={l.value} onClick={() => setOkxLevel(l.value)} className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-all ${levelSize} ${okxLevel === l.value ? "bg-red-500/15 text-red-300 border border-red-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
                        {l.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {okxError && (
                <div className="p-3 rounded-xl bg-amber-500/8 border border-amber-500/15 text-[11px] text-amber-300">
                  {okxError}
                </div>
              )}

              <div className="space-y-2">
                {filteredOkx.map((event) => {
                  const levelColor = event.importance === "极高" ? "text-red-400 bg-red-500/8" : event.importance === "高" ? "text-amber-400 bg-amber-500/8" : "text-slate-400 bg-white/[0.04]"
                  const borderColor = event.importance === "极高" ? "border-l-red-500" : event.importance === "高" ? "border-l-amber-500" : "border-l-slate-600"
                  const levelSize = event.importance === "极高" ? "text-[11px] px-2.5 py-1" : event.importance === "高" ? "text-[10px] px-2 py-0.5" : "text-[9px] px-1.5 py-0.5"
                  const titleSize = event.importance === "极高" ? "text-[15px]" : event.importance === "高" ? "text-[14px]" : "text-[13px]"
                  const isExpanded = okxExpandedId === event.id
                  return (
                    <div key={event.id} className={`finstar-list-block rounded-xl border-l-[3px] ${borderColor} bg-[rgba(8,14,30,0.7)] hover:bg-[rgba(18,28,55,0.7)] transition-all overflow-hidden`}>
                      <div className="flex items-center justify-between p-4 gap-3 cursor-pointer" onClick={() => setOkxExpandedId(isExpanded ? null : event.id)}>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className={`${levelSize} rounded font-bold tracking-wide ${levelColor}`}>{event.importance}</span>
                            <span className={`finstar-title-main ${titleSize} font-semibold leading-tight`}>{event.name}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-500 tabular-nums">{event.date} {event.time}</span>
                          </div>
                          <div className="finstar-meta-row flex items-center gap-2 text-[10px] text-slate-500 flex-wrap">
                            <span className="text-slate-600">{event.source}</span>
                            <span className="text-slate-600">·</span>
                            <span className="px-2 py-0.5 rounded-md bg-indigo-500/8 text-indigo-300 font-semibold">
                              {okxCatLabel[event.category] || event.category}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleOkxAlarm(event.id) }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap transition-all ${
                              okxAlarms.has(event.id)
                                ? "bg-green-500 text-white border-green-500 shadow-[0_4px_12px_rgba(34,197,94,0.25)]"
                                : "bg-indigo-500/[0.06] text-indigo-400 border-indigo-500/10 hover:bg-indigo-500/10"
                            }`}
                          >
                            {okxAlarms.has(event.id) ? <BellRing className="w-3 h-3" /> : <Bell className="w-3 h-3" />}
                            {okxAlarms.has(event.id) ? "已提醒" : "提醒"}
                          </button>
                          <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="px-4 pb-4 pt-0 border-t border-white/[0.03] space-y-2">
                          <div className="finstar-title-sub text-[12px] text-slate-400 leading-6 mt-2">{event.description}</div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div className="rounded-xl bg-white/[0.02] border border-white/[0.04] p-3">
                              <div className="text-[10px] text-slate-600 font-semibold">前值</div>
                              <div className="mt-1 text-[12px] text-slate-200 font-bold tabular-nums">{event.previous || "--"}</div>
                            </div>
                            <div className="rounded-xl bg-white/[0.02] border border-white/[0.04] p-3">
                              <div className="text-[10px] text-slate-600 font-semibold">预期</div>
                              <div className="mt-1 text-[12px] text-slate-200 font-bold tabular-nums">{event.forecast || "--"}</div>
                            </div>
                            <div className="rounded-xl bg-white/[0.02] border border-white/[0.04] p-3">
                              <div className="text-[10px] text-slate-600 font-semibold">公布</div>
                              <div className="mt-1 text-[12px] text-slate-200 font-bold tabular-nums">{event.actual || "--"}</div>
                            </div>
                          </div>
                          {event.affectedAssets && event.affectedAssets.length > 0 && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] text-slate-600">受影响品种：</span>
                              {event.affectedAssets.map((a) => (
                                <span key={a} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/8 text-indigo-400">{a}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
                {filteredOkx.length === 0 && (
                  <div className="text-center py-10 text-slate-600 text-sm">暂无匹配的未来事件</div>
                )}
              </div>

              <div className="text-center text-[10px] text-slate-600">
                共 {filteredOkx.length} / {okxItems.length} 条事件 · 已设置 {okxAlarms.size} 个提醒
              </div>
            </div>
          )}

          {futureTab === "ai" && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03]">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2">
                    <Brain className="w-4 h-4 text-indigo-300" />
                    <div className="text-[13px] font-bold text-slate-200">AI 预测未来（可交互/可手动添加）</div>
                  </div>
                  <button onClick={genAiPredictions} className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-indigo-200 transition-all">
                    生成预测
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input value={aiTitle} onChange={(e) => setAiTitle(e.target.value)} placeholder="预测标题（例：CPI后风险资产波动放大）" className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all" />
                  <input value={aiAssets} onChange={(e) => setAiAssets(e.target.value)} placeholder="受影响品种（逗号分隔）" className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all" />
                  <div className="grid grid-cols-3 gap-2">
                    <input value={aiDate} onChange={(e) => setAiDate(e.target.value)} placeholder="日期（例：今天/周五/2026-03-20）" className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all" />
                    <input value={aiTime} onChange={(e) => setAiTime(e.target.value)} placeholder="时间（例：20:30）" className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all" />
                    <select value={aiImportance} onChange={(e) => setAiImportance(e.target.value as AiEvent["importance"])} className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-300 outline-none appearance-none cursor-pointer">
                      <option value="极高">极高</option>
                      <option value="高">高</option>
                      <option value="中">中</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input value={String(aiConfidence)} onChange={(e) => setAiConfidence(Number(e.target.value))} placeholder="置信度（1-99）" className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all" />
                    <button onClick={addAiEvent} className="px-3 py-2 rounded-lg bg-amber-500/12 hover:bg-amber-500/18 border border-amber-500/20 text-[12px] text-amber-200 font-bold transition-all">
                      添加
                    </button>
                  </div>
                  <textarea value={aiRationale} onChange={(e) => setAiRationale(e.target.value)} placeholder="推理/依据（可选）" className="sm:col-span-2 px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all min-h-[90px]" />
                </div>
              </div>

              <div className="space-y-2">
                {aiEvents.map((e) => {
                  const levelColor = e.importance === "极高" ? "text-red-400 bg-red-500/8" : e.importance === "高" ? "text-amber-400 bg-amber-500/8" : "text-slate-400 bg-white/[0.04]"
                  const borderColor = e.importance === "极高" ? "border-l-red-500" : e.importance === "高" ? "border-l-amber-500" : "border-l-slate-600"
                  const levelSize = e.importance === "极高" ? "text-[11px] px-2.5 py-1" : e.importance === "高" ? "text-[10px] px-2 py-0.5" : "text-[9px] px-1.5 py-0.5"
                  const titleSize = e.importance === "极高" ? "text-[15px]" : e.importance === "高" ? "text-[14px]" : "text-[13px]"
                  return (
                    <div key={e.id} className={`finstar-list-block rounded-xl border-l-[3px] ${borderColor} bg-[rgba(8,14,30,0.7)] overflow-hidden`}>
                      <div className="flex items-start justify-between gap-3 p-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className={`${levelSize} rounded font-bold tracking-wide ${levelColor}`}>{e.importance}</span>
                            <span className={`finstar-title-main ${titleSize} font-semibold leading-tight`}>{e.title}</span>
                          </div>
                          <div className="finstar-meta-row flex items-center gap-2 text-[10px] text-slate-500 flex-wrap">
                            <span className="text-slate-600 tabular-nums">{e.date} {e.time}</span>
                            <span className="text-slate-600">·</span>
                            <span className="text-[11px] text-indigo-300 font-bold tabular-nums">置信度 {e.confidence}%</span>
                          </div>
                          {e.affectedAssets.length > 0 && (
                            <div className="mt-2 flex items-center gap-2 flex-wrap">
                              {e.affectedAssets.map((a) => (
                                <span key={a} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/8 text-indigo-400">{a}</span>
                              ))}
                            </div>
                          )}
                          {e.rationale && (
                            <div className="finstar-title-sub mt-2 text-[12px] text-slate-400 leading-6">{e.rationale}</div>
                          )}
                        </div>
                        <button onClick={() => removeAiEvent(e.id)} className="p-2 rounded-lg hover:bg-white/[0.04] text-slate-500 hover:text-red-400 transition-all">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )
                })}
                {aiEvents.length === 0 && (
                  <div className="text-center py-10 text-slate-600 text-sm">暂无 AI 预测事件</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {mode === "past" && (
        <div className="glass-card relative rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[180px,160px,1fr] gap-2">
            <select value={pastAsset} onChange={(e) => setPastAsset(e.target.value)} className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-300 outline-none appearance-none cursor-pointer">
              {assetOptions.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <select value={pastCat} onChange={(e) => setPastCat(e.target.value as any)} className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-300 outline-none appearance-none cursor-pointer">
              <option value="all">全部类别</option>
              {Array.from(new Set(pastMarketEvents.map((e) => e.category))).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
              <input value={pastQuery} onChange={(e) => setPastQuery(e.target.value)} placeholder="搜索历史事件标题/标签..." className="w-full pl-9 pr-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-[12px] text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all" />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03]">
            <div className="flex items-center justify-between mb-2">
              <div className="text-[12px] text-slate-500 font-semibold">K线回顾 · {pastAsset} · 日线（{pastKlineProvider === "binance" ? "Binance" : pastKlineProvider === "stooq" ? "Stooq" : "模拟"}）</div>
              <div className="text-[10px] text-slate-600">用于回溯类似阶段的波动结构与节奏</div>
            </div>
            <MiniKlineChart data={pastKline} />
          </div>

          <div className="space-y-2">
            {filteredPast.map((e) => (
              <div key={e.id} className="rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-500 font-semibold">{e.category}</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-500/8 text-indigo-300 font-bold tabular-nums">{e.date}</span>
                      <span className="text-[13px] font-bold text-slate-200">{e.title}</span>
                    </div>
                    <div className="text-[12px] text-slate-400 leading-6">{e.summary}</div>
                    <div className="mt-2 flex items-center gap-2 flex-wrap">
                      {e.tags.map((t) => (
                        <span key={t} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/[0.03] text-slate-500">{t}</span>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] text-slate-600">相关品种：</span>
                      {e.affectedAssets.map((a) => (
                        <span key={a} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/8 text-indigo-400">{a}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {filteredPast.length === 0 && (
              <div className="text-center py-10 text-slate-600 text-sm">暂无匹配的历史事件</div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-[rgba(8,14,30,0.6)] border border-white/[0.04]">
            <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
              <div>
                <div className="text-[13px] font-bold text-slate-200">研报（过去）</div>
                <div className="text-[11px] text-slate-500 mt-1">用于把“过往研判/叙事”与事件与K线放在一起对照</div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  value={reportsQueryInput}
                  onChange={(e) => setReportsQueryInput(e.target.value)}
                  placeholder="研报关键词（可选）"
                  className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-[12px] text-slate-200 placeholder-slate-600 outline-none focus:border-indigo-500/50 w-56"
                />
                <button
                  onClick={() => { setReportsQuery(reportsQueryInput); loadReports(reportsQueryInput, pastAsset) }}
                  className="px-3.5 py-2 rounded-lg bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.06] text-[12px] text-slate-200 font-semibold transition-all"
                >
                  查询
                </button>
                <div className="text-[10px] text-slate-600">{reportsLoading ? "加载中..." : `${filteredReports.length}条`}</div>
              </div>
            </div>
            <div className="space-y-2">
              {filteredReports.map((r) => (
                <div key={r.id} className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] font-bold text-slate-200 break-words">{r.title}</div>
                      <div className="mt-1 text-[10px] text-slate-600 flex items-center gap-2 flex-wrap">
                        <span>来源：{r.source || "未知"}</span>
                        {r.time && <span>· {r.time}</span>}
                      </div>
                    </div>
                  </div>
                  {r.highlights.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {r.highlights.slice(0, 3).map((h, i) => (
                        <div key={i} className="text-[11px] text-slate-400 leading-6">- {h}</div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {!reportsLoading && filteredReports.length === 0 && (
                <div className="text-center py-8 text-slate-600 text-sm">暂无研报（或与当前品种不匹配）</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ==================== Upgraded Strategy Section ====================
const uid = () => Math.random().toString(36).slice(2, 8)

function makeCondition(): StrategyCondition {
  return { id: uid(), type: "indicator", value: "", operator: ">", threshold: "" }
}

function makeGroup(): ConditionGroup {
  return { id: uid(), logic: "AND", conditions: [makeCondition()] }
}

function makeStrategy(): AdvancedStrategy {
  return {
    name: "",
    exchange: "okx",
    conditionGroups: [makeGroup()],
    groupLogic: "AND",
    takeProfit: 10,
    stopLoss: 5,
    trailingStop: false,
    trailingStopPct: 3,
    positionMethod: "percent",
    positionValue: 10,
    maxPositions: 5,
    targetAssets: [],
  }
}

const inputCls = "px-3 py-2 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-sm text-foreground placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all"
const selectCls = "px-3 py-2 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-sm text-foreground outline-none appearance-none cursor-pointer"
const btnPrimary = "flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-500 to-purple-500 text-white text-sm font-semibold shadow-[0_4px_16px_rgba(99,102,241,0.2)] hover:-translate-y-0.5 transition-all whitespace-nowrap"
const btnDanger = "px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-red-500/8 text-red-400 border border-red-500/10 hover:bg-red-500/12 transition-all"

const crescatMacroFactorTemplate = [
  { id: "pmi", name: "ISM PMI", dim: "growth" as const },
  { id: "ip", name: "工业产出", dim: "growth" as const },
  { id: "retail", name: "零售销售", dim: "growth" as const },
  { id: "housing", name: "新屋开工", dim: "growth" as const },
  { id: "conf", name: "消费者信心", dim: "growth" as const },
  { id: "payroll", name: "非农就业", dim: "growth" as const },
  { id: "unemp", name: "失业率变化", dim: "growth" as const },
  { id: "curve", name: "收益率曲线(10Y-2Y)", dim: "growth" as const },
  { id: "cpi", name: "CPI", dim: "inflation" as const },
  { id: "ppi", name: "PPI", dim: "inflation" as const },
  { id: "breakeven", name: "通胀预期(Breakeven)", dim: "inflation" as const },
  { id: "oil", name: "原油/能源价格", dim: "inflation" as const },
  { id: "commodity", name: "大宗商品指数", dim: "inflation" as const },
  { id: "usd", name: "美元指数DXY", dim: "inflation" as const },
  { id: "realrate", name: "实际利率", dim: "inflation" as const },
  { id: "credit", name: "信用利差", dim: "inflation" as const },
]

const strategyBlockLibrary: Array<{ label: string; type: StrategyCondition["type"]; value: string }> = [
  { label: "RSI超卖(<30)", type: "indicator", value: "RSI超卖(<30)" },
  { label: "RSI超买(>70)", type: "indicator", value: "RSI超买(>70)" },
  { label: "MACD金叉", type: "indicator", value: "MACD金叉" },
  { label: "MACD死叉", type: "indicator", value: "MACD死叉" },
  { label: "均线金叉(5/20)", type: "indicator", value: "均线金叉(5/20)" },
  { label: "布林带上轨突破", type: "indicator", value: "布林带上轨突破" },
  { label: "成交量突破20日均量", type: "indicator", value: "成交量突破20日均量" },
  { label: "ATR波动率扩大", type: "indicator", value: "ATR波动率扩大" },
  { label: "价格条件", type: "price", value: "" },
  { label: "市场情绪", type: "sentiment", value: "" },
  { label: "因果因子", type: "causal", value: "" },
]

function normalizeTagInput(input: string): string[] {
  const dedupe = new Set<string>()
  return String(input || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .filter((tag) => {
      const key = tag.toLowerCase()
      if (dedupe.has(key)) return false
      dedupe.add(key)
      return true
    })
}

function StrategySection() {
  const { t } = useI18n()
  const [strategies, setStrategies] = useState<AdvancedStrategy[]>(() => {
    try {
      const stored = localStorage.getItem("finscope_strategies_v2")
      if (stored) return JSON.parse(stored)
    } catch { /* ignore */ }
    return []
  })
  const [editing, setEditing] = useState<AdvancedStrategy>(makeStrategy())
  const [editIdx, setEditIdx] = useState<number | null>(null)
  const [backtestIdx, setBacktestIdx] = useState<number | null>(null)
  const [backtestPeriod, setBacktestPeriod] = useState("1d")
  const [report, setReport] = useState<BacktestReport | null>(null)
  const [abCompare, setAbCompare] = useState<any | null>(null)
  const [abCompareBusy, setAbCompareBusy] = useState(false)
  const [abCompareError, setAbCompareError] = useState<string | null>(null)
  const [showReport, setShowReport] = useState(false)
  const [showTradeHistory, setShowTradeHistory] = useState(false)
  const [backtestHistory, setBacktestHistory] = useState<any[]>(() => {
    try {
      const raw = localStorage.getItem("finscope_backtest_history_v1")
      if (raw) return JSON.parse(raw)
    } catch {}
    return []
  })
  const [isReplaying, setIsReplaying] = useState(false)
  const [replaySpeed, setReplaySpeed] = useState(1)
  const [replayProgress, setReplayProgress] = useState(0)
  const [activeGroupIdx, setActiveGroupIdx] = useState(0)
  const [blockSearch, setBlockSearch] = useState("")
  const [macroFactors, setMacroFactors] = useState(() => crescatMacroFactorTemplate.map((f) => ({ ...f, value: 0, weight: 1 })))
  const [macroBusy, setMacroBusy] = useState(false)
  const [macroError, setMacroError] = useState<string | null>(null)
  const [macroResult, setMacroResult] = useState<any | null>(null)

  useEffect(() => {
    let timer: any
    if (isReplaying && replayProgress < 100) {
      timer = setInterval(() => {
        setReplayProgress(p => Math.min(100, p + (0.5 * (replaySpeed || 1))))
      }, 100)
    } else if (replayProgress >= 100) {
      setIsReplaying(false)
    }
    return () => clearInterval(timer)
  }, [isReplaying, replayProgress, replaySpeed])

  const [expandedCausalGroup, setExpandedCausalGroup] = useState<string | null>(null)
  const [assetInput, setAssetInput] = useState("")
  const [testUseExisting, setTestUseExisting] = useState(true)
  const [testUseCustom, setTestUseCustom] = useState(true)
  const [testExistingIdx, setTestExistingIdx] = useState<number>(0)
  const [testPeriod, setTestPeriod] = useState("1d")
  const [customInd, setCustomInd] = useState(() => (indiOptions[0] ? String(indiOptions[0]) : "RSI超买(>70)"))
  const [customOp, setCustomOp] = useState<StrategyCondition["operator"]>(">")
  const [customTh, setCustomTh] = useState("70")
  const [testReportExisting, setTestReportExisting] = useState<BacktestReport | null>(null)
  const [testReportCustom, setTestReportCustom] = useState<BacktestReport | null>(null)
  const [backtestLabel, setBacktestLabel] = useState("")
  const [backtestNotes, setBacktestNotes] = useState("")
  const [backtestTags, setBacktestTags] = useState("strategy,demo")
  const [backtestBusy, setBacktestBusy] = useState(false)
  const [ruleTestBusy, setRuleTestBusy] = useState(false)
  const [runError, setRunError] = useState<string | null>(null)
  const [remoteTagFilter, setRemoteTagFilter] = useState("")
  const [remoteBacktests, setRemoteBacktests] = useState<RemoteBacktestItem[]>([])
  const [remoteStats, setRemoteStats] = useState<RemoteBacktestStats | null>(null)
  const [remoteBusy, setRemoteBusy] = useState(false)
  const [remoteError, setRemoteError] = useState<string | null>(null)
  const [editingRemoteId, setEditingRemoteId] = useState<string | null>(null)
  const [editingRemoteLabel, setEditingRemoteLabel] = useState("")
  const [editingRemoteNotes, setEditingRemoteNotes] = useState("")
  const [editingRemoteTags, setEditingRemoteTags] = useState("")
  const deferredBlockSearch = useDeferredValue(blockSearch)
  const deferredRemoteTagFilter = useDeferredValue(remoteTagFilter)

  const causals = useMemo(() => {
    try {
      const stored = localStorage.getItem("finscope_causals")
      if (stored) return JSON.parse(stored) as { cause: string }[]
    } catch { /* ignore */ }
    return defaultCausals
  }, [])

  useEffect(() => {
    const maxIdx = Math.max(0, editing.conditionGroups.length - 1)
    if (activeGroupIdx > maxIdx) setActiveGroupIdx(maxIdx)
  }, [activeGroupIdx, editing.conditionGroups.length])

  const saveStrategies = (list: AdvancedStrategy[]) => {
    setStrategies(list)
    localStorage.setItem("finscope_strategies_v2", JSON.stringify(list))
  }

  const saveBacktestHistory = (items: any[]) => {
    const next = Array.isArray(items) ? items.slice(0, 50) : []
    setBacktestHistory(next)
    try {
      localStorage.setItem("finscope_backtest_history_v1", JSON.stringify(next))
    } catch {}
  }

  const addBacktestHistory = (r: BacktestReport) => {
    const item = {
      id: `bt_${Date.now()}_${Math.random().toString(16).slice(2)}`,
      ts: Date.now(),
      strategyName: r.strategyName,
      period: r.period,
      totalReturn: r.totalReturn,
      winRate: r.winRate,
      report: r,
    }
    saveBacktestHistory([item, ...backtestHistory].slice(0, 30))
  }

  const delBacktestHistory = (id: string) => {
    saveBacktestHistory(backtestHistory.filter((x) => String(x?.id || "") !== id))
  }

  const loadBacktestHistory = (item: any) => {
    const r = item?.report || null
    if (!r) return
    setReport(r)
    setShowReport(true)
    setShowTradeHistory(false)
  }

  const loadRemoteBacktests = useCallback(async (tag = "") => {
    setRemoteBusy(true)
    setRemoteError(null)
    try {
      const suffix = tag.trim() ? `?tag=${encodeURIComponent(tag.trim())}` : ""
      const [listResp, statsResp] = await Promise.all([
        fetch(`/strategy/backtests${suffix}`),
        fetch(`/strategy/backtests/stats${suffix}`),
      ])
      if (!listResp.ok || !statsResp.ok) throw new Error("remote_backtests_failed")
      const listData = await listResp.json()
      const statsData = await statsResp.json()
      setRemoteBacktests(Array.isArray(listData?.items) ? listData.items : [])
      setRemoteStats(statsData?.stats || null)
    } catch {
      setRemoteError("后端回测存档读取失败")
      setRemoteBacktests([])
      setRemoteStats(null)
    } finally {
      setRemoteBusy(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadRemoteBacktests(deferredRemoteTagFilter)
    }, 260)
    return () => window.clearTimeout(timer)
  }, [deferredRemoteTagFilter, loadRemoteBacktests])

  const removeRemoteBacktest = async (id: string) => {
    try {
      const r = await fetch(`/strategy/backtests/${encodeURIComponent(id)}`, { method: "DELETE" })
      if (!r.ok) throw new Error("delete_failed")
      loadRemoteBacktests(remoteTagFilter)
    } catch {
      setRemoteError("删除后端回测存档失败")
    }
  }

  const startEditRemoteBacktest = (item: RemoteBacktestItem) => {
    setEditingRemoteId(item.id)
    setEditingRemoteLabel(item.label || "")
    setEditingRemoteNotes(item.notes || "")
    setEditingRemoteTags(Array.isArray(item.tags) ? item.tags.join(",") : "")
  }

  const cancelEditRemoteBacktest = () => {
    setEditingRemoteId(null)
    setEditingRemoteLabel("")
    setEditingRemoteNotes("")
    setEditingRemoteTags("")
  }

  const loadRemoteBacktestToEditor = (item: RemoteBacktestItem) => {
    if (!item.strategy) {
      setRemoteError("该回测存档不包含可复用的策略定义")
      return
    }
    setEditIdx(null)
    setEditing(item.strategy)
    setBacktestPeriod(String(item.timeframe || "1d"))
    setBacktestLabel(item.label || "")
    setBacktestNotes(item.notes || "")
    setBacktestTags(Array.isArray(item.tags) ? item.tags.join(",") : "")
    setRemoteError(null)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const saveRemoteBacktestEdit = async () => {
    if (!editingRemoteId) return
    try {
      const r = await fetch(`/strategy/backtests/${encodeURIComponent(editingRemoteId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: editingRemoteLabel.trim(),
          notes: editingRemoteNotes.trim(),
          tags: normalizeTagInput(editingRemoteTags),
        }),
      })
      if (!r.ok) throw new Error("patch_failed")
      cancelEditRemoteBacktest()
      loadRemoteBacktests(remoteTagFilter)
    } catch {
      setRemoteError("更新后端回测存档失败")
    }
  }

  const addBlockToActiveGroup = (cond: StrategyCondition) => {
    const gIdx = Math.max(0, Math.min(editing.conditionGroups.length - 1, activeGroupIdx))
    const groups = [...editing.conditionGroups]
    const target = { ...groups[gIdx] }
    target.conditions = [...target.conditions, cond]
    groups[gIdx] = target
    setEditing({ ...editing, conditionGroups: groups })
  }

  const moveCondition = (gIdx: number, cIdx: number, dir: -1 | 1) => {
    const groups = [...editing.conditionGroups]
    const target = { ...groups[gIdx] }
    const nextIdx = cIdx + dir
    if (nextIdx < 0 || nextIdx >= target.conditions.length) return
    const conds = [...target.conditions]
    const tmp = conds[cIdx]
    conds[cIdx] = conds[nextIdx]
    conds[nextIdx] = tmp
    target.conditions = conds
    groups[gIdx] = target
    setEditing({ ...editing, conditionGroups: groups })
  }

  const evalMacro = async () => {
    setMacroBusy(true)
    setMacroError(null)
    try {
      const r = await fetch("/api/strategy/macro/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factors: macroFactors }),
      })
      if (!r.ok) throw new Error("http")
      const data = await r.json()
      setMacroResult(data)
    } catch {
      setMacroError("宏观模型评估失败（检查后端是否启动）")
      setMacroResult(null)
    } finally {
      setMacroBusy(false)
    }
  }

  const parseMetric = (value: any, fallback: number) => {
    if (typeof value === "number" && Number.isFinite(value)) return value
    if (typeof value === "string") {
      const t = value.trim()
      if (!t) return fallback
      if (t.toLowerCase() === "infinity") return Number.POSITIVE_INFINITY
      const n = Number.parseFloat(t.replace(/%/g, ""))
      if (Number.isFinite(n)) return n
    }
    return fallback
  }

  const mergeRemoteBacktestReport = (base: BacktestReport, data: any, strategyName: string, period: string): BacktestReport => {
    const summary = data?.summary || {}
    const trades = Array.isArray(data?.trades) ? data.trades : []
    const sellTrades = trades.filter((t: any) => String(t?.type || "") === "sell")
    const winTradesCount = sellTrades.filter((t: any) => Number.isFinite(t?.entryPrice) && Number.isFinite(t?.price) && Number(t.price) > Number(t.entryPrice)).length
    const lossTradesCount = Math.max(0, sellTrades.length - winTradesCount)
    const equityCurve = Array.isArray(data?.equityCurve)
      ? data.equityCurve.map((x: any) => Number(x?.value)).filter((v: number) => Number.isFinite(v))
      : base.equityCurve

    return {
      ...base,
      strategyName: strategyName || base.strategyName,
      period: period || base.period,
      totalTrades: parseMetric(summary.tradeCount, sellTrades.length || base.totalTrades),
      winTrades: parseMetric(summary.winTrades, winTradesCount || base.winTrades),
      lossTrades: parseMetric(summary.lossTrades, lossTradesCount || base.lossTrades),
      winRate: parseMetric(summary.winRate, base.winRate),
      totalReturn: parseMetric(summary.totalReturn, base.totalReturn),
      annualizedReturn: parseMetric(summary.annualizedReturn, base.annualizedReturn),
      sharpeRatio: parseMetric(summary.sharpe, base.sharpeRatio),
      sortinoRatio: parseMetric(summary.sortino, base.sortinoRatio),
      calmarRatio: parseMetric(summary.calmar, base.calmarRatio),
      maxDrawdown: parseMetric(summary.maxDrawdown, base.maxDrawdown),
      profitLossRatio: parseMetric(summary.profitFactor, base.profitLossRatio),
      expectancy: parseMetric(summary.expectancy, base.expectancy),
      avgWin: parseMetric(summary.avgWinPct, base.avgWin),
      avgLoss: parseMetric(summary.avgLossPct, base.avgLoss),
      largestWin: parseMetric(summary.largestWinPct, base.largestWin),
      largestLoss: parseMetric(summary.largestLossPct, base.largestLoss),
      consecutiveWins: parseMetric(summary.consecutiveWins, base.consecutiveWins),
      consecutiveLosses: parseMetric(summary.consecutiveLosses, base.consecutiveLosses),
      avgHoldingDays: parseMetric(summary.avgHoldingBars ?? data?.meta?.avgHoldingBars, base.avgHoldingDays),
      equityCurve: equityCurve.length ? equityCurve : base.equityCurve,
      aiAnalysis: String(data?.aiAnalysis || base.aiAnalysis || ""),
      warnings: Array.isArray(data?.warnings) ? data.warnings : (base.warnings || []),
      raw: data,
    }
  }

  const saveStrategy = () => {
    if (!editing.name.trim()) return
    if (editIdx !== null) {
      const arr = [...strategies]
      arr[editIdx] = editing
      saveStrategies(arr)
      setEditIdx(null)
    } else {
      saveStrategies([...strategies, editing])
    }
    setEditing(makeStrategy())
  }

  const editStrategy = (idx: number) => {
    setEditing({ ...strategies[idx] })
    setEditIdx(idx)
  }

  const duplicateStrategy = (idx: number) => {
    const s = { ...strategies[idx], name: strategies[idx].name + " (副本)" }
    saveStrategies([...strategies, s])
  }

  const delStrategy = (idx: number) => {
    const arr = [...strategies]; arr.splice(idx, 1); saveStrategies(arr)
    if (editIdx === idx) { setEditIdx(null); setEditing(makeStrategy()) }
  }

  // Condition group management
  const addGroup = () => {
    setEditing({ ...editing, conditionGroups: [...editing.conditionGroups, makeGroup()] })
  }

  const removeGroup = (gIdx: number) => {
    const groups = editing.conditionGroups.filter((_, i) => i !== gIdx)
    setEditing({ ...editing, conditionGroups: groups.length > 0 ? groups : [makeGroup()] })
  }

  const updateGroupLogic = (gIdx: number, logic: "AND" | "OR") => {
    const groups = [...editing.conditionGroups]
    groups[gIdx] = { ...groups[gIdx], logic }
    setEditing({ ...editing, conditionGroups: groups })
  }

  const addCondition = (gIdx: number) => {
    const groups = [...editing.conditionGroups]
    groups[gIdx] = { ...groups[gIdx], conditions: [...groups[gIdx].conditions, makeCondition()] }
    setEditing({ ...editing, conditionGroups: groups })
  }

  const removeCondition = (gIdx: number, cIdx: number) => {
    const groups = [...editing.conditionGroups]
    const conds = groups[gIdx].conditions.filter((_, i) => i !== cIdx)
    groups[gIdx] = { ...groups[gIdx], conditions: conds.length > 0 ? conds : [makeCondition()] }
    setEditing({ ...editing, conditionGroups: groups })
  }

  const updateCondition = (gIdx: number, cIdx: number, patch: Partial<StrategyCondition>) => {
    const groups = [...editing.conditionGroups]
    const conds = [...groups[gIdx].conditions]
    conds[cIdx] = { ...conds[cIdx], ...patch }
    groups[gIdx] = { ...groups[gIdx], conditions: conds }
    setEditing({ ...editing, conditionGroups: groups })
  }

  const addTargetAsset = () => {
    if (!assetInput.trim() || editing.targetAssets.includes(assetInput.trim())) return
    setEditing({ ...editing, targetAssets: [...editing.targetAssets, assetInput.trim()] })
    setAssetInput("")
  }

  const removeTargetAsset = (a: string) => {
    setEditing({ ...editing, targetAssets: editing.targetAssets.filter((x) => x !== a) })
  }

  const runBacktest = async () => {
    if (backtestIdx === null || backtestIdx >= strategies.length) {
      setRunError("请先选择一个策略再执行回测")
      return
    }
    setBacktestBusy(true)
    setRunError(null)
    try {
      const strategyName = strategies[backtestIdx].name || "未命名策略"
      const r = await fetch("/api/strategy/backtest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: "BTCUSDT",
          timeframe: backtestPeriod,
          label: backtestLabel.trim() || `${strategyName} · ${backtestPeriod}`,
          notes: backtestNotes.trim(),
          tags: normalizeTagInput(backtestTags),
          strategy: strategies[backtestIdx],
          save: true,
        })
      })
      if (!r.ok) throw new Error("backtest_failed")
      const data = await r.json()
      const base = runBacktestEngine(strategies[backtestIdx], backtestPeriod)
      const out = mergeRemoteBacktestReport(base, data, strategies[backtestIdx].name || base.strategyName, backtestPeriod)
      setReport(out)
      setShowReport(true)
      setShowTradeHistory(false)
      addBacktestHistory(out)
      loadRemoteBacktests(remoteTagFilter)
    } catch {
      const r = runBacktestEngine(strategies[backtestIdx], backtestPeriod)
      setReport(r)
      setShowReport(true)
      setShowTradeHistory(false)
      addBacktestHistory(r)
      setRunError("后端回测失败，已回退到前端模拟回测结果")
    } finally {
      setBacktestBusy(false)
    }
  }

  const runAdaptiveCompare = async () => {
    if (backtestIdx === null || backtestIdx >= strategies.length) {
      setAbCompareError("请先选择一个策略再执行 A/B 对比")
      return
    }
    setAbCompareBusy(true)
    setAbCompareError(null)
    try {
      const r = await fetch("/api/strategy/backtest/ab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: "BTCUSDT",
          timeframe: backtestPeriod,
          strategy: strategies[backtestIdx],
          adaptive_profile: "balanced",
        }),
      })
      if (!r.ok) throw new Error("ab_backtest_failed")
      const data = await r.json()
      setAbCompare(data)
    } catch {
      setAbCompare(null)
      setAbCompareError("A/B 对比失败，请确认后端已更新并重启")
    } finally {
      setAbCompareBusy(false)
    }
  }

  const runRuleTest = async () => {
    setRuleTestBusy(true)
    try {
      if (testUseExisting && strategies.length) {
        const idx = Math.max(0, Math.min(strategies.length - 1, testExistingIdx))
        try {
          const r = await fetch("/api/strategy/backtest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              symbol: "BTC",
              timeframe: testPeriod,
              strategy: strategies[idx]
            })
          })
          if (!r.ok) throw new Error("backtest_failed")
          const data = await r.json()
          const base = runBacktestEngine(strategies[idx], testPeriod)
          setTestReportExisting(mergeRemoteBacktestReport(base, data, strategies[idx].name || base.strategyName, testPeriod))
        } catch {
          setTestReportExisting(runBacktestEngine(strategies[idx], testPeriod))
        }
      } else {
        setTestReportExisting(null)
      }

      if (testUseCustom) {
        const temp: AdvancedStrategy = {
          name: "自定义规则测试",
          exchange: "binance",
          groupLogic: "AND",
          conditionGroups: [
            {
              id: `g_${Date.now()}`,
              logic: "AND",
              conditions: [
                {
                  id: `c_${Date.now()}`,
                  type: "indicator",
                  value: String(customInd || ""),
                  operator: customOp,
                  threshold: String(customTh || ""),
                },
              ],
            },
          ],
          takeProfit: 8,
          stopLoss: 4,
          trailingStop: false,
          trailingStopPct: 2,
          positionMethod: "fixed",
          positionValue: 1000,
          maxPositions: 5,
          targetAssets: [],
        }
        try {
          const r = await fetch("/api/strategy/backtest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              symbol: "BTC",
              timeframe: testPeriod,
              strategy: temp
            })
          })
          if (!r.ok) throw new Error("backtest_failed")
          const data = await r.json()
          const base = runBacktestEngine(temp, testPeriod)
          setTestReportCustom(mergeRemoteBacktestReport(base, data, temp.name || base.strategyName, testPeriod))
        } catch {
          setTestReportCustom(runBacktestEngine(temp, testPeriod))
        }
      } else {
        setTestReportCustom(null)
      }
    } finally {
      setRuleTestBusy(false)
    }
  }

  const exTagMap: Record<string, { cls: string; label: string }> = {
    okx: { cls: "bg-orange-500/8 text-orange-400", label: "OKX" },
    binance: { cls: "bg-yellow-500/8 text-yellow-400", label: "Binance" },
    traditional: { cls: "bg-indigo-500/8 text-blue-300", label: "传统交易所" },
    forex: { cls: "bg-yellow-500/8 text-yellow-400", label: "外汇" },
    commodity: { cls: "bg-green-500/8 text-green-400", label: "商品" },
    cn: { cls: "bg-pink-500/8 text-pink-400", label: "A股/港股" },
    us: { cls: "bg-blue-500/8 text-blue-400", label: "美股" },
    futures: { cls: "bg-purple-500/8 text-purple-400", label: "期货" },
  }

  const conditionCount = editing.conditionGroups.reduce((s, g) => s + g.conditions.length, 0)
  const normalizedBlockSearch = deferredBlockSearch.trim().toLowerCase()
  const filteredStrategyBlocks = useMemo(
    () => strategyBlockLibrary.filter((b) => !normalizedBlockSearch || b.label.toLowerCase().includes(normalizedBlockSearch)),
    [normalizedBlockSearch],
  )
  const equityBars = useMemo(() => {
    if (!report || !Array.isArray(report.equityCurve) || report.equityCurve.length === 0) return []
    const min = Math.min(...report.equityCurve)
    const max = Math.max(...report.equityCurve)
    const range = max - min || 1
    return report.equityCurve.map((value, i) => ({
      key: i,
      isUp: i === 0 || value >= report.equityCurve[i - 1],
      height: Math.max(2, ((value - min) / range) * 100),
    }))
  }, [report])
  const dayKey = new Date().toISOString().slice(0, 10)
  const dailyFactors = useMemo(() => {
    try {
      const cached = localStorage.getItem(`finscope_daily_factors_${dayKey}`)
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Array.isArray(parsed) && parsed.length) return parsed.map((x) => String(x)).filter(Boolean).slice(0, 40)
      }
    } catch {}
    const poolRaw = [
      ...(Array.isArray(indicatorNewElements) ? indicatorNewElements : []),
      ...(Array.isArray(indiOptions) ? indiOptions : []),
      ...(Array.isArray(causalFactorOptions) ? causalFactorOptions.flatMap((g) => Array.isArray(g?.items) ? g.items : []) : []),
    ]
    const pool = Array.from(new Set(poolRaw.map((x) => String(x)).filter(Boolean))).slice(0, 500)
    let seed = Number(dayKey.split("-").join("")) || Date.now()
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280
      return seed / 233280
    }
    const shuffled = [...pool].sort(() => rnd() - 0.5)
    const out = shuffled.slice(0, 18).map((x) => `✨ 今日新因子：${x}`)
    try { localStorage.setItem(`finscope_daily_factors_${dayKey}`, JSON.stringify(out)) } catch {}
    return out
  }, [dayKey])

  return (
    <div className="space-y-5">
      {dailyFactors.length > 0 && (
        <div className="glass-card relative rounded-2xl p-4 sm:p-5 overflow-hidden">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="text-[12px] font-bold text-foreground flex items-center gap-2">
              <Radio className="w-4 h-4 text-indigo-400" />
              {t("strategy.dailyFactors.title")}
            </div>
            <div className="text-[10px] text-slate-500 font-semibold tabular-nums">{dayKey}</div>
          </div>
          <div className="overflow-hidden rounded-xl border border-[color:var(--finstar-border-soft)] bg-white/[0.01]">
            <div className="animate-ticker flex items-center gap-6 whitespace-nowrap px-4 py-2">
              {[...dailyFactors, ...dailyFactors].map((t, i) => (
                <span key={`${t}_${i}`} className="text-[11px] font-semibold text-slate-300">
                  {t}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-2 text-[10px] text-slate-600">{t("strategy.dailyFactors.desc")}</div>
        </div>
      )}

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-400" />
            规则有效性快速测试
          </h3>
          <div className="flex items-center gap-2">
            <select value={testPeriod} onChange={(e) => setTestPeriod(e.target.value)} className={selectCls}>
              {[
                { value: "1d", label: "1天" },
                { value: "7d", label: "7天" },
                { value: "30d", label: "30天" },
                { value: "90d", label: "90天" },
              ].map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
            <button
              onClick={runRuleTest}
              disabled={ruleTestBusy}
              className={`px-3.5 py-2 rounded-lg border text-[12px] font-semibold transition-all ${ruleTestBusy ? "bg-slate-500/10 border-slate-500/20 text-slate-500 cursor-not-allowed" : "bg-white/[0.02] hover:bg-white/[0.04] border-white/[0.06] text-slate-200"}`}
            >
              {ruleTestBusy ? "对比中..." : "运行对比"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-black/25 border border-white/[0.05]">
            <div className="flex items-center justify-between mb-3">
              <div className="text-[12px] font-bold text-slate-200">现有策略</div>
              <button onClick={() => setTestUseExisting((v) => !v)} className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${testUseExisting ? "bg-white/[0.02] text-slate-200 border-white/[0.08]" : "bg-white/[0.01] text-slate-600 border-white/[0.04]"}`}>
                {testUseExisting ? "启用" : "阻隔"}
              </button>
            </div>
            {testUseExisting ? (
              <>
                <select value={String(testExistingIdx)} onChange={(e) => setTestExistingIdx(Number(e.target.value) || 0)} className={selectCls}>
                  {strategies.length ? strategies.map((s, i) => <option key={i} value={String(i)}>{s.name || `策略${i + 1}`}</option>) : <option value="0">暂无策略</option>}
                </select>
                {testReportExisting && (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.05]">
                      <div className="text-slate-600">胜率</div>
                      <div className="text-slate-200 font-black tabular-nums">{Math.round(testReportExisting.winRate)}%</div>
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.05]">
                      <div className="text-slate-600">总收益</div>
                      <div className="text-slate-200 font-black tabular-nums">{testReportExisting.totalReturn.toFixed(1)}%</div>
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.05]">
                      <div className="text-slate-600">回撤</div>
                      <div className="text-slate-200 font-black tabular-nums">{testReportExisting.maxDrawdown.toFixed(1)}%</div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-[11px] text-slate-600">已阻隔现有策略</div>
            )}
          </div>

          <div className="p-4 rounded-xl bg-black/25 border border-white/[0.05]">
            <div className="flex items-center justify-between mb-3">
              <div className="text-[12px] font-bold text-slate-200">自定义规则</div>
              <button onClick={() => setTestUseCustom((v) => !v)} className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${testUseCustom ? "bg-white/[0.02] text-slate-200 border-white/[0.08]" : "bg-white/[0.01] text-slate-600 border-white/[0.04]"}`}>
                {testUseCustom ? "启用" : "阻隔"}
              </button>
            </div>
            {testUseCustom ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select value={customInd} onChange={(e) => setCustomInd(e.target.value)} className={selectCls}>
                    {indiOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select value={customOp} onChange={(e) => setCustomOp(e.target.value as any)} className={selectCls}>
                    {([">", "<", ">=", "<=", "="] as const).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <input value={customTh} onChange={(e) => setCustomTh(e.target.value)} className={inputCls} placeholder="阈值" />
                </div>
                {testReportCustom && (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.05]">
                      <div className="text-slate-600">胜率</div>
                      <div className="text-slate-200 font-black tabular-nums">{Math.round(testReportCustom.winRate)}%</div>
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.05]">
                      <div className="text-slate-600">总收益</div>
                      <div className="text-slate-200 font-black tabular-nums">{testReportCustom.totalReturn.toFixed(1)}%</div>
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.05]">
                      <div className="text-slate-600">回撤</div>
                      <div className="text-slate-200 font-black tabular-nums">{testReportCustom.maxDrawdown.toFixed(1)}%</div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-[11px] text-slate-600">已阻隔自定义规则</div>
            )}
          </div>
        </div>
        <div className="mt-3 text-[10px] text-slate-600">用于快速对比“现有策略 vs 自定义规则”的表现；优先使用后端真实K线逐根回测，失败时会自动回退到前端模拟版用于对比。</div>
      </div>

      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-500/10">
        <div className="absolute inset-0 bg-gradient-to-r from-indigo-500/[0.06] via-purple-500/[0.04] to-indigo-500/[0.06]" />
        <div className="relative flex items-center gap-4 p-5 sm:p-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-[0_4px_20px_rgba(99,102,241,0.25)] shrink-0">
            <Zap className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-bold mb-1">⚡ 高级策略买入编辑器 Pro</h2>
            <p className="text-[12px] text-slate-400">多条件AND/OR逻辑组合 · 止盈止损 · 仓位管理 · 多周期回测 · 专业报告</p>
          </div>
          <div className="hidden sm:flex items-center gap-3">
            <div className="text-center">
              <div className="text-lg font-black text-indigo-400">{strategies.length}</div>
              <div className="text-[9px] text-slate-500 font-medium">策略数</div>
            </div>
            <div className="w-px h-8 bg-white/[0.06]" />
            <div className="text-center">
              <div className="text-lg font-black text-purple-400">{conditionCount}</div>
              <div className="text-[9px] text-slate-500 font-medium">当前条件</div>
            </div>
          </div>
        </div>
      </div>

      {/* Strategy Editor */}
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-indigo-400" />
            {editIdx !== null ? "编辑策略" : "创建新策略"}
          </h3>
          {editIdx !== null && (
            <button onClick={() => { setEditIdx(null); setEditing(makeStrategy()) }} className="text-[11px] text-slate-500 hover:text-slate-300 transition-all">
              取消编辑
            </button>
          )}
        </div>

        {/* Basic Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-5">
          <input
            value={editing.name}
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            placeholder="策略名称（如：美联储降息+MACD金叉+恐慌筑底多头策略）"
            className={`${inputCls} col-span-1 sm:col-span-2`}
          />
          <select value={editing.exchange} onChange={(e) => setEditing({ ...editing, exchange: e.target.value })} className={selectCls}>
            {exchangeOptions.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
          </select>
          <div className="flex gap-2 items-center">
            <span className="text-[11px] text-slate-500 whitespace-nowrap">组间逻辑：</span>
            {(["AND", "OR"] as const).map((l) => (
              <button key={l} onClick={() => setEditing({ ...editing, groupLogic: l })} className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${editing.groupLogic === l ? (l === "AND" ? "bg-blue-500/15 text-blue-300 border border-blue-500/25" : "bg-amber-500/15 text-amber-300 border border-amber-500/25") : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-5 rounded-2xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
            <div>
              <div className="text-[12px] font-bold text-foreground flex items-center gap-2">
                <Puzzle className="w-4 h-4 text-indigo-400" />
                {t("strategy.blocks.title")}
              </div>
              <div className="text-[10px] text-slate-500 mt-1">{t("strategy.blocks.desc")}</div>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
              <input
                value={blockSearch}
                onChange={(e) => {
                  const next = e.target.value
                  startTransition(() => setBlockSearch(next))
                }}
                placeholder={t("strategy.blocks.searchPlaceholder")}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[12px] text-foreground placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-4">
            <div className="text-[10px] text-slate-500 font-semibold">{t("strategy.blocks.currentGroup")}</div>
            <div className="flex flex-wrap gap-1.5">
              {editing.conditionGroups.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveGroupIdx(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${activeGroupIdx === idx ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border-[color:var(--finstar-border-soft)] hover:bg-white/[0.04]"}`}
                >
                  组{idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {filteredStrategyBlocks.map((b) => (
              <button
                key={b.label}
                onClick={() => addBlockToActiveGroup({ id: uid(), type: b.type, value: b.value, operator: ">", threshold: "" })}
                className="p-2.5 rounded-xl bg-white/[0.02] border border-[color:var(--finstar-border-soft)] hover:bg-white/[0.04] hover:border-indigo-500/20 transition-all text-left"
              >
                <div className="text-[11px] font-extrabold text-slate-300">{b.label}</div>
                <div className="text-[9px] text-slate-600 mt-1">点击添加</div>
              </button>
            ))}
          </div>

          {normalizedBlockSearch && filteredStrategyBlocks.length === 0 && (
            <div className="mt-3 text-[10px] text-slate-600">
              {t("strategy.blocks.notFoundTip")}
            </div>
          )}
        </div>

        {/* Condition Groups */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-[12px] font-bold text-slate-400 uppercase tracking-wider">条件组（{editing.conditionGroups.length}组 · {conditionCount}条件）</h4>
            <button onClick={addGroup} className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-500/[0.06] text-indigo-400 border border-indigo-500/10 hover:bg-indigo-500/12 transition-all">
              <Plus className="w-3 h-3" /> 添加条件组
            </button>
          </div>

          <div className="space-y-3">
            {editing.conditionGroups.map((group, gIdx) => (
              <div key={group.id} onClick={() => setActiveGroupIdx(gIdx)} className={`relative p-4 rounded-xl bg-[var(--finstar-panel)] border transition-all ${activeGroupIdx === gIdx ? "border-indigo-500/30 shadow-[0_0_18px_rgba(99,102,241,0.08)]" : "border-[color:var(--finstar-border-soft)]"}`}>
                {/* Group header */}
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-slate-500 bg-white/[0.04] px-2 py-0.5 rounded">组 {gIdx + 1}</span>
                    <span className="text-[10px] text-slate-600">组内逻辑：</span>
                    {(["AND", "OR"] as const).map((l) => (
                      <button key={l} onClick={() => updateGroupLogic(gIdx, l)} className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${group.logic === l ? (l === "AND" ? "bg-blue-500/15 text-blue-300" : "bg-amber-500/15 text-amber-300") : "text-slate-600 hover:text-slate-400"}`}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => addCondition(gIdx)} className="px-2 py-0.5 rounded text-[10px] font-medium text-indigo-400 hover:bg-indigo-500/[0.06] transition-all">
                      +条件
                    </button>
                    <button onClick={() => removeGroup(gIdx)} className="px-2 py-0.5 rounded text-[10px] font-medium text-red-400 hover:bg-red-500/[0.06] transition-all">
                      删除组
                    </button>
                  </div>
                </div>

                {/* Conditions */}
                <div className="space-y-2">
                  {group.conditions.map((cond, cIdx) => (
                    <div key={cond.id} className="flex flex-wrap items-center gap-2">
                      {cIdx > 0 && (
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded ${group.logic === "AND" ? "bg-blue-500/10 text-blue-400" : "bg-amber-500/10 text-amber-400"}`}>
                          {group.logic}
                        </span>
                      )}
                      <select
                        value={cond.type}
                        onChange={(e) => updateCondition(gIdx, cIdx, { type: e.target.value as StrategyCondition["type"], value: "" })}
                        className="px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground outline-none appearance-none cursor-pointer"
                      >
                        <option value="indicator">技术指标</option>
                        <option value="sentiment">市场情绪</option>
                        <option value="causal">因果因子</option>
                        <option value="factor">通用因子</option>
                        <option value="price">价格条件</option>
                      </select>

                      {cond.type === "indicator" && (
                        <select value={cond.value} onChange={(e) => updateCondition(gIdx, cIdx, { value: e.target.value })} className="flex-1 min-w-[140px] px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground outline-none appearance-none cursor-pointer">
                          <option value="">选择指标信号</option>
                          {indiOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      )}

                      {cond.type === "sentiment" && (
                        <select value={cond.value} onChange={(e) => updateCondition(gIdx, cIdx, { value: e.target.value })} className="flex-1 min-w-[140px] px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground outline-none appearance-none cursor-pointer">
                          <option value="">选择情绪条件</option>
                          {sentiOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      )}

                      {cond.type === "causal" && (
                        <div className="relative flex-1 min-w-[140px]">
                          <select value={cond.value} onChange={(e) => updateCondition(gIdx, cIdx, { value: e.target.value })} className="w-full px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground outline-none appearance-none cursor-pointer">
                            <option value="">选择因果因子</option>
                            {causalFactorOptions.map((g) => (
                              <optgroup key={g.group} label={g.group}>
                                {g.items.map((item) => <option key={item} value={item}>{item}</option>)}
                              </optgroup>
                            ))}
                            {causals.map((c, i) => <option key={`custom-${i}`} value={c.cause}>[自定义] {c.cause}</option>)}
                          </select>
                        </div>
                      )}

                      {cond.type === "factor" && (
                        <div className="flex items-center gap-1.5 flex-1 min-w-[260px]">
                          <input
                            value={cond.value}
                            onChange={(e) => updateCondition(gIdx, cIdx, { value: e.target.value })}
                            placeholder="输入任意因子关键词（如：监管利空、产业政策、链上异动）"
                            className="flex-1 min-w-[140px] px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground placeholder-slate-600 outline-none"
                          />
                          <select
                            value={cond.operator}
                            onChange={(e) => updateCondition(gIdx, cIdx, { operator: e.target.value as StrategyCondition["operator"] })}
                            className="px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground outline-none appearance-none cursor-pointer"
                          >
                            <option value=">">强度 &gt;</option>
                            <option value=">=">强度 &gt;=</option>
                            <option value="<">强度 &lt;</option>
                            <option value="<=">强度 &lt;=</option>
                            <option value="=">强度 =</option>
                          </select>
                          <input
                            value={cond.threshold || ""}
                            onChange={(e) => updateCondition(gIdx, cIdx, { threshold: e.target.value })}
                            placeholder="阈值(默认0)"
                            className="w-24 px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground placeholder-slate-600 outline-none"
                          />
                        </div>
                      )}

                      {cond.type === "price" && (
                        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                          <span className="text-[11px] text-slate-500">价格</span>
                          <select value={cond.operator} onChange={(e) => updateCondition(gIdx, cIdx, { operator: e.target.value as StrategyCondition["operator"] })} className="px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground outline-none appearance-none cursor-pointer">
                            <option value=">">大于</option>
                            <option value="<">小于</option>
                            <option value=">=">大于等于</option>
                            <option value="<=">小于等于</option>
                          </select>
                          <input
                            value={cond.threshold || ""}
                            onChange={(e) => updateCondition(gIdx, cIdx, { threshold: e.target.value })}
                            placeholder="价格值"
                            className="flex-1 px-2 py-1.5 rounded-lg bg-[var(--finstar-input)] border border-[color:var(--finstar-border-soft)] text-[11px] text-foreground placeholder-slate-600 outline-none"
                          />
                        </div>
                      )}

                      <button
                        onClick={() => moveCondition(gIdx, cIdx, -1)}
                        disabled={cIdx === 0}
                        className="p-1 rounded text-slate-500/60 hover:text-slate-300 hover:bg-white/[0.04] transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => moveCondition(gIdx, cIdx, 1)}
                        disabled={cIdx === group.conditions.length - 1}
                        className="p-1 rounded text-slate-500/60 hover:text-slate-300 hover:bg-white/[0.04] transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => removeCondition(gIdx, cIdx)} className="p-1 rounded text-red-500/50 hover:text-red-400 hover:bg-red-500/[0.06] transition-all">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Group connector */}
                {gIdx < editing.conditionGroups.length - 1 && (
                  <div className="flex items-center justify-center mt-3 -mb-1">
                    <span className={`text-[10px] font-black px-3 py-1 rounded-full ${editing.groupLogic === "AND" ? "bg-blue-500/10 text-blue-400 border border-blue-500/15" : "bg-amber-500/10 text-amber-400 border border-amber-500/15"}`}>
                      {editing.groupLogic}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Target Assets */}
        <div className="mb-5">
          <h4 className="text-[12px] font-bold text-slate-400 uppercase tracking-wider mb-2">目标品种</h4>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {editing.targetAssets.map((a) => (
              <span key={a} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/15">
                {a}
                <button onClick={() => removeTargetAsset(a)} className="text-indigo-400/50 hover:text-red-400 transition-all"><X className="w-3 h-3" /></button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input value={assetInput} onChange={(e) => setAssetInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTargetAsset()} placeholder="输入品种名（如 BTC、黄金）" className={`${inputCls} flex-1 text-[12px]`} />
            <button onClick={addTargetAsset} className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-500/[0.06] text-indigo-400 border border-indigo-500/10 hover:bg-indigo-500/12 transition-all">添加</button>
          </div>
        </div>

        {/* Risk Management */}
        <div className="mb-5">
          <h4 className="text-[12px] font-bold text-slate-400 uppercase tracking-wider mb-3">风险管理</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Take Profit */}
            <div className="p-3 rounded-xl bg-[rgba(8,14,30,0.5)] border border-white/[0.04]">
              <div className="flex items-center gap-1.5 mb-2">
                <Target className="w-3.5 h-3.5 text-green-400" />
                <span className="text-[11px] font-semibold text-green-400">止盈</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input type="number" value={editing.takeProfit} onChange={(e) => setEditing({ ...editing, takeProfit: +e.target.value })} className={`${inputCls} flex-1 text-[12px] text-center`} min={0} max={100} step={0.5} />
                <span className="text-[11px] text-slate-500">%</span>
              </div>
            </div>

            {/* Stop Loss */}
            <div className="p-3 rounded-xl bg-[rgba(8,14,30,0.5)] border border-white/[0.04]">
              <div className="flex items-center gap-1.5 mb-2">
                <Shield className="w-3.5 h-3.5 text-red-400" />
                <span className="text-[11px] font-semibold text-red-400">止损</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input type="number" value={editing.stopLoss} onChange={(e) => setEditing({ ...editing, stopLoss: +e.target.value })} className={`${inputCls} flex-1 text-[12px] text-center`} min={0} max={100} step={0.5} />
                <span className="text-[11px] text-slate-500">%</span>
              </div>
            </div>

            {/* Trailing Stop */}
            <div className="p-3 rounded-xl bg-[rgba(8,14,30,0.5)] border border-white/[0.04]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-amber-400">追踪止损</span>
                <button onClick={() => setEditing({ ...editing, trailingStop: !editing.trailingStop })} className={`w-8 h-4.5 rounded-full transition-all relative ${editing.trailingStop ? "bg-green-500" : "bg-slate-700"}`}>
                  <span className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white transition-all shadow ${editing.trailingStop ? "left-[18px]" : "left-0.5"}`} />
                </button>
              </div>
              {editing.trailingStop && (
                <div className="flex items-center gap-1.5">
                  <input type="number" value={editing.trailingStopPct} onChange={(e) => setEditing({ ...editing, trailingStopPct: +e.target.value })} className={`${inputCls} flex-1 text-[12px] text-center`} min={0} max={50} step={0.5} />
                  <span className="text-[11px] text-slate-500">%</span>
                </div>
              )}
            </div>

            {/* Max Positions */}
            <div className="p-3 rounded-xl bg-[rgba(8,14,30,0.5)] border border-white/[0.04]">
              <div className="flex items-center gap-1.5 mb-2">
                <BarChart3 className="w-3.5 h-3.5 text-indigo-400" />
                <span className="text-[11px] font-semibold text-indigo-400">最大持仓数</span>
              </div>
              <input type="number" value={editing.maxPositions} onChange={(e) => setEditing({ ...editing, maxPositions: +e.target.value })} className={`${inputCls} w-full text-[12px] text-center`} min={1} max={50} />
            </div>
          </div>
        </div>

        {/* Position Sizing */}
        <div className="mb-5">
          <h4 className="text-[12px] font-bold text-slate-400 uppercase tracking-wider mb-3">仓位管理</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {positionMethods.map((pm) => (
              <button key={pm.value} onClick={() => setEditing({ ...editing, positionMethod: pm.value })} className={`p-3 rounded-xl text-left transition-all border ${editing.positionMethod === pm.value ? "bg-indigo-500/[0.08] border-indigo-500/20" : "bg-[var(--finstar-panel)] border-[color:var(--finstar-border-soft)] hover:bg-white/[0.03]"}`}>
                <div className={`text-[12px] font-bold mb-0.5 ${editing.positionMethod === pm.value ? "text-indigo-300" : "text-slate-300"}`}>{pm.label}</div>
                <div className="text-[10px] text-slate-500">{pm.desc}</div>
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="text-[11px] text-slate-500">
              {editing.positionMethod === "fixed" ? "固定金额 ($)：" : editing.positionMethod === "percent" ? "资金占比 (%)：" : editing.positionMethod === "kelly" ? "凯利系数上限 (%)：" : "初始仓位 ($)："}
            </span>
            <input type="number" value={editing.positionValue} onChange={(e) => setEditing({ ...editing, positionValue: +e.target.value })} className={`${inputCls} w-32 text-[12px] text-center`} min={0} />
          </div>
        </div>

        {/* Save Button */}
        <button onClick={saveStrategy} className={`${btnPrimary} w-full sm:w-auto`}>
          <Plus className="w-3.5 h-3.5" /> {editIdx !== null ? "更新策略" : "保存策略"}
        </button>
      </div>

      {/* Saved Strategies */}
      {strategies.length > 0 && (
        <div className="glass-card relative rounded-2xl p-5 sm:p-6">
          <h3 className="text-sm font-bold mb-4">已保存策略（{strategies.length}）</h3>
          <div className="space-y-2">
            {strategies.map((s, i) => {
              const tag = exTagMap[s.exchange] || { cls: "bg-slate-500/8 text-slate-400", label: s.exchange }
              const totalConds = s.conditionGroups.reduce((sum, g) => sum + g.conditions.length, 0)
              return (
                <div key={i} className="p-4 bg-[var(--finstar-panel)] rounded-xl border-l-[3px] border-indigo-500 hover:bg-white/[0.03] transition-all">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-[14px] font-bold mb-2">{s.name}</div>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold tracking-wide ${tag.cls}`}>{tag.label}</span>
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-bold tracking-wide bg-blue-500/8 text-blue-400">{totalConds}条件 · {s.conditionGroups.length}组</span>
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-bold tracking-wide bg-green-500/8 text-green-400">止盈{s.takeProfit}%</span>
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-bold tracking-wide bg-red-500/8 text-red-400">止损{s.stopLoss}%</span>
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-bold tracking-wide bg-purple-500/8 text-purple-400">{positionMethods.find((p) => p.value === s.positionMethod)?.label || s.positionMethod}</span>
                        {s.trailingStop && <span className="px-2 py-0.5 rounded-md text-[9px] font-bold tracking-wide bg-amber-500/8 text-amber-400">追踪止损{s.trailingStopPct}%</span>}
                      </div>
                      {s.targetAssets.length > 0 && (
                        <div className="text-[10px] text-slate-500 mb-1">目标：{s.targetAssets.join("、")}</div>
                      )}
                      {/* Show condition summary */}
                      <div className="text-[10px] text-slate-600 space-y-0.5">
                        {s.conditionGroups.map((g, gi) => (
                          <div key={gi}>
                            {gi > 0 && <span className="text-indigo-400 font-bold">{s.groupLogic} </span>}
                            [{g.conditions.map((c, ci) => (
                              <span key={ci}>
                                {ci > 0 && <span className="text-blue-400 font-bold"> {g.logic} </span>}
                                <span className="text-slate-400">{c.value || c.type}{c.type === "price" ? ` ${c.operator} ${c.threshold}` : ""}</span>
                              </span>
                            ))}]
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button onClick={() => editStrategy(i)} className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/[0.06] text-indigo-400 border border-indigo-500/10 hover:bg-indigo-500/12 transition-all">编辑</button>
                      <button onClick={() => duplicateStrategy(i)} className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-purple-500/[0.06] text-purple-400 border border-purple-500/10 hover:bg-purple-500/12 transition-all">复制</button>
                      <button onClick={() => delStrategy(i)} className={btnDanger}>删除</button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <h3 className="text-sm font-bold mb-1 flex items-center gap-2">
          <Brain className="w-4 h-4 text-indigo-400" />
          🧠 Crescat 风格宏观经济周期模型（16因子）
        </h3>
        <p className="text-[12px] text-slate-500 mb-4">把 16 个核心因子映射为 Growth / Inflation 两个维度得分，以象限识别经济所处阶段。输入建议用标准化值（-2 ~ +2）。</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
          {macroFactors.map((f, idx) => (
            <div key={f.id} className="p-3 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <div className="text-[12px] font-bold text-slate-200 truncate">{f.name}</div>
                  <div className="text-[10px] text-slate-600">{f.dim === "growth" ? "维度：Growth" : "维度：Inflation"}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold ${f.dim === "growth" ? "bg-green-500/10 text-green-400" : "bg-amber-500/10 text-amber-400"}`}>
                  {f.dim}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <div className="text-[9px] text-slate-600 mb-1">因子值</div>
                  <input
                    type="number"
                    step="0.1"
                    value={f.value}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      setMacroFactors((prev) => prev.map((x, i) => (i === idx ? { ...x, value: Number.isFinite(v) ? v : 0 } : x)))
                    }}
                    className={`${inputCls} w-full text-[12px]`}
                  />
                </div>
                <div className="w-28">
                  <div className="text-[9px] text-slate-600 mb-1">权重</div>
                  <input
                    type="number"
                    step="0.1"
                    value={f.weight}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      setMacroFactors((prev) => prev.map((x, i) => (i === idx ? { ...x, weight: Number.isFinite(v) ? v : 1 } : x)))
                    }}
                    className={`${inputCls} w-full text-[12px]`}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 items-start sm:items-center justify-between">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={evalMacro}
              disabled={macroBusy}
              className={`px-4 py-2 rounded-lg text-[12px] font-bold flex items-center gap-2 transition-all ${macroBusy ? "bg-slate-500/10 text-slate-500 cursor-not-allowed" : "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 hover:bg-indigo-500/20"}`}
            >
              {macroBusy ? <Clock className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              计算经济周期阶段
            </button>
            <button
              onClick={() => {
                setMacroResult(null)
                setMacroError(null)
                setMacroFactors(crescatMacroFactorTemplate.map((f) => ({ ...f, value: 0, weight: 1 })))
              }}
              className="px-4 py-2 rounded-lg text-[12px] font-bold bg-white/[0.03] text-slate-400 border border-white/[0.05] hover:bg-white/[0.05] transition-all"
            >
              重置
            </button>
          </div>
          {macroError && <div className="text-[11px] text-red-400 font-semibold">{macroError}</div>}
        </div>

        {macroResult && macroResult.ok && (
          <div className="mt-4 p-4 rounded-xl bg-gradient-to-r from-indigo-500/[0.06] to-purple-500/[0.04] border border-indigo-500/10">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
              <div className="text-[13px] font-extrabold text-indigo-300">当前阶段：{macroResult.stage}</div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 font-semibold">
                <span className="px-2 py-0.5 rounded-md bg-white/[0.03] border border-white/[0.06]">Growth: <span className="text-slate-200 tabular-nums">{macroResult.growth}</span></span>
                <span className="px-2 py-0.5 rounded-md bg-white/[0.03] border border-white/[0.06]">Inflation: <span className="text-slate-200 tabular-nums">{macroResult.inflation}</span></span>
              </div>
            </div>
            <div className="text-[12px] text-slate-400 leading-relaxed">{macroResult.posture}</div>
          </div>
        )}
      </div>

      {/* Backtest Section */}
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <h3 className="text-sm font-bold mb-1 flex items-center gap-2">
          <Play className="w-4 h-4 text-indigo-400" />
          📈 多周期策略回测验证
        </h3>
        <p className="text-[12px] text-slate-500 mb-4">选择策略和时间周期，生成包含夏普比率、最大回撤、盈亏比等专业指标的详细报告</p>

        <div className="flex flex-col sm:flex-row gap-2.5 mb-4">
          <select value={backtestIdx ?? ""} onChange={(e) => setBacktestIdx(e.target.value ? Number(e.target.value) : null)} className={`${selectCls} flex-1`}>
            <option value="">选择要回测的策略</option>
            {strategies.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
          </select>
          <div className="flex gap-1.5">
            {backtestPeriods.map((p) => (
              <button key={p.value} onClick={() => setBacktestPeriod(p.value)} className={`px-3 py-2 rounded-lg text-[11px] font-medium transition-all ${backtestPeriod === p.value ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
                {p.label}
              </button>
            ))}
          </div>
          <button
            onClick={runAdaptiveCompare}
            disabled={abCompareBusy || backtestBusy}
            className={`px-3 py-2 rounded-lg text-[11px] font-bold border transition-all ${
              (abCompareBusy || backtestBusy)
                ? "bg-slate-500/10 text-slate-500 border-slate-500/20 cursor-not-allowed"
                : "bg-cyan-500/10 text-cyan-300 border-cyan-500/20 hover:bg-cyan-500/15"
            }`}
          >
            {abCompareBusy ? "A/B计算中..." : "A/B对比"}
          </button>
          <button
            onClick={runBacktest}
            disabled={backtestBusy}
            className={backtestBusy ? "flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-500/10 text-slate-500 text-sm font-semibold border border-slate-500/20 cursor-not-allowed whitespace-nowrap" : btnPrimary}
          >
            <Play className="w-3.5 h-3.5" /> {backtestBusy ? "回测中..." : "执行回测"}
          </button>
        </div>

        {runError && <div className="mb-4 text-[11px] text-amber-300 font-semibold">{runError}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5 mb-4">
          <input
            value={backtestLabel}
            onChange={(e) => setBacktestLabel(e.target.value)}
            placeholder="回测存档标题"
            className={inputCls}
          />
          <input
            value={backtestTags}
            onChange={(e) => setBacktestTags(e.target.value)}
            placeholder="标签，用逗号分隔"
            className={inputCls}
          />
          <input
            value={backtestNotes}
            onChange={(e) => setBacktestNotes(e.target.value)}
            placeholder="备注"
            className={inputCls}
          />
        </div>

        {(abCompareError || abCompare) && (
          <div className="mb-4 p-4 rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.05]">
            {abCompareError ? (
              <div className="text-[11px] text-red-400 font-semibold">{abCompareError}</div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                  <div className="text-[12px] font-bold text-cyan-300">A/B 自适应风险对比</div>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                    abCompare?.verdict === "adaptive_better"
                      ? "bg-green-500/10 text-green-300 border-green-500/20"
                      : abCompare?.verdict === "baseline_better"
                        ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
                        : "bg-slate-500/10 text-slate-300 border-slate-500/20"
                  }`}>
                    {abCompare?.verdict === "adaptive_better" ? "自适应更优" : abCompare?.verdict === "baseline_better" ? "基线更优" : "效果接近"}
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {[
                    { k: "收益差", v: `${Number(abCompare?.delta?.totalReturn || 0).toFixed(2)}%`, good: Number(abCompare?.delta?.totalReturn || 0) >= 0 },
                    { k: "年化差", v: `${Number(abCompare?.delta?.annualizedReturn || 0).toFixed(2)}%`, good: Number(abCompare?.delta?.annualizedReturn || 0) >= 0 },
                    { k: "回撤差", v: `${Number(abCompare?.delta?.maxDrawdown || 0).toFixed(2)}%`, good: Number(abCompare?.delta?.maxDrawdown || 0) <= 0 },
                    { k: "综合分", v: Number(abCompare?.score || 0).toFixed(2), good: Number(abCompare?.score || 0) >= 0 },
                  ].map((row) => (
                    <div key={row.k} className="p-2.5 rounded-lg bg-black/25 border border-white/[0.04]">
                      <div className="text-[10px] text-slate-500">{row.k}</div>
                      <div className={`text-[14px] font-black tabular-nums ${row.good ? "text-green-400" : "text-red-400"}`}>{row.v}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <div className="mb-4 p-4 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3">
            <div>
              <div className="text-[12px] font-bold text-foreground">后端回测存档</div>
              <div className="text-[10px] text-slate-500 mt-1">回测会直接保存到后端，可按标签筛选并查看聚合统计。</div>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={remoteTagFilter}
                onChange={(e) => setRemoteTagFilter(e.target.value)}
                placeholder="按标签筛选，如 reviewed"
                className={`${inputCls} min-w-[180px]`}
              />
              <button onClick={() => loadRemoteBacktests(remoteTagFilter)} className="px-3 py-2 rounded-lg text-[11px] font-semibold bg-white/[0.03] text-slate-300 border border-[color:var(--finstar-border-soft)] hover:bg-white/[0.05] transition-all">
                刷新
              </button>
            </div>
          </div>

          {remoteStats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-3">
              <div className="p-3 rounded-xl bg-black/20 border border-white/[0.05]">
                <div className="text-[10px] text-slate-500">存档数</div>
                <div className="mt-1 text-[16px] font-black text-slate-200 tabular-nums">{remoteStats.total || 0}</div>
              </div>
              <div className="p-3 rounded-xl bg-black/20 border border-white/[0.05]">
                <div className="text-[10px] text-slate-500">平均收益</div>
                <div className="mt-1 text-[16px] font-black text-green-400 tabular-nums">{remoteStats.averages?.totalReturn ?? 0}%</div>
              </div>
              <div className="p-3 rounded-xl bg-black/20 border border-white/[0.05]">
                <div className="text-[10px] text-slate-500">平均胜率</div>
                <div className="mt-1 text-[16px] font-black text-indigo-300 tabular-nums">{remoteStats.averages?.winRate ?? 0}%</div>
              </div>
              <div className="p-3 rounded-xl bg-black/20 border border-white/[0.05]">
                <div className="text-[10px] text-slate-500">高频标签</div>
                <div className="mt-1 text-[12px] font-bold text-slate-200 truncate">{remoteStats.byTag?.[0]?.key || "暂无"}</div>
              </div>
            </div>
          )}

          {remoteStats?.byTag && remoteStats.byTag.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {remoteStats.byTag.slice(0, 8).map((item) => (
                <button
                  key={item.key}
                  onClick={() => {
                    setRemoteTagFilter(item.key)
                    loadRemoteBacktests(item.key)
                  }}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/15 hover:bg-indigo-500/15 transition-all"
                >
                  {item.key} · {item.count}
                </button>
              ))}
            </div>
          )}

          {remoteError && <div className="mb-3 text-[11px] text-red-400 font-semibold">{remoteError}</div>}

          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
            {remoteBusy ? (
              <div className="text-[11px] text-slate-500">正在读取后端回测存档...</div>
            ) : remoteBacktests.length === 0 ? (
              <div className="text-[11px] text-slate-500">暂无匹配的后端回测存档</div>
            ) : (
              remoteBacktests.slice(0, 20).map((item) => (
                <div key={item.id} className="p-3 rounded-xl bg-white/[0.02] border border-[color:var(--finstar-border-soft)] hover:bg-white/[0.04] transition-all">
                  {editingRemoteId === item.id ? (
                    <div className="space-y-2">
                      <input
                        value={editingRemoteLabel}
                        onChange={(e) => setEditingRemoteLabel(e.target.value)}
                        placeholder="回测标题"
                        className={inputCls}
                      />
                      <input
                        value={editingRemoteTags}
                        onChange={(e) => setEditingRemoteTags(e.target.value)}
                        placeholder="标签，用逗号分隔"
                        className={inputCls}
                      />
                      <input
                        value={editingRemoteNotes}
                        onChange={(e) => setEditingRemoteNotes(e.target.value)}
                        placeholder="备注"
                        className={inputCls}
                      />
                      <div className="flex items-center gap-2">
                        <button onClick={saveRemoteBacktestEdit} className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 hover:bg-indigo-500/20 transition-all">
                          保存
                        </button>
                        <button onClick={cancelEditRemoteBacktest} className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white/[0.03] text-slate-400 border border-[color:var(--finstar-border-soft)] hover:bg-white/[0.05] transition-all">
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[12px] font-extrabold text-slate-200 truncate">{item.label || `${item.symbol} ${item.timeframe}`}</div>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {item.symbol} · {item.timeframe} · {new Date(Number(item.created_at || Date.now())).toLocaleString("zh-CN", { hour12: false })}
                        </div>
                        {item.notes ? <div className="mt-1 text-[10px] text-slate-400 truncate">{item.notes}</div> : null}
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {(item.tags || []).map((tag) => (
                            <span key={tag} className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-white/[0.03] text-slate-300 border border-white/[0.06]">
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="text-[11px] font-black text-green-400 tabular-nums">{item.summary?.totalReturn || "0.00%"}</div>
                          <div className="text-[10px] text-slate-500 tabular-nums">胜率 {item.summary?.winRate || "0.00%"}</div>
                        </div>
                        <button onClick={() => loadRemoteBacktestToEditor(item)} className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/15 hover:bg-emerald-500/15 transition-all">
                          载入
                        </button>
                        <button onClick={() => startEditRemoteBacktest(item)} className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/15 hover:bg-indigo-500/15 transition-all">
                          编辑
                        </button>
                        <button onClick={() => removeRemoteBacktest(item.id)} className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-red-500/10 text-red-400 border border-red-500/15 hover:bg-red-500/15 transition-all">
                          删除
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {backtestHistory.length > 0 && (
          <div className="mb-4 p-4 rounded-xl bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)]">
            <div className="flex items-center justify-between mb-3">
              <div className="text-[12px] font-bold text-foreground flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-indigo-400" />
                {t("strategy.backtest.history.title")}
              </div>
              <button
                onClick={() => saveBacktestHistory([])}
                className="text-[11px] text-slate-500 hover:text-red-400 transition-all font-semibold"
              >
                {t("strategy.backtest.history.clear")}
              </button>
            </div>
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {backtestHistory.slice(0, 20).map((h) => (
                <div key={h.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-white/[0.02] border border-[color:var(--finstar-border-soft)] hover:bg-white/[0.04] transition-all">
                  <div className="min-w-0">
                    <div className="text-[12px] font-extrabold text-slate-200 truncate">{h.strategyName || "未命名策略"} · {String(h.period || "")}</div>
                    <div className="text-[10px] text-slate-600 mt-1">
                      {new Date(Number(h.ts || Date.now())).toLocaleString("zh-CN", { hour12: false })}
                      <span className="ml-2 tabular-nums">总收益 {Number(h.totalReturn || 0).toFixed(2)}%</span>
                      <span className="ml-2 tabular-nums">胜率 {Number(h.winRate || 0).toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => loadBacktestHistory(h)} className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 hover:bg-indigo-500/20 transition-all">
                      {t("strategy.backtest.history.load")}
                    </button>
                    <button onClick={() => { loadBacktestHistory(h); setReplayProgress(0); setIsReplaying(true) }} className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/25 hover:bg-amber-500/20 transition-all">
                      {t("strategy.backtest.history.replay")}
                    </button>
                    <button onClick={() => delBacktestHistory(String(h.id || ""))} className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-red-500/10 text-red-400 border border-red-500/15 hover:bg-red-500/15 transition-all">
                      {t("strategy.backtest.history.delete")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Backtest Report */}
        {showReport && report && (
          <div className="space-y-4 animate-fade-in-up">
            {/* AI Analysis & Replay Controls */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 p-4 rounded-xl bg-indigo-500/[0.04] border border-indigo-500/10">
                <div className="flex items-center gap-2 mb-2">
                  <Brain className="w-4 h-4 text-indigo-400" />
                  <span className="text-[12px] font-bold text-slate-200">AI 策略原因分析</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {report.aiAnalysis || "正在通过 AI 模型分析回测结果中的盈亏成因及市场环境匹配度..."}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold border ${report.raw ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20" : "bg-amber-500/10 text-amber-300 border-amber-500/20"}`}>
                    {report.raw ? t("strategy.backtest.mode.real") : t("strategy.backtest.mode.sim")}
                  </span>
                  {Array.isArray(report.warnings) && report.warnings.length > 0 && report.warnings.slice(0, 6).map((w, i) => (
                    <span key={`${w}_${i}`} className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-white/[0.03] text-slate-500 border border-white/[0.06]">
                      {String(w)}
                    </span>
                  ))}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-black/20 border border-white/[0.05]">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-[12px] font-bold text-slate-200 flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    历史复盘重演
                  </div>
                  <div className="flex gap-1">
                    {[1, 2, 4, 8].map(s => (
                      <button key={s} onClick={() => setReplaySpeed(s)} className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${replaySpeed === s ? "bg-amber-500/20 text-amber-300" : "bg-white/5 text-slate-500"}`}>
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => setIsReplaying(!isReplaying)}
                    className={`p-2 rounded-lg ${isReplaying ? "bg-red-500/20 text-red-400" : "bg-green-500/20 text-green-400"}`}
                  >
                    {isReplaying ? <X className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <div className="flex-1">
                    <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-500 transition-all duration-300" style={{ width: `${replayProgress}%` }} />
                    </div>
                    <div className="flex justify-between mt-1.5 text-[9px] text-slate-600 font-medium uppercase tracking-tighter">
                      <span>{isReplaying ? "正在重演中..." : "准备就绪"}</span>
                      <span>{replayProgress}%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Summary Header */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-500/[0.06] to-purple-500/[0.04] border border-indigo-500/10">
              <div className="flex items-center justify-between mb-3">
                <div className="text-[14px] font-bold text-indigo-400">{report.strategyName} · 回测报告</div>
                <span className="text-[10px] text-slate-500">{backtestPeriods.find((p) => p.value === report.period)?.label}线 · {report.totalTrades}笔交易</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "总收益", value: `${report.totalReturn > 0 ? "+" : ""}${report.totalReturn.toFixed(2)}%`, color: report.totalReturn > 0 ? "text-green-400" : "text-red-400" },
                  { label: "年化收益", value: `${report.annualizedReturn > 0 ? "+" : ""}${report.annualizedReturn.toFixed(2)}%`, color: report.annualizedReturn > 0 ? "text-green-400" : "text-red-400" },
                  { label: "胜率", value: `${report.winRate}%`, color: report.winRate > 50 ? "text-green-400" : "text-amber-400" },
                  { label: "夏普比率", value: report.sharpeRatio.toFixed(2), color: report.sharpeRatio > 1 ? "text-green-400" : report.sharpeRatio > 0 ? "text-amber-400" : "text-red-400" },
                ].map((item, i) => (
                  <div key={i} className="text-center p-3 rounded-lg bg-[rgba(8,14,30,0.5)]">
                    <div className="text-[9px] text-slate-500 font-medium uppercase tracking-wider mb-1">{item.label}</div>
                    <div className={`text-lg font-black tabular-nums ${item.color}`}>{item.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Detailed Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Performance */}
              <div className="p-4 rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03]">
                <h4 className="text-[12px] font-bold text-slate-300 mb-3 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-green-400" /> 收益指标
                </h4>
                {[
                  { k: "总交易次数", v: report.totalTrades.toString() },
                  { k: "盈利次数", v: report.winTrades.toString(), cls: "text-green-400 font-bold" },
                  { k: "亏损次数", v: report.lossTrades.toString(), cls: "text-red-400 font-bold" },
                  { k: "胜率", v: `${report.winRate}%`, cls: report.winRate > 50 ? "text-green-400 font-bold" : "text-amber-400 font-bold" },
                  { k: "盈亏比", v: report.profitLossRatio.toFixed(2), cls: report.profitLossRatio > 1.5 ? "text-green-400 font-bold" : "text-amber-400 font-bold" },
                  { k: "期望值", v: `${report.expectancy > 0 ? "+" : ""}${report.expectancy}%`, cls: report.expectancy > 0 ? "text-green-400 font-bold" : "text-red-400 font-bold" },
                  { k: "平均盈利", v: `+${report.avgWin}%`, cls: "text-green-400" },
                  { k: "平均亏损", v: `-${report.avgLoss}%`, cls: "text-red-400" },
                  { k: "最大单笔盈利", v: `+${report.largestWin}%`, cls: "text-green-400" },
                  { k: "最大单笔亏损", v: `-${report.largestLoss}%`, cls: "text-red-400" },
                ].map((row) => (
                  <div key={row.k} className="flex justify-between py-1.5 text-[12px] border-b border-white/[0.02] last:border-b-0">
                    <span className="text-slate-500">{row.k}</span>
                    <span className={row.cls || "text-slate-200"}>{row.v}</span>
                  </div>
                ))}
              </div>

              {/* Risk */}
              <div className="p-4 rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03]">
                <h4 className="text-[12px] font-bold text-slate-300 mb-3 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-red-400" /> 风险指标
                </h4>
                {[
                  { k: "夏普比率", v: report.sharpeRatio.toFixed(2), cls: report.sharpeRatio > 1 ? "text-green-400 font-bold" : "text-amber-400 font-bold", tip: ">1优秀 >2极佳" },
                  { k: "索提诺比率", v: report.sortinoRatio.toFixed(2), cls: report.sortinoRatio > 1.5 ? "text-green-400 font-bold" : "text-amber-400 font-bold", tip: "下行风险调整收益" },
                  { k: "卡尔玛比率", v: report.calmarRatio.toFixed(2), cls: report.calmarRatio > 1 ? "text-green-400 font-bold" : "text-amber-400 font-bold", tip: "收益/最大回撤" },
                  { k: "最大回撤", v: `-${report.maxDrawdown}%`, cls: "text-red-400 font-bold" },
                  { k: "最大回撤持续", v: report.maxDrawdownDuration },
                  { k: "连续盈利次数", v: report.consecutiveWins.toString(), cls: "text-green-400" },
                  { k: "连续亏损次数", v: report.consecutiveLosses.toString(), cls: "text-red-400" },
                  { k: "平均持仓天数", v: `${report.avgHoldingDays}天` },
                ].map((row) => (
                  <div key={row.k} className="flex justify-between py-1.5 text-[12px] border-b border-white/[0.02] last:border-b-0">
                    <span className="text-slate-500 flex items-center gap-1">
                      {row.k}
                      {row.tip && <span className="text-[8px] text-slate-600">({row.tip})</span>}
                    </span>
                    <span className={row.cls || "text-slate-200"}>{row.v}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Condition Attribution */}
            {Array.isArray((report.raw as any)?.attribution?.conditions) && (report.raw as any).attribution.conditions.length > 0 && (
              <div className="p-4 rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03]">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-[12px] font-bold text-slate-300 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-cyan-400" /> 条件命中归因
                  </h4>
                  <div className="text-[10px] text-slate-500">
                    入场{Number((report.raw as any)?.attribution?.entries?.count || 0)}次 · 平均信号命中率 {Number((report.raw as any)?.attribution?.entries?.avgSignalHitRate || 0).toFixed(1)}%
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[10px] text-slate-500 uppercase tracking-wider">条件命中率（Top 10）</div>
                    {(report.raw as any).attribution.conditions.slice(0, 10).map((row: any, idx: number) => (
                      <div key={`${row.key || row.id || idx}`} className="flex items-center justify-between text-[11px] border-b border-white/[0.03] pb-1">
                        <div className="min-w-0 pr-2">
                          <div className="text-slate-300 truncate">{String(row.label || row.id || "条件")}</div>
                          <div className="text-[10px] text-slate-600">评估 {Number(row.evaluated || 0)} 次</div>
                        </div>
                        <div className="text-right">
                          <div className="text-cyan-300 font-bold tabular-nums">{Number(row.hitRate || 0).toFixed(1)}%</div>
                          <div className="text-[10px] text-slate-600">命中 {Number(row.hits || 0)} / 失效 {Number(row.misses || 0)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">高频触发条件</div>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.isArray((report.raw as any)?.attribution?.entries?.topTriggers) && (report.raw as any).attribution.entries.topTriggers.length > 0 ? (
                          (report.raw as any).attribution.entries.topTriggers.slice(0, 10).map((row: any, idx: number) => (
                            <span key={`${row.label || idx}`} className="px-2 py-1 rounded-md text-[10px] bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                              {String(row.label || "条件")} · {Number(row.count || 0)}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-slate-600">暂无触发分布数据</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">分组通过率</div>
                      <div className="space-y-1.5">
                        {Array.isArray((report.raw as any)?.attribution?.groups) && (report.raw as any).attribution.groups.slice(0, 8).map((g: any, idx: number) => (
                          <div key={`${g.id || idx}`} className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400 truncate pr-2">{String(g.id || `group_${idx + 1}`)} ({String(g.logic || "AND")})</span>
                            <span className="text-slate-200 tabular-nums">{Number(g.passRate || 0).toFixed(1)}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Equity Curve */}
            <div className="p-4 rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03]">
              <h4 className="text-[12px] font-bold text-slate-300 mb-3">资金曲线</h4>
              <div className="h-[120px] flex items-end gap-px">
                {equityBars.map((bar) => (
                  <div
                    key={bar.key}
                    className="flex-1 min-w-[2px] rounded-t-sm transition-all"
                    style={{ height: `${bar.height}%`, background: bar.isUp ? "rgba(34,197,94,0.5)" : "rgba(239,68,68,0.5)" }}
                  />
                ))}
              </div>
              <div className="flex justify-between mt-2 text-[10px] text-slate-600">
                <span>起始 $10,000</span>
                <span>终值 ${Number(report.equityCurve[report.equityCurve.length - 1] || 10000).toLocaleString()}</span>
              </div>
            </div>

            {/* Monthly Returns */}
            <div className="p-4 rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03]">
              <h4 className="text-[12px] font-bold text-slate-300 mb-3">月度收益分布</h4>
              <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
                {report.monthlyReturns.map((m) => (
                  <div key={m.month} className="text-center">
                    <div className={`text-[11px] font-bold tabular-nums ${m.ret > 0 ? "text-green-400" : m.ret < 0 ? "text-red-400" : "text-slate-500"}`}>
                      {m.ret > 0 ? "+" : ""}{m.ret}%
                    </div>
                    <div className="text-[9px] text-slate-600 mt-0.5">{m.month.slice(5)}月</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Trade History */}
            <div className="p-4 rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03]">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-[12px] font-bold text-slate-300">交易明细（{report.tradeHistory.length}笔）</h4>
                <button onClick={() => setShowTradeHistory(!showTradeHistory)} className="text-[11px] text-indigo-400 hover:text-indigo-300 transition-all flex items-center gap-1">
                  {showTradeHistory ? "收起" : "展开"}
                  {showTradeHistory ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                </button>
              </div>
              {showTradeHistory && (
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="text-slate-500 border-b border-white/[0.04]">
                        <th className="text-left py-2 px-2 font-medium">#</th>
                        <th className="text-left py-2 px-2 font-medium">品种</th>
                        <th className="text-right py-2 px-2 font-medium">买入价</th>
                        <th className="text-right py-2 px-2 font-medium">卖出价</th>
                        <th className="text-right py-2 px-2 font-medium">收益%</th>
                        <th className="text-right py-2 px-2 font-medium">收益$</th>
                        <th className="text-left py-2 px-2 font-medium">持仓</th>
                        <th className="text-left py-2 px-2 font-medium">退出原因</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.tradeHistory.map((t) => (
                        <tr key={t.id} className="border-b border-white/[0.02] hover:bg-white/[0.01]">
                          <td className="py-1.5 px-2 text-slate-600">{t.id}</td>
                          <td className="py-1.5 px-2 font-medium text-slate-300">{t.asset}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums text-slate-400">${t.entryPrice}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums text-slate-400">${t.exitPrice}</td>
                          <td className={`py-1.5 px-2 text-right tabular-nums font-bold ${t.pnlPct > 0 ? "text-green-400" : "text-red-400"}`}>
                            {t.pnlPct > 0 ? "+" : ""}{t.pnlPct}%
                          </td>
                          <td className={`py-1.5 px-2 text-right tabular-nums ${t.pnl > 0 ? "text-green-400" : "text-red-400"}`}>
                            {t.pnl > 0 ? "+" : ""}${t.pnl}
                          </td>
                          <td className="py-1.5 px-2 text-slate-500">{t.holdDays}天</td>
                          <td className="py-1.5 px-2">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              t.exitReason.includes("止盈") ? "bg-green-500/8 text-green-400" :
                              t.exitReason.includes("止损") ? "bg-red-500/8 text-red-400" :
                              t.exitReason.includes("追踪") ? "bg-amber-500/8 text-amber-400" :
                              "bg-slate-500/8 text-slate-400"
                            }`}>
                              {t.exitReason}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* AI Summary */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-500/[0.04] to-purple-500/[0.03] border border-indigo-500/10">
              <div className="flex items-center gap-2 mb-2">
                <Brain className="w-4 h-4 text-indigo-400" />
                <span className="text-[12px] font-bold text-indigo-400">AI 策略评估</span>
              </div>
              <div className="text-[12px] text-slate-400 leading-6">
                策略 <strong className="text-white">{report.strategyName}</strong> 在{backtestPeriods.find((p) => p.value === report.period)?.label}级别回测中，
                共执行 <strong className="text-slate-200">{report.totalTrades}</strong> 笔交易，
                胜率 <strong className={report.winRate > 55 ? "text-green-400" : "text-amber-400"}>{report.winRate}%</strong>，
                盈亏比 <strong className={report.profitLossRatio > 1.5 ? "text-green-400" : "text-amber-400"}>{report.profitLossRatio}</strong>。
                夏普比率 <strong className={report.sharpeRatio > 1 ? "text-green-400" : "text-amber-400"}>{report.sharpeRatio}</strong>
                {report.sharpeRatio > 2 ? "（极佳）" : report.sharpeRatio > 1 ? "（优秀）" : report.sharpeRatio > 0 ? "（一般）" : "（需优化）"}，
                最大回撤 <strong className="text-red-400">{report.maxDrawdown}%</strong>。
                {report.expectancy > 0
                  ? `期望值为正（+${report.expectancy}%），策略具有正期望收益，建议配合严格的仓位管理执行。`
                  : `期望值为负（${report.expectancy}%），建议优化条件组合或调整止盈止损参数。`
                }
                {report.winRate > 60 && report.profitLossRatio > 1.5 && report.sharpeRatio > 1
                  ? " 🟢 综合评级：优秀策略，可考虑实盘部署。"
                  : report.winRate > 50 && report.profitLossRatio > 1
                  ? " 🟡 综合评级：中等策略，建议进一步优化条件。"
                  : " 🔴 综合评级：策略需改进，建议增加条件或调整参数。"
                }
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
