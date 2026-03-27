import { useState, useEffect, useMemo, useRef, useCallback } from "react"
import { Search, Plus, Trash2, Zap, Brain, ArrowRight, Clock, Globe, Radio, ChevronDown, ChevronRight, TrendingUp, TrendingDown, Newspaper, BarChart3, Activity, X, Copy, CheckCircle2, Users, Library } from "lucide-react"
import {
  type AbnormalAlert,
  hotNews, latestNews, newsCategories, newsTagFilters, newsRegionFilters, signalMessages,
  getIndicators, indicatorSymbols, indicatorCategories, type TechIndicator, indicatorGuides, indicatorComboElements, indicatorTerms, indicatorNewElements,
  generateKlineData, type KlineBar,
  defaultCausals, type CausalItem, correlationData, type MarketAsset, type NewsItem,
} from "../data/market-data"
import { useI18n } from "../lib/i18n"

interface Props {
  activeTab: string
  assets: MarketAsset[]
  alerts: AbnormalAlert[]
  selectedAsset: MarketAsset | null
}

export default function AnalysisTab({ activeTab, assets, alerts, selectedAsset }: Props) {
  return (
    <div className="animate-fade-in-up">
      {activeTab === "news" && <NewsSection />}
      {activeTab === "indicator" && <IndicatorSection />}
      {activeTab === "corr" && <CausalSection assets={assets} alerts={alerts} selectedAsset={selectedAsset} />}
    </div>
  )
}

