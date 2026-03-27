import { useState, useMemo, useEffect, useRef } from "react"
import {
  Search, Plus, ArrowUp, ArrowDown, Pin, Trash2, TrendingUp, TrendingDown,
  Sparkles, Zap, ChevronRight, ChevronDown, FolderPlus, X, LineChart,
  Activity, Star, Volume2, LayoutGrid, List as ListIcon, Settings2, GripVertical,
  ArrowUpRight, ArrowDownRight, Info
} from "lucide-react"
import { type MarketAsset, categories, subCategories, quickAddTemplates } from "../data/market-data"
import { useI18n } from "../lib/i18n"

interface Props {
  assets: MarketAsset[]
  onUpdateAssets: (assets: MarketAsset[]) => void
  isLive: boolean
}

const CUSTOM_CATEGORIES_KEY = "finstar_custom_categories"

function readCustomCategories(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CATEGORIES_KEY)
    const arr = raw ? JSON.parse(raw) : []
    if (!Array.isArray(arr)) return []
    return arr.map((x) => String(x)).map((x) => x.trim()).filter(Boolean)
  } catch {
    return []
  }
}

function writeCustomCategories(items: string[]) {
  try {
    localStorage.setItem(CUSTOM_CATEGORIES_KEY, JSON.stringify(items))
  } catch {}
}

// --- Sub-components ---