// ==================== News Section ====================
function NewsSection() {
  const [signalIdx, setSignalIdx] = useState(0)
  const [selectedCats, setSelectedCats] = useState<string[]>([])
  const [selectedTag, setSelectedTag] = useState("all")
  const [selectedRegion, setSelectedRegion] = useState("全球")
  const [selectedSrc, setSelectedSrc] = useState("all")
  const [query, setQuery] = useState("")
  const [pageSize, setPageSize] = useState(120)
  const [newsSort, setNewsSort] = useState("weight")
  const [liveTime, setLiveTime] = useState(new Date())
  const [expandedNews, setExpandedNews] = useState<number | null>(null)
  const [analysisMap, setAnalysisMap] = useState<Record<string, { provider: string; relevance: number; relevanceReason: string; fundamental: string; direction: string; summary: string }>>({})
  const [newsItems, setNewsItems] = useState<NewsItem[]>(() => [...hotNews])
  const [breaking, setBreaking] = useState<typeof latestNews>(() => [...latestNews])
  const [cursor, setCursor] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loadMoreRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const id = setInterval(() => setSignalIdx((i) => (i + 1) % signalMessages.length), 3500)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const id = setInterval(() => setLiveTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  const fetchPage = async (nextCursor: number, replace: boolean) => {
    setLoading(true)
    setError(null)
    try {
      const url = new URL("/api/news", window.location.origin)
      url.searchParams.set("limit", String(pageSize))
      url.searchParams.set("cursor", String(nextCursor))
      url.searchParams.set("tag", selectedTag)
      url.searchParams.set("region", selectedRegion)
      if (selectedSrc !== "all") url.searchParams.set("src", selectedSrc)
      if (query.trim()) url.searchParams.set("q", query.trim())
      const r = await fetch(url)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const data = await r.json()
      const items: NewsItem[] = Array.isArray(data.items) ? data.items : []
      const newCursor: number = typeof data.nextCursor === "number" ? data.nextCursor : nextCursor + items.length
      const more: boolean = typeof data.hasMore === "boolean" ? data.hasMore : items.length > 0
      setCursor(newCursor)
      setHasMore(more)
      setNewsItems((prev) => (replace ? items : [...prev, ...items]))
    } catch {
      setError("新闻拉取失败")
      setNewsItems([])
      setHasMore(false)
    } finally {
      setLoading(false)
    }
  }

  const refreshNews = async () => {
    setExpandedNews(null)
    setCursor(0)
    setHasMore(true)
    await fetchPage(0, true)
  }

  useEffect(() => {
    refreshNews()
  }, [selectedTag, selectedRegion, selectedSrc, query, pageSize])

  useEffect(() => {
    const id = setInterval(() => {
      if (!loading) fetchPage(0, true)
    }, 45000)
    return () => clearInterval(id)
  }, [loading, pageSize, selectedTag, selectedRegion, selectedSrc, query])

  useEffect(() => {
        const fetchLatest = async () => {
      try {
        const url = new URL("/api/news/latest", window.location.origin)
            url.searchParams.set("limit", "30")
        const r = await fetch(url)
        if (!r.ok) return
        const data = await r.json()
        if (Array.isArray(data.items)) setBreaking(data.items)
      } catch {}
    }
    fetchLatest()
    const id = setInterval(fetchLatest, 15000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const el = loadMoreRef.current
    if (!el) return
    if (!hasMore) return
    if (loading) return

    const obs = new IntersectionObserver(
      (entries) => {
        const e = entries[0]
        if (e && e.isIntersecting && hasMore && !loading) {
          fetchPage(cursor, false)
        }
      },
      { root: null, rootMargin: "400px", threshold: 0 }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [cursor, hasMore, loading])

  const toggleCat = (cat: string) => {
    setSelectedCats((prev) => prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat])
  }

  const srcOptions = useMemo(() => {
    const set = new Set<string>()
    newsItems.forEach((n) => { if (n.src) set.add(String(n.src)) })
    breaking.forEach((n) => { if (n.src) set.add(String(n.src)) })
    return ["all", ...Array.from(set).sort((a, b) => a.localeCompare(b))]
  }, [newsItems, breaking])

  const filteredNews = useMemo(() => {
    let list = [...newsItems]
    if (selectedCats.length > 0) list = list.filter((n) => selectedCats.some((s) => n.categories.includes(s)))
    if (selectedTag !== "all") list = list.filter((n) => n.tag === selectedTag)
    if (selectedRegion !== "全球") list = list.filter((n) => n.region === selectedRegion)
    if (selectedSrc !== "all") list = list.filter((n) => n.src === selectedSrc)
    if (newsSort === "weight") list.sort((a, b) => b.weight - a.weight)
    if (newsSort === "time") list.sort((a, b) => a.rank - b.rank)
    if (newsSort === "impact") list.sort((a, b) => {
      const order = { "极高": 4, "高": 3, "中": 2, "低": 1 }
      return (order[b.impact || "低"] || 0) - (order[a.impact || "低"] || 0)
    })
    return list
  }, [newsItems, selectedCats, selectedTag, selectedRegion, selectedSrc, query, newsSort])

  const hotTop10 = useMemo(() => {
    const score = (n: NewsItem) => {
      const impact = n.impact === "极高" ? 40 : n.impact === "高" ? 25 : n.impact === "中" ? 12 : 4
      return (Number(n.weight) || 0) + impact
    }
    return [...filteredNews].sort((a, b) => score(b) - score(a)).slice(0, 10)
  }, [filteredNews])

  const moreNews = useMemo(() => filteredNews.slice(10), [filteredNews])

  const analyze = async (item: NewsItem) => {
    const key = `${item.rank}_${item.title}`
    if (analysisMap[key]) return
    try {
      const r = await fetch("/api/news/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: item.title, src: item.src, tag: item.tag, region: item.region, query }),
      })
      if (!r.ok) return
      const data = await r.json()
      if (!data || data.ok !== true) return
      setAnalysisMap((prev) => ({
        ...prev,
        [key]: {
          provider: String(data.provider || ""),
          relevance: Number(data.relevance) || 0,
          relevanceReason: String(data.relevanceReason || ""),
          fundamental: String(data.fundamental || ""),
          direction: String(data.direction || ""),
          summary: String(data.summary || ""),
        },
      }))
    } catch {}
  }

  const impactColor = (impact?: string) => {
    switch (impact) {
      case "极高": return "bg-red-500/10 text-red-400 border-red-500/15"
      case "高": return "bg-amber-500/10 text-amber-400 border-amber-500/15"
      case "中": return "bg-blue-500/10 text-blue-400 border-blue-500/15"
      default: return "bg-slate-500/10 text-slate-400 border-slate-500/15"
    }
  }

  return (
    <div className="space-y-5">
      {/* Live Header */}
      <div className="relative overflow-hidden rounded-2xl border border-primary/10">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/[0.06] via-secondary/[0.04] to-primary/[0.06]" />
        <div className="relative flex items-center gap-4 p-5 sm:p-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center shadow-[0_4px_20px_rgba(var(--primary),0.25)] shrink-0">
            <Globe className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-bold mb-1 flex items-center gap-2 text-foreground">
              国际新闻实时监控中心
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/15">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                LIVE
              </span>
            </h2>
            <p className="text-[12px] text-muted-foreground">
              覆盖华尔街日报 · 路透社 · 彭博社 · CNBC · BBC · 金十数据 · CoinDesk · 日经新闻等全球权威信源
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
            <Radio className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
            {liveTime.toLocaleTimeString("zh-CN", { hour12: false })}
          </div>
        </div>
      </div>

      {/* Signal Box */}
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <h2 className="text-sm font-bold mb-3 flex items-center gap-2">
          <Zap className="w-4 h-4 text-green-400" />
          新闻因子强烈买入信号
        </h2>
        <div className="relative bg-gradient-to-r from-green-500/[0.04] to-cyan-500/[0.03] border border-green-500/10 rounded-xl p-5 flex items-center justify-center min-h-[60px] overflow-hidden">
          <div className="absolute w-[200px] h-[200px] bg-green-500/[0.06] rounded-full blur-[60px] animate-signal-pulse" />
          <div className="absolute top-2.5 right-2.5 bg-gradient-to-r from-green-500 to-emerald-500 text-white text-[9px] px-2.5 py-1 rounded-md font-extrabold tracking-wider shadow-[0_4px_12px_rgba(34,197,94,0.3)]">BUY</div>
          <div className="text-sm text-green-400 font-bold relative z-10 text-center transition-all duration-300">
            {signalMessages[signalIdx]}
          </div>
        </div>
      </div>

      {/* Hot News with Filters */}
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-indigo-400" />
              国际新闻因子监控
            </h2>
            <p className="text-[11px] text-slate-500 mt-1">多维度筛选 · 影响力评级 · 关联品种追踪 · 因子类型标注</p>
          </div>
          <span className="text-[10px] text-slate-500 tabular-nums">{filteredNews.length}条新闻</span>
        </div>

        {/* Region Filter */}
        <div className="flex gap-1.5 mb-2 overflow-x-auto scrollbar-hide">
          {newsRegionFilters.map((r) => (
            <button key={r} onClick={() => setSelectedRegion(r)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${selectedRegion === r ? "bg-primary/15 text-primary border border-primary/25" : "bg-muted text-muted-foreground border border-[color:var(--finstar-border-soft)] hover:bg-muted/60"}`}>
              {r}
            </button>
          ))}
        </div>

        {/* Tag Filter */}
        <div className="flex gap-1.5 mb-2 overflow-x-auto scrollbar-hide">
          {newsTagFilters.map((t) => (
            <button key={t.value} onClick={() => setSelectedTag(t.value)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${selectedTag === t.value ? "bg-secondary/15 text-secondary border border-secondary/25" : "bg-muted text-muted-foreground border border-[color:var(--finstar-border-soft)] hover:bg-muted/60"}`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* Asset Filter */}
        <div className="flex flex-wrap gap-1.5 mb-2">
          {newsCategories.map((cat) => (
            <button key={cat} onClick={() => toggleCat(cat)} className={`px-2 py-0.5 rounded-lg text-[10px] font-medium transition-all ${selectedCats.includes(cat) ? "bg-primary/15 text-primary border border-primary/25" : "bg-muted text-muted-foreground border border-[color:var(--finstar-border-soft)] hover:bg-muted/60"}`}>
              {cat}
            </button>
          ))}
          {selectedCats.length > 0 && (
            <button onClick={() => setSelectedCats([])} className="px-2 py-0.5 rounded-lg text-[10px] font-medium bg-destructive/10 text-destructive border border-destructive/15 hover:bg-destructive/20 transition-all">
              清除
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr,160px,120px] gap-2 mb-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标题 / 来源..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-background border border-[color:var(--finstar-border-soft)] text-sm text-foreground placeholder-muted-foreground focus:border-primary/50 outline-none transition-all"
            />
          </div>
          <select
            value={selectedSrc}
            onChange={(e) => setSelectedSrc(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-background border border-[color:var(--finstar-border-soft)] text-sm text-foreground outline-none focus:border-primary/50"
          >
            {srcOptions.map((s) => (
              <option key={s} value={s} className="bg-background">
                {s === "all" ? "全部来源" : s}
              </option>
            ))}
          </select>
          <select
            value={String(pageSize)}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-lg bg-background border border-[color:var(--finstar-border-soft)] text-sm text-foreground outline-none focus:border-primary/50"
          >
            {[30, 60, 90].map((n) => (
              <option key={n} value={String(n)} className="bg-background">
                每次 {n} 条
              </option>
            ))}
          </select>
        </div>

        {/* Sort */}
        <div className="flex gap-1.5 mb-4">
          {[
            { value: "weight", label: "按重要程度" },
            { value: "time", label: "按发布时间" },
            { value: "impact", label: "按影响力" },
          ].map((s) => (
            <button key={s.value} onClick={() => setNewsSort(s.value)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all ${newsSort === s.value ? "bg-primary/15 text-primary border border-primary/25" : "bg-muted text-muted-foreground border border-[color:var(--finstar-border-soft)] hover:bg-muted/60"}`}>
              {s.label}
            </button>
          ))}
        </div>

        {/* Top 10 */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="text-[12px] font-bold text-foreground/80">新闻排行榜 TOP 10</div>
            <div className="text-[10px] text-muted-foreground">按关注度/热度实时刷新</div>
          </div>
          <div className="space-y-2.5">
            {hotTop10.map((item, idx) => {
            const rankCls = idx === 0 ? "bg-gradient-to-br from-red-500 to-orange-500" : idx === 1 ? "bg-gradient-to-br from-amber-500 to-yellow-400" : idx === 2 ? "bg-gradient-to-br from-indigo-500 to-purple-500" : "bg-muted"
            const isExpanded = expandedNews === item.rank
              const aKey = `${item.rank}_${item.title}`
              const a = analysisMap[aKey]
            return (
              <div key={item.rank}>
                <div
                  onClick={() => {
                    const next = isExpanded ? null : item.rank
                    setExpandedNews(next)
                    if (next !== null) analyze(item)
                  }}
                  className="flex items-center p-5 bg-card/40 rounded-2xl gap-4 hover:bg-card/60 transition-all border border-[color:var(--finstar-border-soft)] cursor-pointer"
                >
                  <div className={`w-9 h-9 rounded-xl text-white text-[12px] font-extrabold flex items-center justify-center shrink-0 ${rankCls}`}>
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold mb-1 truncate text-foreground">{item.title}</div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-2 flex-wrap">
                      <span>来源：{item.src}</span>
                      <span>{item.time}</span>
                      <span className="bg-amber-500/10 text-amber-500 px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide">{item.tag}</span>
                      {item.region && <span className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-[9px] font-bold">{item.region}</span>}
                      {item.impact && <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${impactColor(item.impact)}`}>影响{item.impact}</span>}
                      {a && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold border bg-muted text-muted-foreground border-[color:var(--finstar-border-soft)]">相关性{a.relevance}</span>}
                    </div>
                  </div>
                  <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                </div>
                {/* Expanded detail */}
                {isExpanded && (
                  <div className="ml-12 mr-2 mt-2 mb-3 p-4 rounded-xl bg-card/20 border border-[color:var(--finstar-border-soft)] animate-fade-in-up">
                    {a ? (
                      <div className="mb-3 p-3 rounded-xl bg-muted/30 border border-[color:var(--finstar-border-soft)]">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-[11px] text-muted-foreground">AI分析（{a.provider === "llm" ? "大模型" : "规则"}）</div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] px-2 py-0.5 rounded bg-muted border border-[color:var(--finstar-border-soft)] text-foreground font-bold">相关性 {a.relevance}/100</span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-muted border border-[color:var(--finstar-border-soft)] text-foreground font-bold">基本面 {a.fundamental}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-muted border border-[color:var(--finstar-border-soft)] text-foreground font-bold">{a.direction}</span>
                          </div>
                        </div>
                        <div className="mt-2 text-[11px] text-muted-foreground leading-6">相关性判断：{a.relevanceReason}</div>
                        <div className="mt-1 text-[11px] text-foreground/80 leading-6">{a.summary}</div>
                      </div>
                    ) : (
                      <div className="mb-3 text-[11px] text-muted-foreground">AI分析生成中...</div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
                      {item.factorType && (
                        <div>
                          <span className="text-muted-foreground block mb-0.5">因子类型</span>
                          <span className="text-primary font-bold">{item.factorType}</span>
                        </div>
                      )}
                      {item.region && (
                        <div>
                          <span className="text-muted-foreground block mb-0.5">影响区域</span>
                          <span className="text-secondary font-bold">{item.region}</span>
                        </div>
                      )}
                      {item.impact && (
                        <div>
                          <span className="text-muted-foreground block mb-0.5">市场影响力</span>
                          <span className={`font-bold ${item.impact === "极高" ? "text-rose-500" : item.impact === "高" ? "text-amber-500" : "text-primary"}`}>{item.impact}</span>
                        </div>
                      )}
                    </div>
                    {item.affectedAssets && item.affectedAssets.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-[color:var(--finstar-border-soft)]">
                        <span className="text-[10px] text-muted-foreground block mb-1">关联品种</span>
                        <div className="flex flex-wrap gap-1">
                          {item.affectedAssets.map((a) => (
                            <span key={a} className="px-2 py-0.5 rounded text-[10px] font-medium bg-primary/10 text-primary border border-primary/15">{a}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="mt-2 pt-2 border-t border-[color:var(--finstar-border-soft)]">
                      <div className="text-[10px] text-muted-foreground">新闻来源：{item.src}</div>
                      {item.link ? (
                        <a href={item.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="mt-1 inline-block text-[11px] text-primary hover:text-primary/80 transition-all break-all">
                          阅读全文：{item.link}
                        </a>
                      ) : (
                        <div className="text-[11px] text-muted-foreground mt-1">暂无全文链接</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
            })}
          </div>
        </div>

        {/* More */}
        {moreNews.length > 0 && (
          <div className="mt-6">
            <div className="flex items-center justify-between mb-3">
              <div className="text-[12px] font-bold text-slate-300">更多新闻</div>
              <div className="text-[10px] text-slate-600">继续下拉/加载更多</div>
            </div>
            <div className="space-y-2.5">
              {moreNews.map((item) => {
                const isExpanded = expandedNews === item.rank
                const aKey = `${item.rank}_${item.title}`
                const a = analysisMap[aKey]
                return (
                  <div key={item.rank}>
                    <div
                      onClick={() => {
                        const next = isExpanded ? null : item.rank
                        setExpandedNews(next)
                        if (next !== null) analyze(item)
                      }}
                      className="flex items-center p-4 bg-black/25 rounded-2xl gap-4 hover:bg-black/30 transition-all border border-white/[0.04] cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl text-white text-[12px] font-extrabold flex items-center justify-center shrink-0 bg-slate-800">
                        •
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[14px] font-semibold mb-1 truncate text-slate-200">{item.title}</div>
                        <div className="text-[11px] text-slate-600 flex items-center gap-2 flex-wrap">
                          <span>来源：{item.src}</span>
                          <span>{item.time}</span>
                          {item.impact && <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${impactColor(item.impact)}`}>影响{item.impact}</span>}
                          {a && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold border bg-white/[0.02] text-slate-300 border-white/[0.06]">相关性{a.relevance}</span>}
                        </div>
                      </div>
                      <ChevronRight className={`w-3.5 h-3.5 text-slate-700 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                    </div>
                    {isExpanded && (
                      <div className="ml-12 mr-2 mt-2 mb-3 p-4 rounded-xl bg-black/25 border border-white/[0.05] animate-fade-in-up">
                        {a ? (
                          <div className="mb-3 p-3 rounded-xl bg-black/30 border border-white/[0.05]">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="text-[11px] text-slate-500">AI分析（{a.provider === "llm" ? "大模型" : "规则"}）</div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.02] border border-white/[0.06] text-slate-300 font-bold">相关性 {a.relevance}/100</span>
                                <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.02] border border-white/[0.06] text-slate-300 font-bold">基本面 {a.fundamental}</span>
                                <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.02] border border-white/[0.06] text-slate-300 font-bold">{a.direction}</span>
                              </div>
                            </div>
                            <div className="mt-2 text-[11px] text-slate-500 leading-6">相关性判断：{a.relevanceReason}</div>
                            <div className="mt-1 text-[11px] text-slate-400 leading-6">{a.summary}</div>
                          </div>
                        ) : (
                          <div className="mb-3 text-[11px] text-slate-600">AI分析生成中...</div>
                        )}
                        <div className="mt-2 pt-2 border-t border-white/[0.03]">
                          <div className="text-[10px] text-slate-600">新闻来源：{item.src}</div>
                          {item.link ? (
                            <a href={item.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="mt-1 inline-block text-[11px] text-indigo-400 hover:text-indigo-300 transition-all break-all">
                              阅读全文：{item.link}
                            </a>
                          ) : (
                            <div className="text-[11px] text-slate-600 mt-1">暂无全文链接</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-red-500/8 border border-red-500/15 text-[11px] text-red-400">
            {error}
          </div>
        )}

        <div className="mt-4 flex items-center justify-center">
          {hasMore ? (
            <button
              onClick={() => fetchPage(cursor, false)}
              disabled={loading}
              className="px-4 py-2 rounded-xl text-[12px] font-semibold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 hover:bg-indigo-500/15 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "加载中..." : "加载更多"}
            </button>
          ) : (
            <span className="text-[10px] text-slate-600">已加载到底</span>
          )}
        </div>
        <div ref={loadMoreRef} className="h-px w-full" />
      </div>

      <div className="glass-card relative rounded-2xl p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-3">
          <span className="px-2 py-0.5 rounded text-[9px] font-extrabold bg-red-500 text-white tracking-wider animate-pulse">快讯</span>
          <span className="text-[12px] font-bold text-slate-300">最新快讯</span>
          <button
            onClick={() => refreshNews()}
            className="ml-auto text-[10px] px-2 py-1 rounded-lg bg-white/[0.03] text-slate-500 border border-white/[0.05] hover:bg-white/[0.06] hover:text-slate-300 transition-all"
            disabled={loading}
          >
            {loading ? "刷新中..." : "刷新"}
          </button>
        </div>
        <div className="space-y-1.5">
          {breaking.slice(0, 8).map((item: any, i) => {
            const key = String(item?.id || i)
            const isExpanded = expandedNews === -1000 - i
            const cls = item.important ? "text-slate-200 font-semibold" : "text-slate-400"
            return (
              <div key={key} className="rounded-xl bg-[rgba(8,14,30,0.55)] border border-white/[0.03] hover:bg-[rgba(18,28,55,0.6)] transition-all overflow-hidden">
                <div
                  className="flex items-center gap-3 px-3.5 py-3 cursor-pointer"
                  onClick={() => setExpandedNews(isExpanded ? null : (-1000 - i))}
                >
                  <span className="text-[10px] text-slate-600 tabular-nums whitespace-nowrap">{item.time}</span>
                  {item.important && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0 animate-pulse" />}
                  <span className={`text-[12px] flex-1 min-w-0 truncate ${cls}`}>{item.title}</span>
                  <ChevronRight className={`w-3.5 h-3.5 text-slate-600 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                </div>
                <div className="px-3.5 pb-3 -mt-1">
                  <div className="text-[9px] text-slate-600 flex items-center gap-2 flex-wrap">
                    <span>来源：{item.src}</span>
                    {item.region && <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-500">{item.region}</span>}
                    {item.impact && <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${impactColor(item.impact)}`}>影响{item.impact}</span>}
                    {item.tag && <span className="bg-amber-500/8 text-amber-400 px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide">{item.tag}</span>}
                  </div>
                </div>
                {isExpanded && (
                  <div className="px-3.5 pb-3 pt-0 border-t border-white/[0.03]">
                    {item.link ? (
                      <a
                        href={String(item.link)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 transition-all break-all"
                      >
                        阅读全文：{String(item.link)}
                      </a>
                    ) : (
                      <div className="text-[11px] text-slate-600">暂无全文链接</div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ==================== Indicator Section ====================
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
        {/* Date labels */}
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

function IndicatorSection() {
  const [symbol, setSymbol] = useState("BTC")
  const [indicators, setIndicators] = useState<TechIndicator[]>([])
  const [filterCat, setFilterCat] = useState("all")
  const [klineData, setKlineData] = useState<KlineBar[]>([])
  const [klineProvider, setKlineProvider] = useState<"binance" | "stooq" | "fallback">("fallback")
  const [showCorrelation, setShowCorrelation] = useState(false)
  const [comboCompact, setComboCompact] = useState(true)
  const [indicatorSearch, setIndicatorSearch] = useState("")
  const [customCombo, setCustomCombo] = useState<string[]>([])

  const indicatorLibrary = useMemo(() => {
    const base = [
      { name: "MA (移动平均线)", category: "trend", desc: "最基础的趋势指标" },
      { name: "EMA (指数移动平均线)", category: "trend", desc: "对近期价格更敏感" },
      { name: "RSI (相对强弱指数)", category: "oscillator", desc: "衡量超买超卖" },
      { name: "MACD (平滑异同移动平均线)", category: "trend", desc: "趋势与动量结合" },
      { name: "Bollinger Bands (布林带)", category: "volatility", desc: "衡量价格波动区间" },
      { name: "KDJ (随机指标)", category: "oscillator", desc: "对价格波动反应极快" },
      { name: "Stochastic RSI", category: "oscillator", desc: "RSI 的随机指标" },
      { name: "ATR (真实波幅)", category: "volatility", desc: "衡量波动性强度" },
      { name: "Ichimoku Cloud (一目均衡表)", category: "trend", desc: "综合趋势、支撑、压力" },
      { name: "Volume (成交量)", category: "volume", desc: "最基础的量价指标" },
      { name: "VWAP (成交量加权平均价)", category: "volume", desc: "机构常用的基准价" },
      { name: "OBV (能量潮)", category: "volume", desc: "量先于价的典型体现" },
      { name: "Fibonacci Retracement (斐波那契回调)", category: "pattern", desc: "寻找潜在支撑压力位" },
      { name: "Pivot Points (枢轴点)", category: "pattern", desc: "基于昨日高低收计算压力支撑" },
      { name: "Parabolic SAR (抛物线转向)", category: "trend", desc: "趋势跟踪与止损参考" },
      { name: "ADX (平均趋向指数)", category: "trend", desc: "衡量趋势强弱，不分方向" },
      { name: "CCI (顺势指标)", category: "oscillator", desc: "衡量价格与其平均水平的偏离" },
      { name: "SuperTrend (超级趋势)", category: "trend", desc: "简单直观的趋势跟随" },
    ]
    return base.filter(i => 
      i.name.toLowerCase().includes(indicatorSearch.toLowerCase()) || 
      i.desc.toLowerCase().includes(indicatorSearch.toLowerCase())
    )
  }, [indicatorSearch])

  const addToCombo = (name: string) => {
    if (!customCombo.includes(name)) setCustomCombo([...customCombo, name])
  }
  
  const removeFromCombo = (name: string) => {
    setCustomCombo(customCombo.filter(n => n !== name))
  }

  const fetchIndicators = useCallback(async (sym: string) => {
    try {
      const u = new URL("/api/market/features/indicators", window.location.origin)
      u.searchParams.set("symbol", sym)
      u.searchParams.set("timeframe", "1d")
      const r = await fetch(u)
      if (!r.ok) throw new Error("http")
      const js = await r.json()
      if (js.rsi) {
        // Map backend indicators to the TechIndicator format
        const base = getIndicators(sym)
        const updated = base.map(ind => {
            if (ind.name === "RSI (14)") return { ...ind, value: js.rsi, signal: (parseFloat(js.rsi) > 70 ? "卖出" : parseFloat(js.rsi) < 30 ? "买入" : "中性") as TechIndicator["signal"] }
            if (ind.name === "MA (20)") return { ...ind, value: js.ma20, signal: (parseFloat(js.ma20) < parseFloat(js.lastPrice) ? "买入" : "卖出") as TechIndicator["signal"] }
            if (ind.name === "MA (50)") return { ...ind, value: js.ma50, signal: (parseFloat(js.ma50) < parseFloat(js.lastPrice) ? "买入" : "卖出") as TechIndicator["signal"] }
          return ind
        })
        setIndicators(updated)
      }
    } catch {
      setIndicators([])
    }
  }, [])

  const fetchKline = useCallback(async (sym: string) => {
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
      setKlineProvider(provider || "binance")
      setKlineData(bars)
    } catch {
      setKlineProvider("fallback")
      setKlineData([])
    }
  }, [])

  const refresh = (sym: string) => {
    fetchIndicators(sym)
    fetchKline(sym)
  }

  useEffect(() => {
    fetchIndicators(symbol)
    fetchKline(symbol)
  }, [fetchIndicators, fetchKline, symbol])

  const filtered = useMemo(() => {
    if (filterCat === "all") return indicators
    return indicators.filter((ind) => ind.category === filterCat)
  }, [indicators, filterCat])

  const buyCount = indicators.filter((i) => i.signal === "买入" || i.signal === "偏多").length
  const sellCount = indicators.filter((i) => i.signal === "卖出" || i.signal === "偏空").length
  const neutralCount = indicators.filter((i) => i.signal === "中性").length
  const avgCorrelation = indicators.length > 0 ? (indicators.reduce((s, i) => s + i.correlation, 0) / indicators.length) : 0

  return (
    <div className="space-y-5">
      {/* AI Summary */}
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-bold mb-4 flex items-center gap-2">
          <Brain className="w-4 h-4 text-indigo-400" />
          综合技术指标分析 · {symbol}
        </h2>
        <div className="flex items-center gap-4 p-4 bg-gradient-to-r from-indigo-500/[0.06] to-purple-500/[0.04] border border-indigo-500/10 rounded-xl">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center shrink-0">
            <Brain className="w-5 h-5 text-white" />
          </div>
          <div className="text-[13px] text-slate-400 leading-7 flex-1">
            <strong className="text-white">{symbol}</strong> 共分析 <strong className="text-indigo-400">{indicators.length}</strong> 项技术指标：
            <strong className="text-green-400"> {buyCount}</strong> 项看多，
            <strong className="text-red-400"> {sellCount}</strong> 项看空，
            <strong className="text-slate-300"> {neutralCount}</strong> 项中性。
            综合涨跌相关性 <strong className={avgCorrelation > 0 ? "text-green-400" : "text-red-400"}>{avgCorrelation > 0 ? "+" : ""}{avgCorrelation.toFixed(2)}</strong>。
            {buyCount > sellCount ? " 多数指标偏多，建议关注突破确认。" : buyCount < sellCount ? " 空头信号占优，注意风险控制。" : " 多空均衡，等待方向选择。"}
          </div>
        </div>
        {/* Quick stats */}
        <div className="grid grid-cols-4 gap-2 mt-3">
          {[
            { label: "看多信号", value: buyCount, color: "text-green-400", bg: "bg-green-500/8" },
            { label: "看空信号", value: sellCount, color: "text-red-400", bg: "bg-red-500/8" },
            { label: "中性信号", value: neutralCount, color: "text-slate-300", bg: "bg-slate-500/8" },
            { label: "涨跌相关性", value: `${avgCorrelation > 0 ? "+" : ""}${avgCorrelation.toFixed(2)}`, color: avgCorrelation > 0 ? "text-green-400" : "text-red-400", bg: "bg-indigo-500/8" },
          ].map((s) => (
            <div key={s.label} className={`text-center p-2.5 rounded-lg ${s.bg}`}>
              <div className={`text-lg font-black tabular-nums ${s.color}`}>{s.value}</div>
              <div className="text-[9px] text-slate-500 font-medium">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        {/* Symbol selector */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-3">
          <div>
            <h2 className="text-base font-bold">K线图 + 技术指标叠加分析</h2>
            <p className="text-[12px] text-slate-500 mt-1">选择品种查看K线走势和{indicators.length}项技术指标详情</p>
          </div>
          <button onClick={() => setShowCorrelation(!showCorrelation)} className={`px-3 py-1.5 rounded-lg text-[11px] font-medium transition-all ${showCorrelation ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
            <BarChart3 className="w-3 h-3 inline mr-1" />
            {showCorrelation ? "隐藏相关性" : "显示涨跌相关性"}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-4">
          {indicatorSymbols.map((s) => (
            <button key={s.value} onClick={() => { setSymbol(s.value); refresh(s.value) }} className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${symbol === s.value ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
              {s.label}
            </button>
          ))}
        </div>

        {/* K-line Chart */}
        <div className="w-full bg-[rgba(8,14,30,0.7)] rounded-xl border border-white/[0.03] mb-5 p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] text-slate-500 font-medium">K线走势 · {symbol} · 日线</span>
            <div className="flex items-center gap-2 text-[10px]">
              <span className="text-slate-600">{klineProvider === "binance" ? "Binance" : klineProvider === "stooq" ? "Stooq" : "模拟"}</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-green-500" /> 阳线</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-red-500" /> 阴线</span>
            </div>
          </div>
          <MiniKlineChart data={klineData} />
        </div>

        {/* Technical Indicators Library */}
        <div className="mb-5 p-4 sm:p-5 rounded-2xl bg-black/25 border border-white/[0.05]">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-4">
            <div>
              <div className="text-[13px] font-bold text-slate-200 flex items-center gap-2">
                <Library className="w-4 h-4 text-indigo-400" />
                全量技术指标库
              </div>
              <div className="text-[11px] text-slate-500 mt-1">搜索并组合全球市场通用的技术指标</div>
            </div>
            <div className="relative w-full md:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
              <input
                value={indicatorSearch}
                onChange={(e) => setIndicatorSearch(e.target.value)}
                placeholder="搜索指标（如 RSI, MACD...）"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.05] text-[12px] text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all"
              />
            </div>
          </div>

          {customCombo.length > 0 && (
            <div className="mb-4 p-3 rounded-xl bg-indigo-500/5 border border-indigo-500/10">
              <div className="text-[10px] text-indigo-400 font-bold mb-2 uppercase tracking-wider">自定义指标组合</div>
              <div className="flex flex-wrap gap-2">
                {customCombo.map(n => (
                  <span key={n} className="px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-200 border border-indigo-500/20 text-[11px] font-bold flex items-center gap-1.5 animate-fade-in">
                    {n}
                    <X className="w-3 h-3 cursor-pointer hover:text-white" onClick={() => removeFromCombo(n)} />
                  </span>
                ))}
                <button className="px-2.5 py-1 rounded-lg bg-green-500/20 text-green-300 border border-green-500/30 text-[11px] font-extrabold hover:bg-green-500/30 transition-all">
                  执行组合测试
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 max-h-[200px] overflow-y-auto scrollbar-hide pr-1">
            {indicatorLibrary.map(i => (
              <button
                key={i.name}
                onClick={() => addToCombo(i.name)}
                className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.05] hover:border-white/[0.08] transition-all text-left group"
              >
                <div className="text-[11px] font-bold text-slate-300 group-hover:text-indigo-300 transition-colors truncate">{i.name}</div>
                <div className="text-[9px] text-slate-600 mt-1 line-clamp-1">{i.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Indicator Category Filter */}
        <div className="flex gap-1.5 mb-4 overflow-x-auto scrollbar-hide">
          {indicatorCategories.map((cat) => (
            <button key={cat.value} onClick={() => setFilterCat(cat.value)} className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${filterCat === cat.value ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.05]"}`}>
              {cat.label} {cat.value !== "all" ? `(${indicators.filter((i) => i.category === cat.value).length})` : `(${indicators.length})`}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((ind) => {
            const isBuy = ind.signal === "买入" || ind.signal === "偏多"
            const isSell = ind.signal === "卖出" || ind.signal === "偏空"
            const signalCls = isBuy ? "bg-green-500/8 text-green-400" : isSell ? "bg-red-500/8 text-red-400" : "bg-indigo-500/8 text-indigo-400"
            const barColor = isBuy ? "bg-green-500" : isSell ? "bg-red-500" : "bg-indigo-500"
            const borderColor = isBuy ? "bg-green-500" : isSell ? "bg-red-500" : "bg-indigo-500"
            const guide = indicatorGuides[ind.name]
            return (
              <div key={ind.name} className="relative p-4 rounded-xl bg-[rgba(8,14,30,0.7)] border border-white/[0.03] hover:bg-[rgba(18,28,55,0.7)] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(0,0,0,0.2)] transition-all overflow-hidden">
                <div className={`absolute left-0 top-0 bottom-0 w-[3px] ${borderColor}`} />
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[13px] font-bold">{ind.name}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-md font-bold tracking-wide ${signalCls}`}>{ind.signal}</span>
                </div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-500">{indicatorCategories.find((c) => c.value === ind.category)?.label.replace(/[^\u4e00-\u9fa5]/g, "") || ind.category}</span>
                  <span className="text-[9px] text-slate-600">{ind.timeframe}</span>
                </div>
                <div className="w-full h-[4px] bg-white/[0.03] rounded-full mb-2 overflow-hidden">
                  <div className={`h-full rounded-full ${barColor} transition-all duration-1000 relative`} style={{ width: `${ind.value}%` }}>
                    <div className={`absolute right-0 -top-[1px] w-[6px] h-[6px] rounded-full ${barColor} shadow-[0_0_8px_currentColor]`} />
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 mb-1">{ind.desc}</div>
                {guide && (
                  <div className="mt-2 pt-2 border-t border-white/[0.03] space-y-1.5">
                    <div className="text-[11px] text-slate-400 leading-6">
                      <span className="text-slate-600 font-semibold">代表：</span>{guide.meaning}
                    </div>
                    <div className="text-[11px] text-slate-400 leading-6">
                      <span className="text-slate-600 font-semibold">用法：</span>{guide.usage}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {guide.keySignals.slice(0, 4).map((k) => (
                        <span key={k} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/[0.02] text-slate-500 border border-white/[0.04]">
                          {k}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {showCorrelation && (
                  <div className="flex items-center gap-2 mt-2 pt-2 border-t border-white/[0.03]">
                    <span className="text-[9px] text-slate-600">涨跌相关性</span>
                    <div className="flex-1 h-[3px] bg-white/[0.03] rounded-full overflow-hidden relative">
                      <div className="absolute left-1/2 top-0 w-px h-full bg-slate-600" />
                      <div
                        className={`absolute top-0 h-full rounded-full ${ind.correlation > 0 ? "bg-green-500" : "bg-red-500"}`}
                        style={{
                          left: ind.correlation > 0 ? "50%" : `${50 + ind.correlation * 50}%`,
                          width: `${Math.abs(ind.correlation) * 50}%`,
                        }}
                      />
                    </div>
                    <span className={`text-[10px] font-bold tabular-nums ${ind.correlation > 0 ? "text-green-400" : "text-red-400"}`}>
                      {ind.correlation > 0 ? "+" : ""}{ind.correlation.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <div className="mt-5 p-4 sm:p-5 rounded-2xl bg-black/25 border border-white/[0.05]">
          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div>
              <div className="text-[13px] font-bold text-slate-200">指标组合 & 专有术语（新要素）</div>
              <div className="text-[11px] text-slate-500 mt-1">这些组合会作为“新要素”进入因果推断的全站要素池</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setComboCompact((v) => !v)}
                className="text-[10px] px-2.5 py-1 rounded-lg bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.06] text-slate-300 font-semibold transition-all"
              >
                {comboCompact ? "展开详情" : "收起详情"}
              </button>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/15">NEW</span>
            </div>
          </div>

          {!comboCompact && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-[rgba(8,14,30,0.65)] border border-white/[0.03]">
              <div className="text-[11px] text-slate-500 font-semibold mb-3">经典组合</div>
              <div className="space-y-2">
                {indicatorComboElements.map((c) => (
                  <div key={c.name} className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                    <div className="text-[12px] font-bold text-slate-200">{c.name}</div>
                    <div className="text-[11px] text-slate-500 mt-1 leading-6">{c.description}</div>
                    <div className="text-[11px] text-slate-400 mt-1 leading-6">
                      <span className="text-slate-600 font-semibold">解读：</span>{c.typicalInterpretation}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {c.components.map((x) => (
                        <span key={x} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/8 text-indigo-300 border border-indigo-500/12">
                          {x}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[rgba(8,14,30,0.65)] border border-white/[0.03]">
              <div className="text-[11px] text-slate-500 font-semibold mb-3">常见术语</div>
              <div className="space-y-2">
                {indicatorTerms.map((t) => (
                  <div key={t.term} className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                    <div className="text-[12px] font-bold text-slate-200">{t.term}</div>
                    <div className="text-[11px] text-slate-500 mt-1 leading-6">
                      <span className="text-slate-600 font-semibold">含义：</span>{t.meaning}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 leading-6">
                      <span className="text-slate-600 font-semibold">用法：</span>{t.usage}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {indicatorNewElements.slice(0, 18).map((e) => (
              <span key={e} className="px-3 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.05] text-[11px] text-slate-400 font-semibold">
                {e}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// ==================== Causal Section ====================
function CausalSection({ assets, alerts, selectedAsset }: { assets: MarketAsset[]; alerts: AbnormalAlert[]; selectedAsset: MarketAsset | null }) {
  const { t } = useI18n()
  type CausalFilter = "all" | "default" | "custom"
  type VerifyAggregateRow = { name: string; count: number }
  type VerifyHorizonAggregate = { bars: number; sample: number; hitRate: number | null; avgReturn: number | null }
  type VerifySnapshot = {
    conf: number
    logicScore: number
    historyWin: number
    verdict: string
    updatedAt: number
  }
  type PredictorSnapshot = {
    cause: string
    logic: string
    effect: string
    confidence: number
    source: "已验证链路" | "自动发现" | "本地因果库"
    updatedAt: number
    direction: "买入" | "卖出" | "观察"
    sample: number
    window: string
  }
  type VerifyReportData = {
    summary?: {
      totalAccepted?: number
      backtested?: number
      skipped?: number
      horizons?: number[]
      sources?: string[]
      aggregates?: {
        byProvider?: VerifyAggregateRow[]
        byKind?: VerifyAggregateRow[]
        byIndicator?: VerifyAggregateRow[]
        byStance?: VerifyAggregateRow[]
        horizons?: VerifyHorizonAggregate[]
        skippedCount?: number
        errorCount?: number
      }
    }
    errors?: { provider?: string; symbol?: string; error?: string; explanation?: string }[]
    skipped?: { id?: string; asset?: string; kind?: string; text?: string; explanation?: string }[]
    items?: any[]
  }
  const [causals, setCausals] = useState<CausalItem[]>(() => {
    try {
      const stored = localStorage.getItem("finscope_causals")
      if (stored) return JSON.parse(stored)
    } catch { /* ignore */ }
    return [...defaultCausals]
  })
  const [cause, setCause] = useState("")
  const [logic, setLogic] = useState("")
  const [effect, setEffect] = useState("")
  const [searchFactor, setSearchFactor] = useState("")
  const [pickCause, setPickCause] = useState("")
  const [pickEffect, setPickEffect] = useState("")
  const [graphNode, setGraphNode] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const [verifyOpen, setVerifyOpen] = useState(false)
  const [verifyPayload, setVerifyPayload] = useState<{ item: CausalItem; conf: number; logicScore: number; historyWin: number; verdict: string; evidenceUsed?: string[]; explanation?: string[] } | null>(null)
  const [backendElements, setBackendElements] = useState<string[]>([])
  const [backendGraph, setBackendGraph] = useState<{ incoming: { from: string; logic: string }[]; outgoing: { to: string; logic: string }[] } | null>(null)
  const [evidenceItems, setEvidenceItems] = useState<{ id: string; type: string; title?: string; url?: string; mime?: string; size_bytes?: number; created_at?: number }[]>([])
  const [evidenceSelected, setEvidenceSelected] = useState<string[]>([])
  const [evUrl, setEvUrl] = useState("")
  const [evText, setEvText] = useState("")
  const [evBusy, setEvBusy] = useState(false)
  const [evError, setEvError] = useState<string | null>(null)
  const [verifyBusy, setVerifyBusy] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const [verifyRunId, setVerifyRunId] = useState<string | null>(null)
  const [verifyAccepted, setVerifyAccepted] = useState<any[]>([])
  const [verifyRejected, setVerifyRejected] = useState<any[]>([])
  const [verifyReport, setVerifyReport] = useState<VerifyReportData | null>(null)
  const [verifySnapshots, setVerifySnapshots] = useState<Record<string, VerifySnapshot>>({})
  const [persona, setPersona] = useState("default")
  const [personaPersonality, setPersonaPersonality] = useState("理性")
  const [personaOccupation, setPersonaOccupation] = useState("交易员")
  const [personaSocialRole, setPersonaSocialRole] = useState("散户")

  const [discoveryResults, setDiscoveryResults] = useState<any[]>([])
  const [isDiscovering, setIsDiscovering] = useState(false)

  const buildCausalKey = (item: Pick<CausalItem, "cause" | "logic" | "effect">) => {
    return `${String(item.cause || "").trim()}|||${String(item.logic || "").trim()}|||${String(item.effect || "").trim()}`
  }

  const normalizeCausalList = (list: CausalItem[]) => {
    const uniq = new Map<string, CausalItem>()
    for (const raw of list) {
      if (!raw || typeof raw !== "object") continue
      const next: CausalItem = {
        ...raw,
        cause: String(raw.cause || "").trim(),
        logic: String(raw.logic || "").trim(),
        effect: String(raw.effect || "").trim(),
      }
      const key = buildCausalKey(next)
      if (!next.cause || !next.logic || !next.effect || !key) continue
      if (!uniq.has(key)) uniq.set(key, next)
    }
    return Array.from(uniq.values())
  }
  const [activeCausalFilter, setActiveCausalFilter] = useState<CausalFilter>("all")
  const [causalSort, setCausalSort] = useState<"latest" | "alphabetical">("latest")
  const [verifyingIndex, setVerifyingIndex] = useState<number | null>(null)
  const [copySuccess, setCopySuccess] = useState(false)
  const [graphBusy, setGraphBusy] = useState(false)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const normalizeText = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase()
  const causalKey = (item: Pick<CausalItem, "cause" | "logic" | "effect">) => (
    `${normalizeText(item.cause)}|||${normalizeText(item.logic)}|||${normalizeText(item.effect)}`
  )
  const toPercent = (value: unknown, fallback: number) => {
    const n = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(n)) return fallback
    return Math.max(0, Math.min(100, Math.round(n)))
  }

  const discoverCausal = async (asset: string) => {
    setIsDiscovering(true)
    try {
      const r = await fetch("/api/causal/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asset, persona, personaProfile: { view: persona, personality: personaPersonality, occupation: personaOccupation, socialRole: personaSocialRole } }),
      })
      if (!r.ok) throw new Error("http")
      const data = await r.json()
      setDiscoveryResults(data.discovery || [])
    } catch {
      setEvError("无法获取自动发现结果")
    } finally {
      setIsDiscovering(false)
    }
  }

  const saveCausals = (list: CausalItem[]) => {
    const normalized = normalizeCausalList(list)
    setCausals(normalized)
    localStorage.setItem("finscope_causals", JSON.stringify(normalized))
  }

  const upsertCausal = (item: Pick<CausalItem, "cause" | "logic" | "effect">, prepend = false) => {
    const nextItem = {
      cause: item.cause.trim(),
      logic: item.logic.trim(),
      effect: item.effect.trim(),
      verified: false,
    }
    const nextKey = causalKey(nextItem)
    const exists = causals.some((x) => causalKey(x) === nextKey)
    if (exists) {
      setFormError("该因果链已存在，无需重复添加")
      return false
    }
    const next = prepend ? [nextItem, ...causals] : [...causals, nextItem]
    saveCausals(next)
    setFormError(null)
    return true
  }

  const addCausal = () => {
    if (!cause.trim() || !logic.trim() || !effect.trim()) {
      setFormError("请先补全：因 / 逻辑 / 果")
      return
    }
    const added = upsertCausal({ cause, logic, effect })
    if (!added) return
    setCause("")
    setLogic("")
    setEffect("")
  }

  const delCausal = (idx: number) => {
    const arr = [...causals]; arr.splice(idx, 1); saveCausals(arr)
  }

  const loadEvidence = useCallback(async () => {
    try {
      const u = new URL("/api/library/evidence", window.location.origin)
      u.searchParams.set("limit", "80")
      const r = await fetch(u)
      if (!r.ok) return
      const data = await r.json()
      const items = Array.isArray(data?.items) ? data.items : []
      setEvidenceItems(items)
    } catch {}
  }, [])

  useEffect(() => {
    loadEvidence()
  }, [loadEvidence])

  const addEvidenceLink = async () => {
    const url = evUrl.trim()
    if (!url) return
    setEvBusy(true)
    setEvError(null)
    try {
      const r = await fetch("/api/library/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "link", url }),
      })
      if (!r.ok) throw new Error("http")
      setEvUrl("")
      await loadEvidence()
    } catch {
      setEvError("证据链接保存失败（检查后端是否启动）")
    } finally {
      setEvBusy(false)
    }
  }

  const addEvidenceText = async () => {
    const text = evText.trim()
    if (!text) return
    setEvBusy(true)
    setEvError(null)
    try {
      const r = await fetch("/api/library/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "text", text }),
      })
      if (!r.ok) throw new Error("http")
      setEvText("")
      await loadEvidence()
    } catch {
      setEvError("证据文本保存失败（检查后端是否启动）")
    } finally {
      setEvBusy(false)
    }
  }

  const addEvidenceFile = async (file: File | null) => {
    if (!file) return
    if (file.size > 25 * 1024 * 1024) {
      setEvError("文件过大（最大 25MB）")
      return
    }
    setEvBusy(true)
    setEvError(null)
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error("read"))
        reader.onload = () => {
          const raw = String(reader.result || "")
          const parts = raw.split(",")
          resolve(parts[1] ? String(parts[1]) : "")
        }
        reader.readAsDataURL(file)
      })
      const r = await fetch("/api/library/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: file.type.startsWith("image/") ? "image" : file.type.startsWith("audio/") ? "audio" : file.type.startsWith("video/") ? "video" : "file",
          fileName: file.name,
          mime: file.type,
          dataBase64: base64,
        }),
      })
      if (!r.ok) throw new Error("http")
      await loadEvidence()
    } catch {
      setEvError("证据文件上传失败（检查后端是否启动）")
    } finally {
      setEvBusy(false)
    }
  }

  const parseVerifyFile = async (file: File) => {
    const name = (file.name || "").toLowerCase()
    const text = await file.text()
    if (name.endsWith(".json") || file.type.includes("json")) {
      const parsed = JSON.parse(text)
      if (Array.isArray(parsed)) return parsed
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).items)) return (parsed as any).items
      return []
    }
    const lines = text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 400)
    if (name.endsWith(".csv") || file.type.includes("csv")) {
      const items: any[] = []
      for (const ln of lines) {
        const parts = ln.split(",").map((x) => x.trim())
        if (parts.length >= 4) {
          const [timestamp, asset, kind, ...rest] = parts
          const textPart = rest.join(",").trim()
          items.push({ timestamp, asset, kind, text: textPart })
        } else items.push({ text: ln })
      }
      return items
    }
    return lines.map((x) => ({ text: x }))
  }

  const runVerify = async (items: any[]) => {
    setVerifyBusy(true)
    setVerifyError(null)
    setVerifyRunId(null)
    setVerifyAccepted([])
    setVerifyRejected([])
    setVerifyReport(null)
    try {
      const r = await fetch("/api/verify/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      })
      if (!r.ok) throw new Error("http")
      const data = await r.json()
      setVerifyRunId(String(data?.runId || ""))
      setVerifyAccepted(Array.isArray(data?.accepted) ? data.accepted : [])
      setVerifyRejected(Array.isArray(data?.rejected) ? data.rejected : [])
    } catch {
      setVerifyError("验证失败（检查后端是否启动）")
    } finally {
      setVerifyBusy(false)
    }
  }

  const runVerifyReport = async () => {
    if (!verifyRunId) return
    setVerifyBusy(true)
    setVerifyError(null)
    setVerifyReport(null)
    try {
      const r = await fetch("/api/verify/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: verifyRunId }),
      })
      if (!r.ok) throw new Error("http")
      const data = await r.json()
      setVerifyReport(data)
    } catch {
      setVerifyError("生成回测报告失败（检查历史K线是否可获取）")
    } finally {
      setVerifyBusy(false)
    }
  }

  const addVerifyFile = async (file: File | null) => {
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      setVerifyError("文件过大（最大 10MB）")
      return
    }
    try {
      const items = await parseVerifyFile(file)
      await runVerify(items)
    } catch {
      setVerifyError("文件解析失败（请上传 JSON/TXT/CSV）")
    }
  }

  const testCausal = (idx: number) => {
    const item = causals[idx]
    if (!item) return
    const run = async () => {
      setVerifyingIndex(idx)
      setCopySuccess(false)
      try {
        const r = await fetch("/api/causal/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cause: item.cause, logic: item.logic, effect: item.effect, persona, personaProfile: { view: persona, personality: personaPersonality, occupation: personaOccupation, socialRole: personaSocialRole }, evidenceIds: evidenceSelected }),
        })
        if (!r.ok) throw new Error("http")
        const data = await r.json()
        const conf = toPercent(data?.conf, 75)
        const logicScore = toPercent(data?.logicScore, 80)
        const historyWin = toPercent(data?.historyWin, 75)
        const verdict = typeof data?.verdict === "string" && data.verdict.trim()
          ? data.verdict
          : (conf >= 75 ? "成立" : "需观察")
        const evidenceUsed = Array.isArray(data?.evidenceUsed) ? data.evidenceUsed.map((x: any) => String(x)).filter(Boolean) : undefined
        const explanation = Array.isArray(data?.explanation) ? data.explanation.map((x: any) => String(x)).filter(Boolean) : undefined
        setVerifySnapshots((prev) => ({
          ...prev,
          [causalKey(item)]: { conf, logicScore, historyWin, verdict, updatedAt: Date.now() },
        }))
        setVerifyPayload({ item, conf, logicScore, historyWin, verdict, evidenceUsed, explanation })
        setVerifyOpen(true)
      } catch {
        const conf = 75
        const logicScore = 80
        const historyWin = 75
        const verdict = "需观察"
        setVerifySnapshots((prev) => ({
          ...prev,
          [causalKey(item)]: { conf, logicScore, historyWin, verdict, updatedAt: Date.now() },
        }))
        setVerifyPayload({ item, conf, logicScore, historyWin, verdict, explanation: ["后端验证服务暂不可用，当前结果为本地兜底分数。"] })
        setVerifyOpen(true)
      } finally {
        setVerifyingIndex(null)
      }
    }
    run()
  }

  const searchResults = useMemo(() => {
    const q = searchFactor.trim().toLowerCase()
    if (!q) return []
    return causals.filter((i) => (
      i.cause.toLowerCase().includes(q) ||
      i.logic.toLowerCase().includes(q) ||
      i.effect.toLowerCase().includes(q)
    ))
  }, [searchFactor, causals])

  const defaultKeySet = useMemo(() => {
    const s = new Set<string>()
    defaultCausals.forEach((x) => s.add(causalKey(x)))
    return s
  }, [])

  const visibleCausals = useMemo(() => {
    let items = causals.map((item, idx) => ({ item, idx, key: causalKey(item) }))
    if (activeCausalFilter !== "all") {
      const wantDefault = activeCausalFilter === "default"
      items = items.filter((row) => defaultKeySet.has(row.key) === wantDefault)
    }
    if (causalSort === "alphabetical") {
      items = [...items].sort((a, b) => {
        const left = `${a.item.cause} ${a.item.logic} ${a.item.effect}`
        const right = `${b.item.cause} ${b.item.logic} ${b.item.effect}`
        return left.localeCompare(right, "zh-CN")
      })
    }
    return items
  }, [causals, activeCausalFilter, causalSort, defaultKeySet])

  const renderHighlight = (text: string, q: string) => {
    const query = q.trim()
    if (!query) return text
    const idx = text.toLowerCase().indexOf(query.toLowerCase())
    if (idx < 0) return text
    const a = text.slice(0, idx)
    const b = text.slice(idx, idx + query.length)
    const c = text.slice(idx + query.length)
    return (
      <span className="break-words">
        {a}
        <span className="px-1 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/20">{b}</span>
        {c}
      </span>
    )
  }

  useEffect(() => {
    let mounted = true
    const load = async () => {
      try {
        const url = new URL("/api/causal/elements", window.location.origin)
        url.searchParams.set("limit", "500")
        const r = await fetch(url)
        if (!r.ok) return
        const data = await r.json()
        const items = Array.isArray(data?.items) ? data.items.map((x: any) => String(x)).filter(Boolean) : []
        if (mounted && items.length) setBackendElements(items)
      } catch {}
    }
    load()
    return () => { mounted = false }
  }, [])

  const elementPool = useMemo(() => {
    if (backendElements.length) return backendElements
    const fromAssets = assets.map((a) => a.name)
    const fromIndicators = getIndicators("BTC").slice(0, 10).map((i) => `指标：${i.name}`)
    const fromAlerts = alerts.slice(0, 20).map((a) => `异动：${a.type} · ${a.name} · ${a.change}`)
    return Array.from(new Set([...fromAssets, ...fromIndicators, ...fromAlerts]))
  }, [assets, alerts, backendElements])

  useEffect(() => {
    if (pickCause) setCause(pickCause)
  }, [pickCause])

  useEffect(() => {
    if (pickEffect) setEffect(pickEffect)
  }, [pickEffect])

  const nodes = useMemo(() => {
    const set = new Set<string>()
    causals.forEach((c) => { set.add(c.cause); set.add(c.effect) })
    return Array.from(set)
  }, [causals])

  const graphOptions = useMemo(() => {
    return backendElements.length ? backendElements : nodes
  }, [backendElements, nodes])

  useEffect(() => {
    if (!graphNode && graphOptions.length > 0) setGraphNode(graphOptions[0])
  }, [graphNode, graphOptions])

  const graph = useMemo(() => {
    const outgoing = causals.filter((c) => c.cause === graphNode)
    const incoming = causals.filter((c) => c.effect === graphNode)
    return { outgoing, incoming }
  }, [causals, graphNode])

  const relatedGraph = useMemo(() => {
    const outgoing = backendGraph?.outgoing && backendGraph.outgoing.length
      ? backendGraph.outgoing.map((x) => ({ cause: graphNode, logic: x.logic, effect: x.to }))
      : graph.outgoing
    const incoming = backendGraph?.incoming && backendGraph.incoming.length
      ? backendGraph.incoming.map((x) => ({ cause: x.from, logic: x.logic, effect: graphNode }))
      : graph.incoming
    return { outgoing, incoming }
  }, [backendGraph, graphNode, graph.incoming, graph.outgoing])

  const cosmic = useMemo(() => {
    const uniq = (arr: string[]) => Array.from(new Set(arr.filter(Boolean)))
    const incomingNodes = uniq(relatedGraph.incoming.map((x) => x.cause)).slice(0, 12)
    const outgoingNodes = uniq(relatedGraph.outgoing.map((x) => x.effect)).slice(0, 12)
    return { incomingNodes, outgoingNodes }
  }, [relatedGraph.incoming, relatedGraph.outgoing])

  const cosmicStars = useMemo(() => {
    const seedFrom = (s: string) => {
      let h = 2166136261
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
      return h >>> 0
    }
    let seed = seedFrom(graphNode || "FinStar")
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    const stars = [] as { x: number; y: number; r: number; o: number; c: string }[]
    const colors = ["#00A6FF", "#A78BFA", "#FFD36A", "#ffffff"]
    for (let i = 0; i < 44; i++) {
      const c = colors[Math.floor(rnd() * colors.length)] || "#00A6FF"
      stars.push({ x: rnd() * 900, y: rnd() * 360, r: 0.7 + rnd() * 1.4, o: 0.10 + rnd() * 0.26, c })
    }
    return stars
  }, [graphNode])

  const CosmicGraph = () => {
    const width = 900
    const height = 360
    const cx = width / 2
    const cy = height / 2
    const r = 140

    const placeArc = (count: number, startDeg: number, endDeg: number) => {
      if (count <= 1) return [((startDeg + endDeg) / 2) * (Math.PI / 180)]
      const a0 = startDeg * (Math.PI / 180)
      const a1 = endDeg * (Math.PI / 180)
      const step = (a1 - a0) / (count - 1)
      return Array.from({ length: count }, (_, i) => a0 + step * i)
    }

    const inAngles = placeArc(cosmic.incomingNodes.length, 115, 245)
    const outAngles = placeArc(cosmic.outgoingNodes.length, -65, 65)
    const inPos = cosmic.incomingNodes.map((name, i) => ({ name, x: cx + r * Math.cos(inAngles[i] || 0), y: cy + r * Math.sin(inAngles[i] || 0) }))
    const outPos = cosmic.outgoingNodes.map((name, i) => ({ name, x: cx + r * Math.cos(outAngles[i] || 0), y: cy + r * Math.sin(outAngles[i] || 0) }))

    const short = (s: string) => (s.length > 10 ? `${s.slice(0, 10)}…` : s)

    return (
      <svg width="100%" height="360" viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <radialGradient id="planet" cx="35%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="45%" stopColor="#00A6FF" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.75" />
          </radialGradient>
          <radialGradient id="planetWarm" cx="35%" cy="35%" r="75%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.75" />
            <stop offset="40%" stopColor="#FFD36A" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.78" />
          </radialGradient>
          <filter id="glowBlue" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.9 0" result="c" />
            <feMerge>
              <feMergeNode in="c" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="link" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0E2A66" stopOpacity="0.35" />
            <stop offset="45%" stopColor="#00A6FF" stopOpacity="0.40" />
            <stop offset="100%" stopColor="#FFD36A" stopOpacity="0.30" />
          </linearGradient>
        </defs>

        {cosmicStars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.c} opacity={s.o} className="cosmic-twinkle" />
        ))}

        <g className="cosmic-spin-slow">
          <circle cx={cx} cy={cy} r={r + 18} fill="none" stroke="#ffffff" opacity={0.05} strokeDasharray="2 10" />
          <circle cx={cx} cy={cy} r={r - 34} fill="none" stroke="#ffffff" opacity={0.04} strokeDasharray="1 8" />
        </g>

        {inPos.map((n) => (
          <line key={`li_${n.name}`} x1={cx} y1={cy} x2={n.x} y2={n.y} stroke="url(#link)" strokeWidth={1.4} opacity={0.65} />
        ))}
        {outPos.map((n) => (
          <line key={`lo_${n.name}`} x1={cx} y1={cy} x2={n.x} y2={n.y} stroke="url(#link)" strokeWidth={1.4} opacity={0.65} />
        ))}

        <g filter="url(#glowBlue)">
          <circle cx={cx} cy={cy} r={18} fill="url(#planet)" />
          <circle cx={cx} cy={cy} r={6} fill="#ffffff" opacity={0.9} />
        </g>
        <text x={cx} y={cy - 28} textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700">核心要素</text>
        <text x={cx} y={cy + 40} textAnchor="middle" fill="#e2e8f0" fontSize="13" fontWeight="800">{short(graphNode)}</text>

        {inPos.map((n) => (
          <g key={`ni_${n.name}`} filter="url(#glowBlue)">
            <circle cx={n.x} cy={n.y} r={10} fill="url(#planetWarm)" />
            <circle cx={n.x} cy={n.y} r={3.5} fill="#ffffff" opacity={0.85} />
            <text x={n.x - 12} y={n.y - 14} textAnchor="end" fill="#cbd5e1" fontSize="11" fontWeight="700">{short(n.name)}</text>
          </g>
        ))}
        {outPos.map((n) => (
          <g key={`no_${n.name}`} filter="url(#glowBlue)">
            <circle cx={n.x} cy={n.y} r={10} fill="url(#planet)" />
            <circle cx={n.x} cy={n.y} r={3.5} fill="#ffffff" opacity={0.85} />
            <text x={n.x + 12} y={n.y - 14} textAnchor="start" fill="#cbd5e1" fontSize="11" fontWeight="700">{short(n.name)}</text>
          </g>
        ))}
      </svg>
    )
  }

  useEffect(() => {
    if (!graphNode) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setGraphBusy(true)
      try {
        const r = await fetch("/api/causal/graph", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ focus: graphNode, causals }),
        })
        if (!r.ok) return
        const data = await r.json()
        const incoming = Array.isArray(data?.incoming) ? data.incoming : []
        const outgoing = Array.isArray(data?.outgoing) ? data.outgoing : []
        setBackendGraph({
          incoming: incoming.map((x: any) => ({ from: String(x?.from || ""), logic: String(x?.logic || "") })).filter((x: any) => x.from),
          outgoing: outgoing.map((x: any) => ({ to: String(x?.to || ""), logic: String(x?.logic || "") })).filter((x: any) => x.to),
        })
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setBackendGraph(null)
        }
      } finally {
        if (!controller.signal.aborted) setGraphBusy(false)
      }
    }, 220)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [graphNode, causals])

  const closeVerify = () => {
    setVerifyOpen(false)
    setCopySuccess(false)
  }

  useEffect(() => {
    if (!verifyOpen) return
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setVerifyOpen(false)
        setCopySuccess(false)
      }
    }
    window.addEventListener("keydown", onKeydown)
    return () => window.removeEventListener("keydown", onKeydown)
  }, [verifyOpen])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const copyVerify = async () => {
    if (!verifyPayload) return
    const { item, conf, logicScore, historyWin, verdict } = verifyPayload
    const txt = `【AI 因果逻辑验证】\n验证对象：${item.cause} → ${item.logic} → ${item.effect}\n置信度：${conf}%\n逻辑合理性：${logicScore}%\n历史胜率：${historyWin}%\n结论：该因果逻辑${verdict}！`
    try {
      await navigator.clipboard.writeText(txt)
      setCopySuccess(true)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopySuccess(false), 1800)
    } catch {
      setCopySuccess(false)
    }
  }

  const inferDirection = (text: string): PredictorSnapshot["direction"] => {
    const normalized = text.toLowerCase()
    if (/(上涨|反弹|走强|突破|新高|回升|走牛|流入|宽松|降息|buy|bull)/i.test(normalized)) return "买入"
    if (/(下跌|走弱|回落|破位|新低|流出|收紧|加息|sell|bear)/i.test(normalized)) return "卖出"
    return "观察"
  }

  const discoveryTop = useMemo(() => {
    const rows = Array.isArray(discoveryResults) ? discoveryResults : []
    return rows
      .map((row: any) => ({
        cause: String(row?.cause || "").trim(),
        logic: String(row?.logic || "").trim(),
        effect: String(row?.effect || "").trim(),
        confidence: toPercent(row?.confidence, 70),
        source: String(row?.source || "自动发现"),
        sourceCount: Number(row?.sourceCount) || 0,
      }))
      .filter((row: any) => row.cause && row.logic && row.effect)
      .sort((a: any, b: any) => b.confidence - a.confidence)[0] || null
  }, [discoveryResults])

  const verifiedTop = useMemo(() => {
    let best: { item: CausalItem; snapshot: VerifySnapshot } | null = null
    for (const item of causals) {
      const snapshot = verifySnapshots[causalKey(item)]
      if (!snapshot) continue
      if (!best || snapshot.conf > best.snapshot.conf) best = { item, snapshot }
    }
    return best
  }, [causals, verifySnapshots])

  const predictor = useMemo<PredictorSnapshot>(() => {
    const horizonArr = Array.isArray(verifyReport?.summary?.horizons) ? verifyReport?.summary?.horizons : []
    const verifyWindow = horizonArr.length ? `${Math.max(...horizonArr)}D` : "90D"
    if (verifiedTop) {
      return {
        cause: verifiedTop.item.cause,
        logic: verifiedTop.item.logic,
        effect: verifiedTop.item.effect,
        confidence: verifiedTop.snapshot.conf,
        source: "已验证链路",
        updatedAt: verifiedTop.snapshot.updatedAt,
        direction: inferDirection(verifiedTop.item.effect),
        sample: Math.max(verifyReport?.summary?.backtested || 0, evidenceSelected.length, 1),
        window: verifyWindow,
      }
    }
    if (discoveryTop) {
      return {
        cause: discoveryTop.cause,
        logic: discoveryTop.logic,
        effect: discoveryTop.effect,
        confidence: discoveryTop.confidence,
        source: "自动发现",
        updatedAt: Date.now(),
        direction: inferDirection(discoveryTop.effect),
        sample: Math.max(discoveryTop.sourceCount, 1),
        window: "30D",
      }
    }
    const fallback = causals[0]
    return {
      cause: fallback?.cause || "待发现关键因子",
      logic: fallback?.logic || "等待你新增因果链并验证",
      effect: fallback?.effect || "暂无明确方向",
      confidence: 68,
      source: "本地因果库",
      updatedAt: Date.now(),
      direction: inferDirection(fallback?.effect || ""),
      sample: Math.max(causals.length, 1),
      window: "90D",
    }
  }, [causals, discoveryTop, evidenceSelected.length, verifiedTop, verifyReport?.summary?.backtested, verifyReport?.summary?.horizons])

  const directionClass = predictor.direction === "买入"
    ? "text-green-400"
    : predictor.direction === "卖出"
      ? "text-red-400"
      : "text-amber-300"

  const verifiedCount = useMemo(
    () => causals.filter((item) => Boolean(verifySnapshots[causalKey(item)])).length,
    [causals, verifySnapshots]
  )

  return (
    <div className="space-y-5">
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-bold mb-4">因果预测器</h2>
        <div className="grid grid-cols-1 lg:grid-cols-[1fr,240px] gap-3 p-4 bg-gradient-to-r from-indigo-500/[0.06] to-purple-500/[0.04] border border-indigo-500/10 rounded-xl">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-[12px] text-slate-500 font-semibold tracking-wide uppercase">
                AI 信号 · {predictor.source}
              </div>
              <div className="text-[13px] text-slate-300 leading-7 mt-1">
                <span className="text-slate-400">当前最强链路：</span>
                <span className="font-semibold text-indigo-300">{predictor.cause}</span>
                <span className="text-indigo-400 font-bold"> → </span>
                <span className="font-bold text-green-400">{predictor.effect}</span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 line-clamp-2">
                逻辑：{predictor.logic}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                <Clock className="w-3.5 h-3.5" />
                <span>更新时间：{new Date(predictor.updatedAt).toLocaleString()}</span>
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-[rgba(8,14,30,0.35)] border border-white/[0.04] p-3">
            <div className="flex items-center justify-between">
              <div className="text-[11px] text-slate-500 font-semibold">置信度</div>
              <div className="text-[12px] text-indigo-300 font-bold tabular-nums">{predictor.confidence}%</div>
            </div>
            <div className="mt-2 h-2 rounded-full bg-white/[0.04] overflow-hidden">
              <div className="h-full bg-gradient-to-r from-indigo-500 to-purple-500" style={{ width: `${predictor.confidence}%` }} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-white/[0.02] border border-white/[0.03] p-2">
                <div className="text-[10px] text-slate-600">样本</div>
                <div className="text-[12px] text-slate-300 font-semibold tabular-nums mt-0.5">{predictor.sample.toLocaleString()}</div>
              </div>
              <div className="rounded-lg bg-white/[0.02] border border-white/[0.03] p-2">
                <div className="text-[10px] text-slate-600">窗口</div>
                <div className="text-[12px] text-slate-300 font-semibold tabular-nums mt-0.5">{predictor.window}</div>
              </div>
              <div className="rounded-lg bg-white/[0.02] border border-white/[0.03] p-2">
                <div className="text-[10px] text-slate-600">方向</div>
                <div className={`text-[12px] font-bold mt-0.5 ${directionClass}`}>{predictor.direction}</div>
              </div>
            </div>
            <div className="mt-2 text-[10px] text-slate-600">
              已验证链路：<span className="text-slate-300 tabular-nums">{verifiedCount}</span> / {causals.length}
            </div>
          </div>
        </div>
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-base font-bold">自定义因果逻辑编辑器</h2>
            <p className="text-[12px] text-slate-500 mt-1">因（事件/指标）→ 逻辑（导致/推动）→ 果（价格/趋势）</p>
          </div>
          <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/12 uppercase tracking-wider">AI 计算</span>
        </div>

        <div className="bg-[rgba(8,14,30,0.4)] rounded-xl p-4 border border-white/[0.03]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
            <select value={pickCause} onChange={(e) => setPickCause(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-300 outline-none focus:border-indigo-500/50">
              <option value="">从全站要素选择 · 因</option>
              {elementPool.map((x) => <option key={`c_${x}`} value={x}>{x}</option>)}
            </select>
            <select value={pickEffect} onChange={(e) => setPickEffect(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-300 outline-none focus:border-indigo-500/50">
              <option value="">从全站要素选择 · 果</option>
              {elementPool.map((x) => <option key={`e_${x}`} value={x}>{x}</option>)}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 mb-4 items-center">
            <input value={cause} onChange={(e) => { setCause(e.target.value); if (formError) setFormError(null) }} placeholder="因（例：美联储降息）" className={`flex-1 min-w-0 w-full px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border text-sm text-slate-200 placeholder-slate-600 outline-none transition-all ${formError && !cause.trim() ? "border-red-500/40 focus:border-red-500/60" : "border-white/[0.05] focus:border-indigo-500/50"}`} />
            <ArrowRight className="w-4 h-4 text-indigo-400 shrink-0 hidden sm:block" />
            <input value={logic} onChange={(e) => { setLogic(e.target.value); if (formError) setFormError(null) }} placeholder="逻辑（例：导致）" className={`flex-1 min-w-0 w-full px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border text-sm text-slate-200 placeholder-slate-600 outline-none transition-all ${formError && !logic.trim() ? "border-red-500/40 focus:border-red-500/60" : "border-white/[0.05] focus:border-indigo-500/50"}`} />
            <ArrowRight className="w-4 h-4 text-indigo-400 shrink-0 hidden sm:block" />
            <input value={effect} onChange={(e) => { setEffect(e.target.value); if (formError) setFormError(null) }} onKeyDown={(e) => e.key === "Enter" && addCausal()} placeholder="果（例：金价上涨）" className={`flex-1 min-w-0 w-full px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border text-sm text-slate-200 placeholder-slate-600 outline-none transition-all ${formError && !effect.trim() ? "border-red-500/40 focus:border-red-500/60" : "border-white/[0.05] focus:border-indigo-500/50"}`} />
            <button onClick={addCausal} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-500 to-purple-500 text-white text-sm font-semibold shadow-[0_4px_16px_rgba(99,102,241,0.2)] hover:-translate-y-0.5 transition-all whitespace-nowrap">
              <Plus className="w-3.5 h-3.5" /> 添加
            </button>
          </div>
          {formError && (
            <div className="mb-3 flex items-center gap-2 text-[12px] text-red-400">
              <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
              <span>{formError}</span>
            </div>
          )}

          {/* Automatic Causal Discovery */}
          <div className="mb-6 p-4 rounded-2xl bg-indigo-500/[0.03] border border-indigo-500/10">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
              <div>
                <div className="text-[13px] font-bold text-slate-200 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  AI 自动寻找因果关系
                </div>
                <div className="text-[11px] text-slate-500 mt-1">基于当前资产新闻及全球宏观因子，模拟不同价值观进行关联发现</div>
              </div>
              <button 
                onClick={() => discoverCausal(selectedAsset?.symbol || "BTC")}
                disabled={isDiscovering}
                className={`w-full sm:w-auto px-4 py-2 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-2 transition-all ${isDiscovering ? "bg-slate-500/10 text-slate-500 cursor-not-allowed" : "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/30 shadow-[0_0_15px_rgba(99,102,241,0.1)]"}`}
              >
                {isDiscovering ? <Clock className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                {isDiscovering ? "正在挖掘深度关联..." : "立即开始寻找因果"}
              </button>
            </div>

            {discoveryResults.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {discoveryResults.map((d, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-black/40 border border-white/[0.05] hover:border-indigo-500/40 transition-all group relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-16 h-16 bg-indigo-500/5 blur-2xl -mr-8 -mt-8" />
                    <div className="flex items-center justify-between mb-2.5 relative z-10">
                      <div className="text-[11px] font-bold text-slate-300 flex items-center gap-2">
                        <span className="text-amber-400 font-black">{d.cause}</span>
                        <ArrowRight className="w-3 h-3 text-slate-600 group-hover:text-indigo-400 transition-colors" />
                        <span className="text-indigo-400 font-black">{d.effect}</span>
                      </div>
                      <div className="px-1.5 py-0.5 rounded-md bg-white/5 text-[9px] text-slate-500 font-mono border border-white/5">{toPercent(d?.confidence, 70)}%</div>
                    </div>
                    <div className="text-[10px] text-slate-400 mb-3 leading-relaxed italic line-clamp-2">“{d.logic}”</div>
                    <div className="text-[9px] text-slate-600 flex items-center gap-1.5 mb-3">
                      <Newspaper className="w-3 h-3 shrink-0 opacity-50" />
                      <span className="truncate opacity-80">来源：{d.source}</span>
                    </div>
                    <button 
                      onClick={() => {
                        upsertCausal({ cause: String(d.cause || ""), logic: String(d.logic || ""), effect: String(d.effect || "") }, true)
                      }}
                      className="w-full py-2 rounded-lg bg-white/[0.03] border border-white/[0.05] text-[10px] text-slate-400 hover:bg-indigo-500/15 hover:text-indigo-200 hover:border-indigo-500/30 transition-all font-bold flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3 h-3" /> 导入编辑器
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 border border-dashed border-white/[0.05] rounded-xl bg-white/[0.01]">
                <Brain className="w-8 h-8 text-slate-800 mx-auto mb-3 opacity-50" />
                <div className="text-[12px] text-slate-600 font-medium">点击上方按钮，让 AI 深入分析当前市场的潜在因果关系</div>
                <div className="text-[10px] text-slate-700 mt-1">我们将分析最新新闻、技术指标与宏观环境的共振点</div>
              </div>
            )}
          </div>

          <div className="mb-4 rounded-xl bg-white/[0.02] border border-white/[0.05] p-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
              <div>
                <div className="text-[12px] font-bold text-slate-200 flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-indigo-400" />
                  模拟不同价值观视角 (Personas)
                </div>
                <div className="text-[10px] text-slate-600 mt-1">选择分析立场，AI 将根据选定价值观调整因果置信度</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "default", label: "标准客观", icon: "⚖️" },
                  { id: "conservative", label: "保守稳健", icon: "🛡️" },
                  { id: "aggressive", label: "激进投机", icon: "🔥" },
                  { id: "macro", label: "宏观主义", icon: "🌍" },
                  { id: "technical", label: "技术至上", icon: "📉" },
                ].map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setPersona(p.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1.5 transition-all ${persona === p.id ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shadow-[0_0_12px_rgba(99,102,241,0.15)]" : "bg-white/[0.02] text-slate-500 border border-white/[0.05] hover:bg-white/[0.04]"}`}
                  >
                    <span>{p.icon}</span>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-600 font-semibold w-12 shrink-0">{t("causal.persona.personality")}</span>
                <select value={personaPersonality} onChange={(e) => setPersonaPersonality(e.target.value)} className="flex-1 px-3 py-2 rounded-xl bg-white/[0.02] border border-white/[0.05] text-[11px] text-slate-300 outline-none appearance-none cursor-pointer">
                  {["理性", "谨慎", "冲动", "乐观", "悲观", "逆向", "从众"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-600 font-semibold w-12 shrink-0">{t("causal.persona.occupation")}</span>
                <select value={personaOccupation} onChange={(e) => setPersonaOccupation(e.target.value)} className="flex-1 px-3 py-2 rounded-xl bg-white/[0.02] border border-white/[0.05] text-[11px] text-slate-300 outline-none appearance-none cursor-pointer">
                  {["交易员", "量化研究员", "宏观研究员", "基金经理", "分析师", "记者", "监管者"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-600 font-semibold w-12 shrink-0">{t("causal.persona.role")}</span>
                <select value={personaSocialRole} onChange={(e) => setPersonaSocialRole(e.target.value)} className="flex-1 px-3 py-2 rounded-xl bg-white/[0.02] border border-white/[0.05] text-[11px] text-slate-300 outline-none appearance-none cursor-pointer">
                  {["散户", "机构", "做市商", "媒体", "政府", "企业", "矿工"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </div>
            </div>

            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <div className="text-[12px] font-bold text-slate-200 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  证据输入与真实性核验
                </div>
                <div className="text-[10px] text-slate-600 mt-1">支持：链接 / 文章文本 / 图片 / 音频 / 视频 / PDF</div>
              </div>
              <div className="text-[10px] text-slate-600 tabular-nums">{evidenceSelected.length} 已选择</div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    value={evUrl}
                    onChange={(e) => setEvUrl(e.target.value)}
                    placeholder="粘贴视频/文章链接（YouTube、B站、新闻链接等）"
                    className="flex-1 px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-[12px] text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all"
                  />
                  <button
                    onClick={addEvidenceLink}
                    disabled={evBusy}
                    className="px-3.5 py-2 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-[12px] text-indigo-200 font-semibold transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    添加
                  </button>
                </div>

                <textarea
                  value={evText}
                  onChange={(e) => setEvText(e.target.value)}
                  placeholder="粘贴文章正文/摘要/你的推理过程（可多段）"
                  className="w-full h-24 px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-[12px] text-slate-200 placeholder-slate-600 focus:border-indigo-500/50 outline-none transition-all resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="px-3.5 py-2 rounded-lg bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.06] text-[12px] text-slate-300 font-semibold transition-all cursor-pointer">
                    上传文件
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*,audio/*,video/*,application/pdf"
                      onChange={(e) => addEvidenceFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)}
                    />
                  </label>
                  <label className="px-3.5 py-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/20 text-[12px] text-emerald-200 font-semibold transition-all cursor-pointer">
                    验证文件
                    <input
                      type="file"
                      className="hidden"
                      accept=".json,.txt,.csv,application/json,text/plain,text/csv"
                      onChange={(e) => addVerifyFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)}
                    />
                  </label>
                  <button
                    onClick={addEvidenceText}
                    disabled={evBusy}
                    className="px-3.5 py-2 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-[12px] text-indigo-200 font-semibold transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    保存文本
                  </button>
                </div>
                {evError && <div className="text-[11px] text-red-400 font-semibold">{evError}</div>}
                {(verifyRunId || verifyAccepted.length || verifyRejected.length || verifyError) && (
                  <div className="mt-3 rounded-xl finstar-soft-panel p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="text-[11px] text-foreground font-bold">观点/新闻/指标 验证</div>
                      <button
                        onClick={runVerifyReport}
                        disabled={verifyBusy || !verifyRunId || verifyAccepted.length === 0}
                        className="text-[11px] px-3 py-1.5 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-indigo-200 font-semibold transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        生成回测报告
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[10px] text-muted-foreground font-semibold">
                      <span className="px-2 py-1 rounded-lg finstar-soft-block">通过：{verifyAccepted.length}</span>
                      <span className="px-2 py-1 rounded-lg finstar-soft-block">剔除：{verifyRejected.length}</span>
                      {verifyRunId && <span className="px-2 py-1 rounded-lg finstar-soft-block">Run：{verifyRunId.slice(0, 14)}</span>}
                    </div>
                    {verifyError && <div className="mt-2 text-[11px] text-red-400 font-semibold">{verifyError}</div>}
                    {verifyRejected.length > 0 && (
                      <div className="mt-3">
                        <div className="text-[10px] text-muted-foreground font-bold mb-1">被剔除项（节省算力）</div>
                        <div className="space-y-1 max-h-[120px] overflow-auto pr-1">
                          {verifyRejected.slice(0, 12).map((x: any) => (
                            <div key={String(x.id)} className="text-[11px] text-muted-foreground finstar-soft-block rounded-lg px-2 py-1">
                              <span className="text-foreground">{String(x.reason || "rejected")}</span> · {String(x.text || "").slice(0, 80)}
                              {x.explanation && (
                                <div className="mt-1 text-[10px] text-muted-foreground">{String(x.explanation)}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {verifyReport && Array.isArray(verifyReport?.items) && (
                      <div className="mt-3">
                        <div className="text-[10px] text-muted-foreground font-bold mb-1">历史验证报告</div>
                        {verifyReport.summary?.aggregates && (
                          <div className="mb-3 grid grid-cols-2 lg:grid-cols-4 gap-2">
                            <div className="rounded-lg finstar-soft-block p-2.5">
                              <div className="text-[10px] text-muted-foreground font-semibold">已回测</div>
                              <div className="mt-1 text-[14px] text-foreground font-bold tabular-nums">{verifyReport.summary?.backtested ?? 0}</div>
                            </div>
                            <div className="rounded-lg finstar-soft-block p-2.5">
                              <div className="text-[10px] text-muted-foreground font-semibold">跳过</div>
                              <div className="mt-1 text-[14px] text-amber-300 font-bold tabular-nums">{verifyReport.summary?.aggregates?.skippedCount ?? verifyReport.summary?.skipped ?? 0}</div>
                            </div>
                            <div className="rounded-lg finstar-soft-block p-2.5">
                              <div className="text-[10px] text-muted-foreground font-semibold">错误</div>
                              <div className="mt-1 text-[14px] text-rose-300 font-bold tabular-nums">{verifyReport.summary?.aggregates?.errorCount ?? verifyReport.errors?.length ?? 0}</div>
                            </div>
                            <div className="rounded-lg finstar-soft-block p-2.5">
                              <div className="text-[10px] text-muted-foreground font-semibold">来源数</div>
                              <div className="mt-1 text-[14px] text-indigo-200 font-bold tabular-nums">{verifyReport.summary?.sources?.length ?? verifyReport.summary?.aggregates?.byProvider?.length ?? 0}</div>
                            </div>
                          </div>
                        )}
                        {verifyReport.summary?.aggregates && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 mb-3">
                            <div className="rounded-lg finstar-soft-block p-2.5">
                              <div className="text-[10px] text-muted-foreground font-bold mb-2">来源分布</div>
                              <div className="flex flex-wrap gap-1.5">
                                {(verifyReport.summary.aggregates.byProvider || []).slice(0, 8).map((row) => (
                                  <span key={row.name} className="text-[10px] px-2 py-1 rounded-lg finstar-soft-block text-foreground font-semibold">
                                    {row.name} · {row.count}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <div className="rounded-lg finstar-soft-block p-2.5">
                              <div className="text-[10px] text-muted-foreground font-bold mb-2">方向/类型分布</div>
                              <div className="flex flex-wrap gap-1.5">
                                {(verifyReport.summary.aggregates.byStance || verifyReport.summary.aggregates.byKind || []).slice(0, 8).map((row) => (
                                  <span key={row.name} className="text-[10px] px-2 py-1 rounded-lg finstar-soft-block text-foreground font-semibold">
                                    {row.name} · {row.count}
                                  </span>
                                ))}
                              </div>
                            </div>
                            {Array.isArray(verifyReport.summary.aggregates.byIndicator) && verifyReport.summary.aggregates.byIndicator.length > 0 && (
                              <div className="rounded-lg finstar-soft-block p-2.5 lg:col-span-2">
                                <div className="text-[10px] text-muted-foreground font-bold mb-2">高频指标</div>
                                <div className="flex flex-wrap gap-1.5">
                                  {verifyReport.summary.aggregates.byIndicator.slice(0, 10).map((row) => (
                                    <span key={row.name} className="text-[10px] px-2 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/15 text-indigo-200 font-semibold">
                                      {row.name} · {row.count}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                            {Array.isArray(verifyReport.summary.aggregates.horizons) && verifyReport.summary.aggregates.horizons.length > 0 && (
                              <div className="rounded-lg finstar-soft-block p-2.5 lg:col-span-2">
                                <div className="text-[10px] text-muted-foreground font-bold mb-2">观察窗口统计</div>
                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                                  {verifyReport.summary.aggregates.horizons.map((h) => (
                                    <div key={h.bars} className="rounded-lg finstar-soft-block p-2">
                                      <div className="text-[10px] text-muted-foreground font-semibold">{h.bars}D</div>
                                      <div className="mt-1 text-[11px] text-foreground font-bold">样本 {h.sample}</div>
                                      <div className="text-[10px] text-muted-foreground">命中 {h.hitRate ?? "--"}%</div>
                                      <div className="text-[10px] text-muted-foreground">均值 {h.avgReturn ?? "--"}%</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                        {verifyReport.items.length === 0 && (
                          <div className="text-[11px] text-muted-foreground py-4 text-center">
                            暂无可回测结果（需要历史K线缓存或上游可访问）
                          </div>
                        )}
                        {Array.isArray(verifyReport.skipped) && verifyReport.skipped.length > 0 && (
                          <div className="mb-3 rounded-lg finstar-soft-block p-2.5">
                            <div className="text-[10px] text-muted-foreground font-bold mb-2">跳过项</div>
                            <div className="space-y-1 max-h-[120px] overflow-auto pr-1">
                              {verifyReport.skipped.slice(0, 8).map((x: any, idx: number) => (
                                <div key={`${x.id || idx}`} className="text-[11px] text-muted-foreground finstar-soft-block rounded-lg px-2 py-1.5">
                                  <div className="font-semibold text-foreground">{String(x.asset || "")} · {String(x.kind || "")}</div>
                                  <div className="mt-0.5">{String(x.explanation || "未生成回测结果")}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {Array.isArray(verifyReport.errors) && verifyReport.errors.length > 0 && (
                          <div className="mb-3 rounded-lg finstar-soft-block p-2.5">
                            <div className="text-[10px] text-muted-foreground font-bold mb-2">历史数据错误</div>
                            <div className="space-y-1 max-h-[120px] overflow-auto pr-1">
                              {verifyReport.errors.slice(0, 8).map((x: any, idx: number) => (
                                <div key={`${x.provider || "err"}_${x.symbol || idx}`} className="text-[11px] text-muted-foreground finstar-soft-block rounded-lg px-2 py-1.5">
                                  <div className="font-semibold text-foreground">{String(x.provider || "").toUpperCase()} · {String(x.symbol || "")}</div>
                                  <div className="mt-0.5">{String(x.explanation || x.error || "history_failed")}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        <div className="space-y-2 max-h-[200px] overflow-auto pr-1">
                          {verifyReport.items.slice(0, 20).map((x: any) => (
                            <div key={String(x.id)} className="p-2 rounded-lg finstar-soft-block">
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-[11px] text-foreground font-semibold truncate">{String(x.asset || "")} · {String(x.kind || "")}{x.indicator ? ` · ${x.indicator}` : ""}</div>
                                <div className="text-[10px] text-muted-foreground shrink-0">{String(x.provider || "").toUpperCase()}</div>
                              </div>
                              <div className="mt-1 text-[11px] text-muted-foreground">{String(x.text || "").slice(0, 120)}</div>
                              {Array.isArray(x.horizons) && (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {x.horizons.slice(0, 4).map((h: any, idx: number) => (
                                    <span key={idx} className="text-[10px] px-2 py-1 rounded-lg finstar-soft-block text-muted-foreground font-semibold">
                                      {h.bars}D {h.winRate !== null && h.winRate !== undefined ? `胜率${h.winRate}%` : h.avgAbsReturn !== null && h.avgAbsReturn !== undefined ? `波动${h.avgAbsReturn}%` : ""}{h.avgReturn !== null && h.avgReturn !== undefined ? ` / 均值${h.avgReturn}%` : ""}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {typeof x.analysis === "string" && x.analysis.trim() && (
                                <div className="mt-2 text-[11px] text-indigo-200/80">{x.analysis}</div>
                              )}
                              {Array.isArray(x.intakeExplanation) && x.intakeExplanation.length > 0 && (
                                <div className="mt-2 rounded-lg finstar-soft-block p-2">
                                  <div className="text-[10px] text-muted-foreground font-bold mb-1">纳入原因</div>
                                  <div className="space-y-1">
                                    {x.intakeExplanation.slice(0, 3).map((line: string, idx: number) => (
                                      <div key={idx} className="text-[10px] text-muted-foreground">{line}</div>
                                    ))}
                                  </div>
                                </div>
                              )}
                              {Array.isArray(x.explanation) && x.explanation.length > 0 && (
                                <div className="mt-2 rounded-lg finstar-soft-block p-2">
                                  <div className="text-[10px] text-muted-foreground font-bold mb-1">回测解释</div>
                                  <div className="space-y-1">
                                    {x.explanation.slice(0, 4).map((line: string, idx: number) => (
                                      <div key={idx} className="text-[10px] text-muted-foreground">{line}</div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-xl finstar-soft-panel p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[11px] text-foreground font-bold">最近证据（勾选后用于 AI 验证）</div>
                  <button
                    onClick={() => setEvidenceSelected([])}
                    className="text-[10px] px-2 py-1 rounded-lg finstar-soft-block text-muted-foreground font-semibold transition-all"
                  >
                    清空选择
                  </button>
                </div>
                <div className="space-y-2 max-h-[210px] overflow-auto scrollbar-hide pr-1">
                  {evidenceItems.slice(0, 20).map((ev) => {
                    const checked = evidenceSelected.includes(ev.id)
                    const label = ev.title || ev.url || ev.id
                    return (
                      <label key={ev.id} className="flex items-start gap-2 p-2 rounded-lg finstar-soft-block hover:bg-white/[0.04] transition-all cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setEvidenceSelected((prev) => prev.includes(ev.id) ? prev.filter((x) => x !== ev.id) : [...prev, ev.id].slice(0, 20))
                          }}
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/15 font-bold">{ev.type}</span>
                            <span className="text-[10px] text-muted-foreground tabular-nums">{ev.created_at ? new Date(ev.created_at).toLocaleString() : ""}</span>
                          </div>
                          <div className="text-[11px] text-foreground truncate">{label}</div>
                          {ev.type === "image" && (
                            <img src={`/api/library/evidence/${ev.id}/file`} alt={ev.id} className="mt-2 w-full max-h-24 object-cover rounded-lg border border-white/[0.05]" />
                          )}
                          {ev.url && ev.type !== "image" && (
                            <div className="mt-1 text-[10px] text-muted-foreground truncate">{ev.url}</div>
                          )}
                        </div>
                      </label>
                    )
                  })}
                  {evidenceItems.length === 0 && (
                    <div className="text-center py-8 text-[11px] text-muted-foreground">暂无证据</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[12px] text-slate-500">
                当前因果链 <span className="text-slate-200 font-semibold tabular-nums">{visibleCausals.length}</span> / {causals.length}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="inline-flex items-center rounded-lg border border-white/[0.08] p-0.5 bg-black/20">
                  <button
                    onClick={() => setActiveCausalFilter("all")}
                    className={`px-2 py-1 text-[10px] rounded-md transition-all ${activeCausalFilter === "all" ? "bg-indigo-500/20 text-indigo-200" : "text-slate-500 hover:text-slate-300"}`}
                  >
                    全部
                  </button>
                  <button
                    onClick={() => setActiveCausalFilter("default")}
                    className={`px-2 py-1 text-[10px] rounded-md transition-all ${activeCausalFilter === "default" ? "bg-indigo-500/20 text-indigo-200" : "text-slate-500 hover:text-slate-300"}`}
                  >
                    默认
                  </button>
                  <button
                    onClick={() => setActiveCausalFilter("custom")}
                    className={`px-2 py-1 text-[10px] rounded-md transition-all ${activeCausalFilter === "custom" ? "bg-indigo-500/20 text-indigo-200" : "text-slate-500 hover:text-slate-300"}`}
                  >
                    自定义
                  </button>
                </div>
                <select
                  value={causalSort}
                  onChange={(e) => setCausalSort(e.target.value === "alphabetical" ? "alphabetical" : "latest")}
                  className="px-2.5 py-1.5 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.08] text-[10px] text-slate-300 outline-none"
                >
                  <option value="latest">按添加顺序</option>
                  <option value="alphabetical">按名称排序</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
            {visibleCausals.map(({ item, idx, key }, displayIdx) => (
              <div key={`${idx}_${key}`} className="flex items-center justify-between p-3 bg-[rgba(8,14,30,0.7)] rounded-xl hover:bg-[rgba(18,28,55,0.7)] transition-all gap-3 border border-white/[0.03]">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] text-slate-600 font-semibold tabular-nums">#{String(displayIdx + 1).padStart(2, "0")}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${defaultKeySet.has(key) ? "bg-white/[0.02] text-slate-500 border-white/[0.06]" : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"}`}>
                      {defaultKeySet.has(key) ? "默认" : "自定义"}
                    </span>
                  </div>
                  <div className="text-[12px] text-slate-300 min-w-0 break-words">
                    <span className="font-semibold text-indigo-300">{item.cause}</span>
                    <span className="text-indigo-400 font-bold"> → </span>
                    <span className="text-slate-400">{item.logic}</span>
                    <span className="text-indigo-400 font-bold"> → </span>
                    <span className="font-bold text-green-400">{item.effect}</span>
                  </div>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    onClick={() => testCausal(idx)}
                    disabled={verifyingIndex === idx}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-500/[0.06] text-indigo-400 hover:bg-indigo-500/12 transition-all disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-1"
                  >
                    {verifyingIndex === idx ? <Clock className="w-3 h-3 animate-spin" /> : null}
                    {verifyingIndex === idx ? "验证中" : "AI验证"}
                  </button>
                  <button onClick={() => delCausal(idx)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-red-500/8 text-red-400 hover:bg-red-500/12 transition-all">
                    <Trash2 className="w-3.5 h-3.5" />
                    删除
                  </button>
                </div>
              </div>
            ))}
            {visibleCausals.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/[0.08] bg-white/[0.01] py-8 text-center text-[11px] text-slate-500">
                当前筛选条件下暂无因果链
              </div>
            )}
            </div>
          </div>
        </div>
      </div>

      {/* Factor Search */}
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-bold mb-4">搜索因子 · 寻找结果</h2>
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
          <input value={searchFactor} onChange={(e) => setSearchFactor(e.target.value)} placeholder="输入因子/原因搜索结果" className="w-full pl-9 pr-4 py-2 rounded-lg finstar-input-surface text-sm placeholder:text-muted-foreground focus:border-indigo-500/50 outline-none transition-all" />
        </div>
        {searchFactor.trim() && (
          <div className="mb-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="text-[12px] text-muted-foreground">
              共 <span className="text-foreground font-semibold tabular-nums">{searchResults.length}</span> 条结果
            </div>
            <button onClick={() => setSearchFactor("")} className="text-[11px] font-semibold text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-lg finstar-soft-block">
              清空搜索
            </button>
          </div>
        )}
        {searchResults.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {searchResults.map((item, i) => (
              <div key={i} className="p-5 finstar-soft-panel rounded-2xl hover:-translate-y-1 transition-all">
                <div className="text-[10px] text-muted-foreground font-semibold mb-2">匹配链路</div>
                <div className="text-[13px] text-foreground leading-6">
                  <div className="font-semibold text-indigo-300">{renderHighlight(item.cause, searchFactor)}</div>
                  <div className="my-2 text-muted-foreground">→ {renderHighlight(item.logic, searchFactor)} →</div>
                  <div className="font-bold text-green-400">{item.effect}</div>
                </div>
              </div>
            ))}
          </div>
        ) : searchFactor.trim() ? (
          <div className="p-4 text-red-400 text-sm">未找到相关结果</div>
        ) : null}
      </div>

      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <h2 className="text-base font-bold">要素相关图谱（宇宙视图）</h2>
            <div className="text-[11px] text-slate-500 mt-1">中心是当前要素，连线代表影响/被影响关系</div>
            {graphBusy && <div className="text-[10px] text-indigo-300 mt-1">图谱刷新中...</div>}
          </div>
          <select value={graphNode} onChange={(e) => setGraphNode(e.target.value)} className="px-3 py-2 rounded-lg bg-[rgba(8,14,30,0.8)] border border-white/[0.05] text-sm text-slate-300 outline-none focus:border-indigo-500/50">
            {graphOptions.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>

        <div className="rounded-2xl border border-white/[0.05] overflow-hidden bg-black/20">
          <CosmicGraph />
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-black/30 border border-white/[0.04]">
            <div className="text-[11px] text-slate-500 font-semibold mb-3">谁影响它（输入）</div>
            <div className="space-y-2">
              {relatedGraph.incoming.slice(0, 8).map((c, i) => (
                <div key={`in_${i}`} className="flex items-center justify-between gap-3">
                  <span className="text-[12px] text-slate-300">{c.cause}</span>
                  <span className="text-[10px] text-slate-500 font-bold">{c.logic}</span>
                </div>
              ))}
              {relatedGraph.incoming.length === 0 && <div className="text-[11px] text-slate-600">暂无输入关系</div>}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-black/30 border border-white/[0.04]">
            <div className="text-[11px] text-slate-500 font-semibold mb-3">它影响谁（输出）</div>
            <div className="space-y-2">
              {relatedGraph.outgoing.slice(0, 8).map((c, i) => (
                <div key={`out_${i}`} className="flex items-center justify-between gap-3">
                  <span className="text-[12px] text-slate-300">{c.effect}</span>
                  <span className="text-[10px] text-slate-500 font-bold">{c.logic}</span>
                </div>
              ))}
              {relatedGraph.outgoing.length === 0 && <div className="text-[11px] text-slate-600">暂无输出关系</div>}
            </div>
          </div>
        </div>
      </div>

      {/* Correlation */}
      <div className="glass-card relative rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-bold mb-4">资产因果相关性推断</h2>
        <div className="mb-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-[12px] text-slate-500">数值范围：-1 ~ +1（越接近 ±1 关系越强）</div>
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded bg-green-500/60" />正相关</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded bg-red-500/60" />负相关</span>
          </div>
        </div>
        <div className="space-y-2">
          {correlationData.map((item, i) => {
            const valCls = item.val > 0.5 ? "bg-green-500/8 text-green-400" : item.val < -0.5 ? "bg-red-500/8 text-red-400" : "bg-indigo-500/8 text-indigo-400"
            const barCls = item.val >= 0 ? "bg-green-500" : "bg-red-500"
            return (
              <div key={i} className="p-3.5 bg-[rgba(8,14,30,0.7)] rounded-xl hover:-translate-y-0.5 hover:bg-[rgba(18,28,55,0.7)] transition-all border border-white/[0.03]">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[13px] font-semibold">{item.a} ↔ {item.b}</div>
                  <div className={`px-3 py-1 rounded-lg text-[12px] font-bold tabular-nums ${valCls}`}>
                    {item.val > 0 ? "+" : ""}{item.val.toFixed(2)}（{item.text}）
                  </div>
                </div>
                <div className="mt-2 h-[6px] bg-white/[0.04] rounded-full overflow-hidden relative">
                  <div className="absolute left-1/2 top-0 w-px h-full bg-white/[0.08]" />
                  <div
                    className={`absolute top-0 h-full rounded-full ${barCls}`}
                    style={{
                      left: item.val >= 0 ? "50%" : `${50 + item.val * 50}%`,
                      width: `${Math.abs(item.val) * 50}%`,
                      opacity: 0.65,
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {verifyOpen && verifyPayload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 finstar-overlay backdrop-blur-sm" onClick={closeVerify} />
          <div className="relative w-full max-w-lg rounded-2xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-modal)] shadow-[0_24px_80px_rgba(0,0,0,0.20)]">
            <div className="flex items-start justify-between p-5 border-b border-[color:var(--finstar-border-soft)]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-indigo-300" />
                  <div className="text-[14px] font-bold text-foreground">AI 因果逻辑验证</div>
                </div>
                <div className="text-[12px] text-muted-foreground mt-1 break-words">
                  {verifyPayload.item.cause} <span className="text-indigo-400 font-bold">→</span> {verifyPayload.item.logic} <span className="text-indigo-400 font-bold">→</span> {verifyPayload.item.effect}
                </div>
              </div>
              <button onClick={closeVerify} className="p-2 rounded-lg hover:bg-white/[0.04] text-muted-foreground hover:text-foreground transition-all">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="rounded-xl finstar-soft-block p-3">
                  <div className="text-[10px] text-muted-foreground font-semibold">置信度</div>
                  <div className="mt-1 text-[16px] font-bold text-indigo-300 tabular-nums">{verifyPayload.conf}%</div>
                </div>
                <div className="rounded-xl finstar-soft-block p-3">
                  <div className="text-[10px] text-muted-foreground font-semibold">逻辑合理性</div>
                  <div className="mt-1 text-[16px] font-bold text-foreground tabular-nums">{verifyPayload.logicScore}%</div>
                </div>
                <div className="rounded-xl finstar-soft-block p-3">
                  <div className="text-[10px] text-muted-foreground font-semibold">历史胜率</div>
                  <div className="mt-1 text-[16px] font-bold text-foreground tabular-nums">{verifyPayload.historyWin}%</div>
                </div>
              </div>
              <div className="rounded-xl bg-gradient-to-r from-indigo-500/10 to-purple-500/10 border border-indigo-500/15 p-4">
                <div className="text-[12px] text-muted-foreground font-semibold">结论</div>
                <div className={`mt-1 text-[14px] font-bold ${
                  verifyPayload.verdict === "成立"
                    ? "text-emerald-400"
                    : verifyPayload.verdict === "偏成立"
                      ? "text-indigo-300"
                      : verifyPayload.verdict === "不成立"
                        ? "text-rose-300"
                        : "text-amber-300"
                }`}>
                  该因果逻辑{verifyPayload.verdict}！
                </div>
              </div>
              {Array.isArray(verifyPayload.evidenceUsed) && verifyPayload.evidenceUsed.length > 0 && (
                <div className="rounded-xl finstar-soft-block p-4">
                  <div className="text-[12px] text-muted-foreground font-semibold">已使用证据</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {verifyPayload.evidenceUsed.slice(0, 12).map((id) => (
                      <span key={id} className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-indigo-500/10 text-indigo-300 border border-indigo-500/15">
                        {id}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {Array.isArray(verifyPayload.explanation) && verifyPayload.explanation.length > 0 && (
                <div className="rounded-xl finstar-soft-block p-4">
                  <div className="text-[12px] text-muted-foreground font-semibold">验证说明</div>
                  <div className="mt-2 space-y-1.5">
                    {verifyPayload.explanation.map((line, idx) => (
                      <div key={idx} className="text-[11px] text-foreground">
                        {line}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="p-5 pt-0 flex items-center justify-end gap-2">
              <button onClick={copyVerify} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg finstar-soft-block text-[12px] text-foreground font-semibold transition-all">
                {copySuccess ? <CheckCircle2 className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                {copySuccess ? "已复制" : "复制结果"}
              </button>
              <button onClick={closeVerify} className="px-3.5 py-2 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-[12px] text-indigo-200 font-semibold transition-all">
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