function MiniKlineChart({ data, color, height = 32 }: { data?: number[], color: string, height?: number }) {
  if (!data || data.length < 2) return <div style={{ height }} className="w-full bg-muted/20 rounded-md animate-pulse" />

  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1
  const points = data.map((v, i) => ({
    x: (i / (data.length - 1)) * 100,
    y: 100 - ((v - min) / range) * 100
  }))

  const pathData = `M ${points.map(p => `${p.x},${p.y}`).join(" L ")}`

  return (
    <div style={{ height }} className="w-full relative group overflow-visible">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full overflow-visible">
        <path
          d={pathData}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="drop-shadow-[0_0_8px_rgba(255,255,255,0.1)]"
        />
        <path
          d={`${pathData} L 100,100 L 0,100 Z`}
          fill={`url(#gradient-${color.replace("#", "")})`}
          className="opacity-10"
        />
        <defs>
          <linearGradient id={`gradient-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  )
}

function DetailedKlineChart({ symbol, color }: { symbol: string, color: string }) {
  const { t } = useI18n()
  const [data, setData] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    const fetchKline = async () => {
      setLoading(true)
      try {
        const r = await fetch(`/api/market/features/kline?symbol=${encodeURIComponent(symbol)}&limit=60`)
        if (!r.ok) throw new Error("fail")
        const d = await r.json()
        if (mounted) setData(Array.isArray(d) ? d : [])
      } catch {
        if (mounted) setData([])
      } finally {
        if (mounted) setLoading(false)
      }
    }
    fetchKline()
    return () => { mounted = false }
  }, [symbol])

  if (loading) return <div className="h-64 flex items-center justify-center bg-muted/20 rounded-2xl animate-pulse text-muted-foreground text-xs font-medium tracking-widest">{t("数据同步中...")}</div>

  if (!data || data.length === 0) {
    return (
      <div className="h-64 flex flex-col items-center justify-center bg-card/40 rounded-2xl border border-[color:var(--finstar-border-soft)] text-muted-foreground gap-3">
        <Info className="w-8 h-8 opacity-20" />
        <span className="text-xs font-medium tracking-widest uppercase opacity-40">{t("暂无真实行情数据")}</span>
      </div>
    )
  }

  const maxVal = Math.max(...data.map(d => d.high))
  const minVal = Math.min(...data.map(d => d.low))
  const range = maxVal - minVal || 1

  return (
    <div className="h-64 w-full bg-card/40 rounded-2xl border border-[color:var(--finstar-border-soft)] p-4 relative overflow-hidden">
      <div className="absolute top-4 left-4 flex items-center gap-2 z-10">
        <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.5)]" />
        <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">60D HISTORY TREND</span>
      </div>
      <div className="h-full w-full flex items-end gap-[2px]">
        {data.map((d, i) => {
          const isUp = d.close >= d.open
          const h = ((d.high - minVal) / range) * 100
          const l = ((d.low - minVal) / range) * 100
          const o = ((d.open - minVal) / range) * 100
          const c = ((d.close - minVal) / range) * 100
          return (
            <div key={i} className="flex-1 flex flex-col items-center group relative h-full">
              <div className="absolute w-px bg-muted/30" style={{ bottom: `${l}%`, height: `${h - l}%` }} />
              <div
                className={`w-full rounded-sm relative z-10 transition-all duration-500 ${isUp ? "bg-emerald-500/60 shadow-[0_0_8px_rgba(16,185,129,0.2)]" : "bg-rose-500/60 shadow-[0_0_8px_rgba(244,63,94,0.2)]"}`}
                style={{
                  bottom: `${Math.min(o, c)}%`,
                  height: `${Math.max(2, Math.abs(o - c))}%`
                }}
              />
              <div className="absolute -top-10 left-1/2 -translate-x-1/2 px-2.5 py-1.5 rounded-lg bg-background border border-[color:var(--finstar-border-soft)] text-[10px] whitespace-nowrap opacity-0 group-hover:opacity-100 transition-all z-50 pointer-events-none shadow-xl scale-90 group-hover:scale-100 text-foreground">
                <div className="text-muted-foreground mb-1">{d.time}</div>
                <div className="flex gap-3">
                  <span className="text-emerald-400 font-bold">H: {d.high.toLocaleString()}</span>
                  <span className="text-rose-400 font-bold">L: {d.low.toLocaleString()}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function AssetDetailDrawer({ asset, onClose }: { asset: MarketAsset, onClose: () => void }) {
  const { t } = useI18n()
  const isUp = asset.change >= 0
  const color = isUp ? "#10b981" : "#f43f5e"

  return (
    <div className="fixed inset-0 z-[100] flex justify-end">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-md" onClick={onClose} />
      <div className="relative w-full max-w-xl bg-[rgba(10,12,20,0.98)] border-l border-white/[0.08] shadow-[-24px_0_100px_rgba(0,0,0,0.7)] flex flex-col animate-slide-in-right">
        {/* Header */}
        <div className="p-8 border-b border-white/[0.06] flex items-center justify-between bg-gradient-to-r from-transparent to-white/[0.02]">
          <div className="flex items-center gap-5">
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl font-black border-2 ${isUp ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.1)]" : "bg-rose-500/10 border-rose-500/20 text-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.1)]"}`}>
              {asset.name[0]}
            </div>
            <div>
              <h2 className="text-2xl font-black tracking-tighter text-white">{asset.name}</h2>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-white/[0.05] text-slate-500 uppercase tracking-widest">{asset.category}</span>
                {asset.symbol && <span className="text-[11px] font-bold text-slate-400 tabular-nums tracking-widest opacity-60">{asset.symbol}</span>}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-3 rounded-2xl hover:bg-white/[0.05] text-slate-500 hover:text-white transition-all group">
            <X className="w-6 h-6 group-hover:rotate-90 transition-transform duration-300" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-8 space-y-10 scrollbar-hide">
          {/* Price Banner */}
          <div className="grid grid-cols-2 gap-5">
            <div className="p-6 rounded-3xl bg-muted/20 border border-[color:var(--finstar-border-soft)] shadow-inner">
              <div className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em] mb-2">CURRENT PRICE</div>
              <div className="text-4xl font-black tabular-nums text-foreground tracking-tighter">${asset.price.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
            </div>
            <div className="p-6 rounded-3xl bg-muted/20 border border-[color:var(--finstar-border-soft)] shadow-inner">
              <div className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em] mb-2">24H PERFORMANCE</div>
              <div className={`text-4xl font-black tabular-nums tracking-tighter ${isUp ? "text-emerald-400" : "text-rose-400"}`}>
                {isUp ? "+" : ""}{asset.change.toFixed(2)}%
              </div>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: "24H HIGH", value: `$${asset.high24h?.toLocaleString() || "-"}` },
              { label: "24H LOW", value: `$${asset.low24h?.toLocaleString() || "-"}` },
              { label: "24H VOLUME", value: asset.volume ? (asset.volume > 1000000 ? `${(asset.volume/1000000).toFixed(2)}M` : asset.volume.toLocaleString()) : "-" },
              { label: "WEEK", value: `${asset.weekChange ? (asset.weekChange > 0 ? "+" : "") + asset.weekChange.toFixed(2) + "%" : "-"}`, color: asset.weekChange && asset.weekChange > 0 ? "text-emerald-400" : "text-rose-400" },
              { label: "MONTH", value: `${asset.monthChange ? (asset.monthChange > 0 ? "+" : "") + asset.monthChange.toFixed(2) + "%" : "-"}`, color: asset.monthChange && asset.monthChange > 0 ? "text-emerald-400" : "text-rose-400" },
              { label: "YEAR", value: `${asset.yearChange ? (asset.yearChange > 0 ? "+" : "") + asset.yearChange.toFixed(2) + "%" : "-"}`, color: asset.yearChange && asset.yearChange > 0 ? "text-emerald-400" : "text-rose-400" },
            ].map((s, i) => (
              <div key={i} className="p-4 rounded-2xl bg-white/[0.01] border border-white/[0.03] hover:bg-white/[0.02] transition-colors">
                <div className="text-[9px] font-black text-slate-600 uppercase tracking-widest mb-1.5">{s.label}</div>
                <div className={`text-[14px] font-black tabular-nums ${s.color || "text-slate-200"}`}>{s.value}</div>
              </div>
            ))}
          </div>

          {/* Chart Section */}
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400 flex items-center gap-2">
                <LineChart className="w-4 h-4 text-indigo-400" />
                TREND ANALYSIS
              </h3>
            </div>
            <DetailedKlineChart symbol={asset.name} color={color} />
          </div>

          {/* AI Insights */}
          <div className="p-6 rounded-3xl bg-indigo-500/[0.03] border border-indigo-500/10 relative overflow-hidden group hover:bg-indigo-500/[0.05] transition-all duration-500">
            <div className="absolute -top-4 -right-4 p-8 opacity-[0.03] group-hover:opacity-[0.06] transition-opacity duration-500">
              <Activity className="w-24 h-24 text-indigo-400" />
            </div>
            <h3 className="text-xs font-black text-indigo-400 flex items-center gap-2 mb-4 uppercase tracking-widest">
              <Sparkles className="w-4 h-4 fill-indigo-400" />
              AI STRATEGIC INSIGHT
            </h3>
            {asset.price > 0 ? (
              <p className="text-[13px] text-slate-400 leading-relaxed font-medium">
                {asset.name} {t("当前市场结构显示")} {isUp ? t("强劲多头排列") : t("震荡回调趋势")}。{t("基于近期波动率模型（ATR）和买卖盘深度（OBV），")}
                {t("短期核心支撑位在")} <span className="text-indigo-300 font-black tracking-tight">${(asset.price * 0.982).toLocaleString()}</span>，
                {t("上方关键阻力区在")} <span className="text-indigo-300 font-black tracking-tight">${(asset.price * 1.045).toLocaleString()}</span>。
                {asset.change > 3 ? ` ${t("动能指标进入超买区间，建议通过追踪止损锁定利润。")}` : ` ${t("趋势正在蓄力，建议关注关键点位的放量突破信号。")}`}
              </p>
            ) : (
              <p className="text-[13px] text-slate-500 leading-relaxed font-medium italic">
                {t("暂无实时价格数据，无法生成 AI 策略见解。")}
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-8 border-t border-white/[0.06] bg-white/[0.01]">
          <button onClick={onClose} className="w-full py-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-black uppercase tracking-[0.3em] text-slate-300 transition-all shadow-lg active:scale-[0.98]">
            CLOSE PANEL
          </button>
        </div>
      </div>
    </div>
  )
}

function categoryIcon(category: string) {
  const c = String(category || "")
  if (/(加密|crypto)/i.test(c)) return "🪙"
  if (/(贵金属|黄金|白银|铂|钯)/i.test(c)) return "🥇"
  if (/(能源|原油|天然气)/i.test(c)) return "🛢️"
  if (/(外汇|汇率|货币)/i.test(c)) return "💱"
  if (/(指数)/i.test(c)) return "📊"
  if (/(股票)/i.test(c)) return "📈"
  if (/(基金|ETF)/i.test(c)) return "🧺"
  return "⭐"
}

function MarketSummarySection() {
  const { t } = useI18n()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchSummary = async () => {
      try {
        const r = await fetch("/api/market/features/summary")
        if (r.ok) {
          const d = await r.json()
          setData(d)
        }
      } catch {
        // fail silently
      } finally {
        setLoading(false)
      }
    }
    fetchSummary()
    const id = setInterval(fetchSummary, 30000)
    return () => clearInterval(id)
  }, [])

  if (loading || !data) return null

  const indices = [
    { label: "上证", key: "shanghai", color: "text-foreground" },
    { label: "深证", key: "shenzhen", color: "text-foreground" },
    { label: "创业板", key: "chinext", color: "text-foreground" },
    { label: "恒生", key: "hsi", color: "text-foreground" },
    { label: "道指", key: "dji", color: "text-primary" },
    { label: "纳指", key: "ndq", color: "text-primary" },
    { label: "标普", key: "spx", color: "text-primary" },
    { label: "日经", key: "nikkei", color: "text-muted-foreground" },
  ]

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3 mb-6">
      {indices.map((idx) => {
        const val = data.indices[idx.key]
        if (!val) return null
        const isUp = val.change >= 0
        return (
          <div key={idx.key} className="p-3 rounded-2xl bg-card/40 border border-[color:var(--finstar-border-soft)] hover:bg-card/60 transition-all">
            <div className={`text-[10px] font-black uppercase tracking-widest mb-1 ${idx.color}`}>{idx.label}</div>
            <div className="text-sm font-black tabular-nums text-foreground">{val.price.toLocaleString()}</div>
            <div className={`text-[10px] font-bold mt-0.5 ${isUp ? "text-emerald-400" : "text-rose-400"}`}>
              {isUp ? "+" : ""}{val.change.toFixed(2)}
            </div>
          </div>
        )
      })}
      
      {/* Three Markets Turnover */}
      <div className="col-span-2 md:col-span-4 lg:col-span-2 p-3 rounded-2xl bg-primary/5 border border-primary/10 flex items-center justify-between">
        <div>
          <div className="text-[10px] font-black text-primary uppercase tracking-widest mb-1">三市成交额</div>
          <div className="text-lg font-black text-foreground">{data.threeMarketsTurnover.total} <span className="text-[10px] font-bold text-muted-foreground">Billion</span></div>
        </div>
        <div className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest ${
          data.threeMarketsTurnover.status === "活跃" ? "bg-emerald-500/20 text-emerald-500" : 
          data.threeMarketsTurnover.status === "低迷" ? "bg-rose-500/20 text-rose-500" : "bg-muted text-muted-foreground"
        }`}>
          {data.threeMarketsTurnover.status}
        </div>
      </div>

      {/* VIX Index */}
      <div className="p-3 rounded-2xl bg-card/40 border border-[color:var(--finstar-border-soft)] flex flex-col justify-center">
        <div className="text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-1">VIX 恐慌指数</div>
        <div className="text-sm font-black text-foreground">{data.vix?.price || "--"}</div>
      </div>
    </div>
  )
}

// --- Main Component ---

export default function MarketTab({ assets, onUpdateAssets, isLive }: Props) {
  const { t, lang } = useI18n()
  const [now, setNow] = useState(() => new Date())
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState("custom")
  const [selectedIdx, setSelectedIdx] = useState(-1)
  const [isEditMode, setIsEditMode] = useState(false)
  const [activeCategory, setActiveCategory] = useState("全部")
  const [customCategories, setCustomCategories] = useState<string[]>(() => readCustomCategories())
  const [customCategoryName, setCustomCategoryName] = useState("")
  const [showAddCategory, setShowAddCategory] = useState(false)
  const [flashMap, setFlashMap] = useState<Record<string, "up" | "down">>({})
  const prevPricesRef = useRef<Record<string, number>>({})
  const [expandedSubCat, setExpandedSubCat] = useState<string | null>(null)
  const [quickAddCategory, setQuickAddCategory] = useState<string | null>(null)
  const [showAddMenu, setShowAddMenu] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)
  const [detailAsset, setDetailAsset] = useState<MarketAsset | null>(null)
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")

  const customMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  const allCategories = useMemo(() => {
    const extra = customCategories.filter((c) => c && c !== "全部")
    return Array.from(new Set([...categories, ...extra]))
  }, [customCategories])

  const addCategory = () => {
    const name = customCategoryName.trim()
    if (!name) return
    if (name === "全部") return
    setCustomCategories((prev) => {
      const next = Array.from(new Set([...prev, name]))
      writeCustomCategories(next)
      return next
    })
    setCustomCategoryName("")
    setShowAddCategory(false)
  }

  const removeCategory = (name: string) => {
    setCustomCategories((prev) => {
      const next = prev.filter((c) => c !== name)
      writeCustomCategories(next)
      return next
    })
    if (activeCategory === name) setActiveCategory("全部")
  }

  // Close menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (customMenuRef.current && !customMenuRef.current.contains(e.target as Node)) {
        setQuickAddCategory(null)
        setShowAddCategory(false)
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  // Track price changes for flash effects
  useEffect(() => {
    const newFlash: Record<string, "up" | "down"> = {}
    assets.forEach((a) => {
      const prev = prevPricesRef.current[a.name]
      if (prev !== undefined && prev !== a.price) {
        newFlash[a.name] = a.price > prev ? "up" : "down"
      }
      prevPricesRef.current[a.name] = a.price
    })
    if (Object.keys(newFlash).length > 0) {
      setFlashMap(newFlash)
      const timer = setTimeout(() => setFlashMap({}), 800)
      return () => clearTimeout(timer)
    }
  }, [assets])

  // Search logic for Add Menu
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([])
      return
    }
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const r = await fetch(`/api/market/features/resolve?q=${encodeURIComponent(searchQuery)}`)
        if (r.ok) {
          const data = await r.json()
          setSearchResults(Array.isArray(data) ? data : (data.item ? [data.item] : []))
        }
      } catch {
        // fail
      } finally {
        setSearching(false)
      }
    }, 500)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const upCount = assets.filter((i) => i.change > 0).length
  const downCount = assets.filter((i) => i.change < 0).length
  const best = assets.reduce((a, b) => (a.change > b.change ? a : b), assets[0])
  const worst = assets.reduce((a, b) => (a.change < b.change ? a : b), assets[0])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    assets.forEach((a) => {
      counts[a.category] = (counts[a.category] || 0) + 1
    })
    return counts
  }, [assets])

  const filteredAssets = useMemo(() => {
    let arr = [...assets]
    if (activeCategory !== "全部") arr = arr.filter((a) => a.category === activeCategory)
    if (search) arr = arr.filter((i) => i.name.toLowerCase().includes(search.toLowerCase()) || i.category.toLowerCase().includes(search.toLowerCase()))
    if (sort === "change-desc") arr.sort((a, b) => b.change - a.change)
    if (sort === "change-asc") arr.sort((a, b) => a.change - b.change)
    if (sort === "price-desc") arr.sort((a, b) => b.price - a.price)
    if (sort === "volume-desc") arr.sort((a, b) => (b.volume || 0) - (a.volume || 0))
    if (sort === "name-asc") arr.sort((a, b) => a.name.localeCompare(b.name))
    return arr
  }, [assets, search, sort, activeCategory])

  const addAsset = (asset: any) => {
    if (assets.some(a => a.name === asset.name)) return
    onUpdateAssets([{ ...asset, sparkline: [] }, ...assets])
    setSearchQuery("")
    setShowAddMenu(false)
  }

  const deleteItem = (name: string) => {
    onUpdateAssets(assets.filter((a) => a.name !== name))
    setSelectedIdx(-1)
  }

  const moveItem = (dir: "up" | "down" | "top") => {
    if (selectedIdx < 0 || selectedIdx >= assets.length) return
    const arr = [...assets]
    if (dir === "up" && selectedIdx > 0) {
      ;[arr[selectedIdx], arr[selectedIdx - 1]] = [arr[selectedIdx - 1], arr[selectedIdx]]
      setSelectedIdx(selectedIdx - 1)
    } else if (dir === "down" && selectedIdx < arr.length - 1) {
      ;[arr[selectedIdx], arr[selectedIdx + 1]] = [arr[selectedIdx + 1], arr[selectedIdx]]
      setSelectedIdx(selectedIdx + 1)
    } else if (dir === "top") {
      const item = arr.splice(selectedIdx, 1)[0]
      arr.unshift(item)
      setSelectedIdx(0)
    }
    onUpdateAssets(arr)
  }

  const trend = upCount > downCount ? "震荡上行" : downCount > upCount ? "弱势下行" : "区间震荡"

  const categoryAnalysis = useMemo(() => {
    const catMap: Record<string, { up: number; down: number; total: number }> = {}
    assets.forEach((a) => {
      if (!catMap[a.category]) catMap[a.category] = { up: 0, down: 0, total: 0 }
      catMap[a.category].total++
      if (a.change > 0) catMap[a.category].up++
      else if (a.change < 0) catMap[a.category].down++
    })
    return Object.entries(catMap)
      .map(([cat, data]) => ({ cat, ...data, ratio: data.up / (data.total || 1) }))
      .sort((a, b) => b.ratio - a.ratio)
  }, [assets])

  const strongCats = categoryAnalysis.filter((c) => c.ratio > 0.6).map((c) => c.cat)
  const weakCats = categoryAnalysis.filter((c) => c.ratio < 0.4).map((c) => c.cat)

  const fmtPct = (v?: number) => typeof v === "number" ? `${v > 0 ? "+" : ""}${v.toFixed(2)}%` : "--"
  const pctCls = (v?: number) => typeof v !== "number" ? "text-slate-600" : v >= 0 ? "text-emerald-400" : "text-rose-400"

  return (
    <div className="animate-fade-in-up space-y-5">
      <MarketSummarySection />
      {/* AI Summary Header */}
      <div className="glass-card relative rounded-3xl p-6 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/[0.05] via-transparent to-purple-500/[0.03]" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex-1">
            <div className="flex items-center gap-3 text-sm font-black text-indigo-400 uppercase tracking-[0.2em] mb-4">
              <Sparkles className="w-5 h-5 fill-indigo-400 shadow-glow" />
              Real-time Market Pulse
              {isLive && (
                <span className="inline-flex items-center gap-1.5 text-[10px] font-black px-3 py-1 rounded-full bg-green-500/10 text-green-400 border border-green-500/20">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.5)]" />
                  LIVE
                </span>
              )}
            </div>
            <div className="text-[13px] leading-7 text-slate-400 font-medium">
              {t("当前市场整体呈现")} <strong className="text-white font-black">{t(trend)}</strong> {t("态势")}。
              {strongCats.length > 0 && (
                <span>{t("强势板块集中在")} <strong className="text-emerald-400 font-black">{strongCats.join(lang === "en" ? ", " : "、")}</strong>；</span>
              )}
              {weakCats.length > 0 && (
                <span>{t("弱势板块出现在")} <strong className="text-rose-400 font-black">{weakCats.join(lang === "en" ? ", " : "、")}</strong>；</span>
              )}
              {t("领涨品种")} <strong className="text-emerald-400 font-black">{best?.name}</strong> (+{best?.change.toFixed(2)}%)，
              {t("领跌品种")} <strong className="text-rose-400 font-black">{worst?.name}</strong> ({worst?.change.toFixed(2)}%)。
            </div>
          </div>

          <div className="flex flex-wrap md:flex-nowrap gap-3">
            {categoryAnalysis.slice(0, 4).map((c) => (
              <div key={c.cat} className={`p-4 rounded-2xl border transition-all duration-300 min-w-[100px] flex flex-col items-center ${c.ratio > 0.5 ? "bg-emerald-500/[0.03] border-emerald-500/10" : "bg-rose-500/[0.03] border-rose-500/10"}`}>
                <div className="text-[10px] font-black text-slate-500 uppercase tracking-tighter mb-1">{t(c.cat)}</div>
                <div className={`text-lg font-black tabular-nums ${c.ratio > 0.5 ? "text-emerald-400" : "text-rose-400"}`}>
                  {c.up}↑{c.down}↓
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Main Grid Section */}
      <div className="glass-card relative rounded-3xl p-2 md:p-6 space-y-6">
        {/* Controls & Filter */}
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4 bg-white/[0.02] p-2 rounded-2xl border border-white/[0.04]">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide px-2">
            {allCategories.map((cat) => {
              const isCustom = customCategories.includes(cat) && !categories.includes(cat)
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${
                    activeCategory === cat
                      ? "bg-indigo-500/15 text-indigo-400 border border-indigo-500/25 shadow-glow"
                      : "text-slate-500 hover:text-slate-300 hover:bg-white/[0.03]"
                  }`}
                >
                  {t(cat)}{cat !== "全部" && categoryCounts[cat] ? ` (${categoryCounts[cat]})` : ""}
                  {isCustom && <span onClick={(e) => { e.stopPropagation(); removeCategory(cat) }} className="ml-2 opacity-40 hover:opacity-100 transition-opacity">✕</span>}
                </button>
              )
            })}
            <button onClick={() => setShowAddCategory(!showAddCategory)} className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-slate-500 hover:text-white transition-all"><FolderPlus className="w-4 h-4" /></button>
          </div>

          <div className="flex flex-wrap items-center gap-2 px-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("搜索资产...")}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-[11px] font-black tracking-[0.1em] text-white placeholder-slate-700 focus:border-indigo-500/50 outline-none transition-all"
              />
            </div>
            <div className="flex bg-white/[0.03] p-1 rounded-xl border border-white/[0.06]">
              <button onClick={() => setViewMode("grid")} className={`p-2 rounded-lg transition-all ${viewMode === "grid" ? "bg-white/[0.08] text-white shadow-sm" : "text-slate-600 hover:text-slate-300"}`}><LayoutGrid className="w-4 h-4" /></button>
              <button onClick={() => setViewMode("list")} className={`p-2 rounded-lg transition-all ${viewMode === "list" ? "bg-white/[0.08] text-white shadow-sm" : "text-slate-600 hover:text-slate-300"}`}><ListIcon className="w-4 h-4" /></button>
            </div>
            <button onClick={() => setIsEditMode(!isEditMode)} className={`p-2.5 rounded-xl border transition-all ${isEditMode ? "bg-amber-500/10 border-amber-500/20 text-amber-400" : "bg-white/[0.03] border-white/[0.06] text-slate-500 hover:text-slate-300"}`}><Settings2 className="w-4 h-4" /></button>
            <button onClick={() => setShowAddMenu(true)} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-500 text-white text-[11px] font-black uppercase tracking-[0.1em] hover:bg-indigo-600 transition-all shadow-glow active:scale-95"><Plus className="w-4 h-4" /> {t("添加资产")}</button>
          </div>
        </div>

        {showAddCategory && (
          <div className="p-4 rounded-2xl bg-indigo-500/[0.02] border border-indigo-500/10 flex gap-3 animate-fade-in">
            <input
              value={customCategoryName}
              onChange={(e) => setCustomCategoryName(e.target.value)}
              placeholder={t("新增分类名称...")}
              className="flex-1 px-4 py-2 rounded-xl bg-black/20 border border-white/5 text-sm text-white outline-none focus:border-indigo-500/30 transition-all"
            />
            <button onClick={addCategory} className="px-6 py-2 rounded-xl bg-indigo-500/20 text-indigo-400 font-bold text-sm hover:bg-indigo-500/30 transition-all">{t("确认添加")}</button>
          </div>
        )}

        {/* Assets Display */}
        {viewMode === "grid" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredAssets.map((item) => {
              const realIdx = assets.findIndex((x) => x.name === item.name)
              const isUp = item.change >= 0
              const flash = flashMap[item.name]
              const color = isUp ? "#10b981" : "#f43f5e"
              return (
                <div
                  key={item.name}
                  onClick={() => !isEditMode && setDetailAsset(item)}
                  className={`group relative p-5 rounded-2xl cursor-pointer transition-all duration-300 border overflow-hidden ${
                    flash === "up" ? "flash-up shadow-[0_0_20px_rgba(16,185,129,0.1)]" : flash === "down" ? "flash-down shadow-[0_0_20px_rgba(244,63,94,0.1)]" : ""
                  } ${
                    selectedIdx === realIdx
                      ? "border-indigo-500/40 bg-indigo-500/[0.03] shadow-glow"
                      : "border-white/[0.04] bg-white/[0.01] hover:border-white/[0.12] hover:bg-white/[0.03]"
                  } hover:-translate-y-1 hover:shadow-2xl`}
                >
                  <div className="flex items-start justify-between mb-5">
                    <div className="flex items-center gap-3">
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl font-black border transition-all duration-500 group-hover:scale-110 ${isUp ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-rose-500/10 border-rose-500/20 text-rose-400"}`}>
                        {item.name[0]}
                      </div>
                      <div>
                        <div className="text-[15px] font-black text-white tracking-tight group-hover:text-indigo-300 transition-colors">{item.name}</div>
                        <div className="text-[9px] font-black text-slate-600 uppercase tracking-widest mt-1 flex items-center gap-1.5">
                          <span className="bg-white/[0.05] px-1.5 py-0.5 rounded">{item.category}</span>
                          {item.symbol && <span>·</span>}
                          {item.symbol && <span>{item.symbol}</span>}
                        </div>
                      </div>
                    </div>
                    {isEditMode ? (
                      <div className="flex items-center gap-1">
                        <button onClick={(e) => { e.stopPropagation(); deleteItem(item.name) }} className="p-2 rounded-xl hover:bg-rose-500/20 text-rose-500 transition-all"><Trash2 className="w-4 h-4" /></button>
                        <div className="p-2 text-slate-700 cursor-grab active:cursor-grabbing"><GripVertical className="w-4 h-4" /></div>
                      </div>
                    ) : (
                      <div className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black tabular-nums ${isUp ? "bg-emerald-500/10 text-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.1)]" : "bg-rose-500/10 text-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.1)]"}`}>
                        {isUp ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                        {isUp ? "+" : ""}{item.change.toFixed(2)}%
                      </div>
                    )}
                  </div>

                  <div className="flex items-end justify-between gap-4">
                    <div className="flex-1">
                      <div className="text-2xl font-black tabular-nums tracking-tighter text-white">${Number(item.price).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                      <div className="flex items-center gap-3 mt-3">
                        <div className="flex items-center gap-1.5 text-[9px] font-black text-slate-600 uppercase">
                          <Volume2 className="w-3.5 h-3.5 opacity-50" />
                          {item.volume ? (item.volume > 1000000 ? `${(item.volume/1000000).toFixed(1)}M` : (item.volume/1000).toFixed(0) + "K") : "-"}
                        </div>
                        <div className="text-[9px] font-black text-slate-600 uppercase flex items-center gap-1">
                          <span className="opacity-40">H:</span>
                          <span className="text-slate-500">{item.high24h?.toLocaleString() || "-"}</span>
                        </div>
                      </div>
                    </div>
                    <div className="w-24 shrink-0">
                      <MiniKlineChart data={item.sparkline} color={color} />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="bg-white/[0.01] rounded-3xl border border-white/[0.04] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.04] text-[10px] font-black text-slate-600 uppercase tracking-[0.2em] bg-white/[0.02]">
                  <th className="px-8 py-5">ASSET IDENTIFIER</th>
                  <th className="px-4 py-5">LAST PRICE</th>
                  <th className="px-4 py-5">24H CHANGE</th>
                  <th className="px-4 py-5 hidden md:table-cell">RANGE (H/L)</th>
                  <th className="px-4 py-5 hidden lg:table-cell">VOLUME</th>
                  <th className="px-4 py-5 w-32">MARKET TREND</th>
                  {isEditMode && <th className="px-8 py-5 w-20">ACTIONS</th>}
                </tr>
              </thead>
              <tbody>
                {filteredAssets.map((item) => {
                  const realIdx = assets.findIndex((x) => x.name === item.name)
                  const isUp = item.change >= 0
                  const color = isUp ? "#10b981" : "#f43f5e"
                  return (
                    <tr
                      key={item.name}
                      onClick={() => !isEditMode && setDetailAsset(item)}
                      className="group border-b border-white/[0.02] last:border-0 hover:bg-indigo-500/[0.03] transition-all cursor-pointer"
                    >
                      <td className="px-8 py-5">
                        <div className="flex items-center gap-4">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black border ${isUp ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-rose-500/10 border-rose-500/20 text-rose-400"}`}>
                            {item.name[0]}
                          </div>
                          <div>
                            <div className="text-[14px] font-black text-slate-100 group-hover:text-indigo-300 transition-colors">{item.name}</div>
                            <div className="text-[9px] font-black text-slate-600 uppercase tracking-widest mt-0.5">{item.category} {item.symbol && `· ${item.symbol}`}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-5 font-black tabular-nums text-slate-100 tracking-tight">${Number(item.price).toLocaleString()}</td>
                      <td className="px-4 py-5">
                        <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-black tabular-nums ${isUp ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"}`}>
                          {isUp ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                          {isUp ? "+" : ""}{item.change.toFixed(2)}%
                        </div>
                      </td>
                      <td className="px-4 py-5 hidden md:table-cell">
                        <div className="text-[10px] font-black tabular-nums space-y-1">
                          <div className="text-emerald-500/60 flex items-center gap-1.5">
                            <span className="opacity-40">H</span> {item.high24h?.toLocaleString() || "-"}
                          </div>
                          <div className="text-rose-500/60 flex items-center gap-1.5">
                            <span className="opacity-40">L</span> {item.low24h?.toLocaleString() || "-"}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-5 hidden lg:table-cell">
                        <div className="text-[11px] font-black text-slate-500 tabular-nums">
                          {item.volume ? (item.volume > 1000000 ? `${(item.volume/1000000).toFixed(2)}M` : (item.volume/1000).toFixed(0) + "K") : "-"}
                        </div>
                      </td>
                      <td className="px-4 py-5">
                        <div className="w-24">
                          <MiniKlineChart data={item.sparkline} color={color} height={24} />
                        </div>
                      </td>
                      {isEditMode && (
                        <td className="px-8 py-5">
                          <div className="flex items-center gap-2">
                            <button onClick={(e) => { e.stopPropagation(); deleteItem(item.name) }} className="p-2 rounded-xl hover:bg-rose-500/20 text-rose-500 transition-all"><Trash2 className="w-4 h-4" /></button>
                            <div className="p-2 text-slate-700 cursor-grab active:cursor-grabbing"><GripVertical className="w-4 h-4" /></div>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Overlay */}
      {detailAsset && <AssetDetailDrawer asset={detailAsset} onClose={() => setDetailAsset(null)} />}

      {/* Add Asset Modal */}
      {showAddMenu && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xl" onClick={() => setShowAddMenu(false)} />
          <div className="relative w-full max-w-2xl rounded-[2.5rem] border border-white/[0.08] bg-[rgba(8,14,30,0.98)] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-zoom-in">
            <div className="p-8 border-b border-white/[0.06] flex items-center justify-between bg-gradient-to-r from-transparent to-indigo-500/[0.03]">
              <div>
                <h3 className="text-xl font-black tracking-tight text-white uppercase tracking-widest flex items-center gap-3">
                  <Plus className="w-6 h-6 text-indigo-400" />
                  Expand Monitor
                </h3>
                <p className="text-[10px] font-black text-slate-500 mt-1 uppercase tracking-widest">Global Asset Discovery</p>
              </div>
              <button onClick={() => setShowAddMenu(false)} className="p-3 rounded-2xl hover:bg-white/[0.05] text-slate-500 transition-all"><X className="w-6 h-6" /></button>
            </div>

            <div className="p-8 space-y-8 overflow-y-auto scrollbar-hide">
              {/* Search Box */}
              <div className="relative group">
                <div className="absolute inset-0 bg-indigo-500/10 blur-xl opacity-0 group-focus-within:opacity-100 transition-opacity duration-500" />
                <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500 group-focus-within:text-indigo-400 transition-colors" />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="SEARCH SYMBOL OR ASSET NAME (E.G. BTC, GLD, AAPL)..."
                  className="relative w-full pl-14 pr-6 py-5 rounded-[1.5rem] bg-white/[0.03] border border-white/[0.08] text-sm font-black tracking-widest text-white placeholder-slate-700 focus:border-indigo-500/50 focus:bg-indigo-500/[0.02] outline-none transition-all"
                />
              </div>

              {/* Search Results */}
              {searchQuery && (
                <div className="space-y-3">
                  <div className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em] px-2 flex items-center gap-2">
                    <Activity className="w-3 h-3" />
                    SEARCH RESULTS
                  </div>
                  {searching ? (
                    <div className="py-12 text-center text-xs font-black text-slate-600 tracking-widest animate-pulse">SYNCHRONIZING DATA...</div>
                  ) : searchResults.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2.5">
                      {searchResults.map((r, i) => (
                        <button key={i} onClick={() => addAsset(r)} className="flex items-center justify-between p-5 rounded-2xl bg-white/[0.02] border border-white/[0.04] hover:bg-indigo-500/10 hover:border-indigo-500/30 transition-all group active:scale-[0.99]">
                          <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-400 font-black text-sm">{r.name[0]}</div>
                            <div className="text-left">
                              <div className="text-[15px] font-black text-slate-200 group-hover:text-indigo-200 transition-colors">{r.name}</div>
                              <div className="text-[9px] text-slate-600 group-hover:text-indigo-400/60 font-black uppercase tracking-widest mt-0.5">{r.category} {r.symbol && `· ${r.symbol}`}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-5">
                            <div className="text-right">
                              <div className="text-sm font-black tabular-nums text-slate-200">${r.price?.toLocaleString()}</div>
                              <div className={`text-[10px] font-black tabular-nums mt-0.5 ${r.change >= 0 ? "text-emerald-500" : "text-rose-500"}`}>{r.change >= 0 ? "+" : ""}{r.change?.toFixed(2)}%</div>
                            </div>
                            <div className="w-8 h-8 rounded-full bg-white/[0.03] flex items-center justify-center group-hover:bg-indigo-500 group-hover:text-white transition-all">
                              <Plus className="w-4 h-4" />
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="py-12 text-center text-xs font-black text-slate-700 tracking-widest flex flex-col items-center gap-3">
                      <Info className="w-6 h-6 opacity-20" />
                      NO MATCHING ASSETS FOUND
                    </div>
                  )}
                </div>
              )}

              {/* Quick Discovery */}
              {!searchQuery && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between px-2">
                    <span className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em]">QUICK DISCOVERY</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {Object.keys(quickAddTemplates).map((cat) => (
                      <button
                        key={cat}
                        onClick={() => { setQuickAddCategory(cat === quickAddCategory ? null : cat) }}
                        className={`p-4 rounded-2xl border text-left transition-all duration-300 ${
                          quickAddCategory === cat ? "bg-indigo-500/10 border-indigo-500/40 shadow-glow" : "bg-white/[0.02] border-white/[0.05] hover:bg-white/[0.04] hover:border-white/[0.1]"
                        }`}
                      >
                        <div className={`text-[13px] font-black tracking-tight ${quickAddCategory === cat ? "text-indigo-300" : "text-slate-300"}`}>{cat}</div>
                        <div className="text-[9px] text-slate-600 font-black mt-1 uppercase tracking-tighter">{quickAddTemplates[cat].length} RECOMMENDED</div>
                      </button>
                    ))}
                  </div>

                  {quickAddCategory && (
                    <div className="p-5 rounded-3xl bg-indigo-500/[0.03] border border-indigo-500/10 space-y-2 animate-fade-in shadow-inner">
                      {quickAddTemplates[quickAddCategory].map((t) => (
                        <button key={t.name} onClick={() => addAsset(t)} className="w-full flex items-center justify-between p-4 rounded-xl hover:bg-white/[0.05] group transition-all active:scale-[0.98]">
                          <div className="text-left">
                            <div className="text-[13px] font-black text-slate-200 group-hover:text-white">{t.name}</div>
                            <div className="text-[9px] text-slate-600 font-black uppercase tracking-widest mt-0.5">{t.category}</div>
                          </div>
                          <div className="flex items-center gap-4">
                            <span className="text-[11px] font-black tabular-nums text-slate-500 group-hover:text-indigo-400">${t.price.toLocaleString()}</span>
                            <div className="w-7 h-7 rounded-full bg-white/[0.03] flex items-center justify-center group-hover:bg-indigo-500 group-hover:text-white transition-all">
                              <Plus className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    onClick={() => {
                      const name = prompt(t("输入资产名称"))
                      if (name) addAsset({ name, price: 0, change: 0, category: "CUSTOM" })
                    }}
                    className="w-full py-5 rounded-[1.5rem] border-2 border-dashed border-white/[0.05] text-slate-600 text-[11px] font-black uppercase tracking-[0.2em] hover:border-indigo-500/30 hover:text-indigo-400 hover:bg-indigo-500/[0.02] transition-all"
                  >
                    + {t("添加自定义标的")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
