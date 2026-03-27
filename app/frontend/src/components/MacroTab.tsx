import { useState, useEffect, useMemo } from "react"
import { Landmark, TrendingUp, Clock, Calendar, Radio, Bell, BellOff, Brain } from "lucide-react"
import { useI18n } from "../lib/i18n"
import { type MarketAsset, okxFutureEvents, type OKXFutureEvent } from "../data/market-data"

interface PublicDataSummary {
  fedBalanceSheet: {
    title: string
    current: string
    change: string
    lastUpdate: string
    trend: string
    availability?: {
      available: boolean
      sourceStatus: string
    }
  }
  centralBankPBOC: {
    title: string
    current: string
    change: string
    lastUpdate: string
    trend: string
    availability?: {
      available: boolean
      sourceStatus: string
    }
  }
  cpiData: Array<{
    country: string
    value: string
    type: string
    period: string
    status: string
    availability?: {
      available: boolean
      sourceStatus: string
    }
  }>
  interestRates: Array<{
    bank: string
    rate: string
    nextMeeting: string
    availability?: {
      available: boolean
      sourceStatus: string
    }
    corridor?: {
      deposit?: string
      marginal?: string
    }
  }>
  laborMarket?: Array<{
    region: string
    indicator: string
    value: string
    period: string
    status: string
    availability?: {
      available: boolean
      sourceStatus: string
    }
  }>
  growthData?: Array<{
    region: string
    indicator: string
    value: string
    period: string
    status: string
    availability?: {
      available: boolean
      sourceStatus: string
    }
  }>
  meta?: {
    availabilitySummary?: {
      total: number
      available: number
      realLike: number
      placeholder: number
    }
  }
}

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

export default function MacroTab({ assets }: { assets: MarketAsset[] }) {
  const { t } = useI18n()
  const [activeSubTab, setActiveSubTab] = useState<"data" | "calendar">("data")
  
  // Public Data State
  const [data, setData] = useState<PublicDataSummary | null>(null)
  const [loadingData, setLoadingData] = useState(true)

  // Calendar State
  const [mode, setMode] = useState<"future" | "past">("future")
  const [futureTab, setFutureTab] = useState<"okx" | "ai">("okx")
  const [calendarItems, setCalendarItems] = useState<any[]>([])
  const [loadingCalendar, setLoadingCalendar] = useState(false)
  const [okxItems, setOkxItems] = useState<OKXFutureEvent[]>(() => [...okxFutureEvents])
  const [okxCat, setOkxCat] = useState<string>("all")
  const [okxLevel, setOkxLevel] = useState<string>("all")
  const [okxAlarms, setOkxAlarms] = useState<Set<string>>(new Set())
  
  // Announcements & Reports State
  const [announcements, setAnnouncements] = useState<any[]>([])
  const [reports, setReports] = useState<any[]>([])
  const [loadingDeep, setLoadingDeep] = useState(false)

  const profileId = useMemo(() => {
    try {
      const v = localStorage.getItem("finscope_profile_id")
      return v && /^[a-zA-Z0-9_-]{3,64}$/.test(v) ? v : "default"
    } catch {
      return "default"
    }
  }, [])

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
    // Fetch Public Data
    fetch("/api/public-data/summary")
      .then(res => res.json())
      .then(d => {
        setData(d)
        setLoadingData(false)
      })
      .catch(() => setLoadingData(false))

    // Fetch Calendar
    const fetchCalendar = async () => {
      setLoadingCalendar(true)
      try {
        const r = await fetch("/api/opinion/calendar")
        if (r.ok) {
          const d = await r.json()
          setCalendarItems(d.items || [])
        }
      } catch {
        setCalendarItems([])
      } finally {
        setLoadingCalendar(false)
      }
    }
    
    // Fetch Deep Data (Reports & Announcements)
    const fetchDeepData = async () => {
      setLoadingDeep(true)
      try {
        const [rep, ann] = await Promise.all([
          fetch("/api/opinion/reports?limit=10").then(r => r.json()),
          fetch("/api/opinion/announcements?limit=10").then(r => r.json())
        ])
        setReports(rep.items || [])
        setAnnouncements(ann.items || [])
      } catch {
        // fail
      } finally {
        setLoadingDeep(false)
      }
    }
    
    fetchCalendar()
    fetchDeepData()
  }, [])

  useEffect(() => {
    const fetchOkx = async () => {
      try {
        const url = new URL("/api/okx/future-events", window.location.origin)
        url.searchParams.set("limit", "200")
        const r = await fetch(url)
        if (!r.ok) return
        const d = await r.json()
        const items: OKXFutureEvent[] = Array.isArray(d?.items) ? d.items : []
        if (items.length > 0) setOkxItems(items)
      } catch {
        // Keep fallback data from local fixtures
      }
    }
    fetchOkx()
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(aiStorageKey, JSON.stringify(aiEvents.slice(0, 200)))
    } catch {}
  }, [aiEvents, aiStorageKey])

  const toggleOkxAlarm = (id: string) => {
    setOkxAlarms(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const filteredOkx = useMemo(() => {
    return okxItems.filter(item => {
      if (okxCat !== "all" && item.category !== okxCat) return false
      if (okxLevel !== "all" && item.importance !== okxLevel) return false
      return true
    })
  }, [okxItems, okxCat, okxLevel])

  const okxCatLabel: Record<string, string> = {
    all: "全部",
    economic: "宏观",
    crypto: "加密",
    earnings: "财报",
    policy: "政策",
  }

  const sourceBadgeCls = (status?: string) => {
    if (String(status || "").includes("real")) return "bg-emerald-500/10 text-emerald-400"
    if (String(status || "").includes("fallback")) return "bg-amber-500/10 text-amber-400"
    return "bg-slate-500/10 text-slate-400"
  }

  return (
    <div className="space-y-6">
      {/* Sub-tab Navigation */}
      <div className="flex items-center gap-1 bg-[var(--finstar-panel)] p-1 rounded-2xl border border-[color:var(--finstar-border-soft)] w-fit">
        <button
          onClick={() => setActiveSubTab("data")}
          className={`px-6 py-2 rounded-xl text-xs font-bold transition-all ${
            activeSubTab === "data" 
              ? "bg-indigo-500 text-white shadow-lg" 
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          公开数据 (Macro Data)
        </button>
        <button
          onClick={() => setActiveSubTab("calendar")}
          className={`px-6 py-2 rounded-xl text-xs font-bold transition-all ${
            activeSubTab === "calendar" 
              ? "bg-indigo-500 text-white shadow-lg" 
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          事件日历 (Events)
        </button>
      </div>

      {activeSubTab === "data" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in-up">
          {loadingData ? (
            <div className="col-span-full p-20 text-center animate-pulse text-muted-foreground font-bold">同步全球宏观指标中...</div>
          ) : !data ? (
            <div className="col-span-full p-20 text-center text-rose-400">宏观数据同步异常，请检查后端连接</div>
          ) : (
            <>
              {/* Central Bank Balance Sheets */}
              <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
                <div className="flex items-center gap-2 mb-6">
                  <Landmark className="w-5 h-5 text-indigo-400" />
                  <h3 className="text-lg font-bold text-foreground">央行资产负债表</h3>
                </div>
                
                <div className="space-y-6">
                  <div className="p-5 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
                    <div className="text-xs font-bold text-muted-foreground uppercase mb-3 tracking-widest">{data.fedBalanceSheet.title}</div>
                    <div className="flex justify-between items-end">
                      <div>
                        <div className="text-3xl font-black text-foreground">{data.fedBalanceSheet.current}</div>
                        <div className="text-xs text-rose-400 font-bold mt-1">{data.fedBalanceSheet.change}</div>
                      </div>
                      <div className="text-right">
                        <div className={`text-[10px] font-black tracking-widest px-2 py-0.5 rounded-full mb-1 ${sourceBadgeCls(data.fedBalanceSheet.availability?.sourceStatus)}`}>
                          {data.fedBalanceSheet.availability?.sourceStatus || "unknown"}
                        </div>
                        <div className="text-[10px] text-indigo-400 uppercase font-black tracking-widest bg-indigo-500/10 px-2 py-0.5 rounded-full mb-1">趋势: {data.fedBalanceSheet.trend}</div>
                        <div className="text-[10px] text-muted-foreground/60">更新: {data.fedBalanceSheet.lastUpdate}</div>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
                    <div className="text-xs font-bold text-muted-foreground uppercase mb-3 tracking-widest">{data.centralBankPBOC.title}</div>
                    <div className="flex justify-between items-end">
                      <div>
                        <div className="text-3xl font-black text-foreground">{data.centralBankPBOC.current}</div>
                        <div className="text-xs text-emerald-400 font-bold mt-1">{data.centralBankPBOC.change}</div>
                      </div>
                      <div className="text-right">
                        <div className={`text-[10px] font-black tracking-widest px-2 py-0.5 rounded-full mb-1 ${sourceBadgeCls(data.centralBankPBOC.availability?.sourceStatus)}`}>
                          {data.centralBankPBOC.availability?.sourceStatus || "unknown"}
                        </div>
                        <div className="text-[10px] text-indigo-400 uppercase font-black tracking-widest bg-indigo-500/10 px-2 py-0.5 rounded-full mb-1">趋势: {data.centralBankPBOC.trend}</div>
                        <div className="text-[10px] text-muted-foreground/60">更新: {data.centralBankPBOC.lastUpdate}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* CPI Data */}
              <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
                <div className="flex items-center gap-2 mb-6">
                  <TrendingUp className="w-5 h-5 text-amber-400" />
                  <h3 className="text-lg font-bold text-foreground">核心通胀数据 (CPI)</h3>
                </div>
                
                <div className="grid grid-cols-1 gap-3">
                  {data.cpiData.map((cpi, idx) => (
                    <div key={idx} className="flex items-center justify-between p-5 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
                      <div>
                        <div className="text-sm font-black text-foreground">{cpi.country} CPI {cpi.type}</div>
                        <div className="text-[10px] text-muted-foreground mt-1 uppercase tracking-widest font-bold">{cpi.period}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl font-black text-foreground">{cpi.value}</div>
                        <div className={`text-[10px] font-black uppercase mt-1 ${cpi.status.includes("高") ? "text-rose-400" : "text-emerald-400"}`}>
                          {cpi.status}
                        </div>
                        <div className={`inline-flex mt-2 px-2 py-0.5 rounded-full text-[9px] font-black ${sourceBadgeCls(cpi.availability?.sourceStatus)}`}>
                          {cpi.availability?.sourceStatus || "unknown"}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Interest Rates */}
              <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6 md:col-span-2">
                <div className="flex items-center gap-2 mb-6">
                  <Clock className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-lg font-bold text-foreground">全球基准利率与议息窗口</h3>
                </div>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {data.interestRates.map((rate, idx) => (
                    <div key={idx} className="p-5 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)] hover:border-indigo-500/30 transition-all">
                      <div className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em] mb-3">{rate.bank}</div>
                      <div className="text-3xl font-black text-foreground mb-4 tracking-tighter">{rate.rate}</div>
                      {rate.corridor ? (
                        <div className="mb-3 text-[10px] text-muted-foreground space-y-1">
                          <div>Deposit: <span className="text-foreground">{rate.corridor.deposit || "N/A"}</span></div>
                          <div>Marginal: <span className="text-foreground">{rate.corridor.marginal || "N/A"}</span></div>
                        </div>
                      ) : null}
                      <div className="flex items-center gap-2 text-[10px] text-indigo-400 font-bold bg-indigo-500/5 p-2 rounded-lg">
                        <Calendar className="w-3 h-3" />
                        <span>NEXT: {rate.nextMeeting}</span>
                      </div>
                      <div className={`inline-flex mt-3 px-2 py-0.5 rounded-full text-[9px] font-black ${sourceBadgeCls(rate.availability?.sourceStatus)}`}>
                        {rate.availability?.sourceStatus || "unknown"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
                <div className="flex items-center gap-2 mb-6">
                  <TrendingUp className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-lg font-bold text-foreground">就业与劳动力</h3>
                </div>

                <div className="space-y-3">
                  {(data.laborMarket || []).length === 0 ? (
                    <div className="p-5 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)] text-sm text-muted-foreground">
                      暂无就业数据
                    </div>
                  ) : (
                    (data.laborMarket || []).map((item, idx) => (
                      <div key={idx} className="p-5 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-black text-foreground">{item.region} · {item.indicator}</div>
                            <div className="text-[10px] text-muted-foreground mt-1 uppercase tracking-widest font-bold">{item.period}</div>
                            <div className="mt-2 text-[11px] text-muted-foreground">{item.status}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-2xl font-black text-foreground">{item.value}</div>
                            <div className={`inline-flex mt-2 px-2 py-0.5 rounded-full text-[9px] font-black ${sourceBadgeCls(item.availability?.sourceStatus)}`}>
                              {item.availability?.sourceStatus || "unknown"}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
                <div className="flex items-center gap-2 mb-6">
                  <TrendingUp className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-lg font-bold text-foreground">增长与经济活动</h3>
                </div>

                <div className="space-y-3">
                  {(data.growthData || []).length === 0 ? (
                    <div className="p-5 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)] text-sm text-muted-foreground">
                      暂无增长数据
                    </div>
                  ) : (
                    (data.growthData || []).map((item, idx) => (
                      <div key={idx} className="p-5 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-black text-foreground">{item.region} · {item.indicator}</div>
                            <div className="text-[10px] text-muted-foreground mt-1 uppercase tracking-widest font-bold">{item.period}</div>
                            <div className="mt-2 text-[11px] text-muted-foreground">{item.status}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-2xl font-black text-foreground">{item.value}</div>
                            <div className={`inline-flex mt-2 px-2 py-0.5 rounded-full text-[9px] font-black ${sourceBadgeCls(item.availability?.sourceStatus)}`}>
                              {item.availability?.sourceStatus || "unknown"}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {data.meta?.availabilitySummary ? (
                <div className="md:col-span-2 bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <Clock className="w-5 h-5 text-indigo-400" />
                    <h3 className="text-lg font-bold text-foreground">宏观数据可用性</h3>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { label: "总字段", value: data.meta.availabilitySummary.total, cls: "text-slate-200" },
                      { label: "可用", value: data.meta.availabilitySummary.available, cls: "text-emerald-400" },
                      { label: "真实优先", value: data.meta.availabilitySummary.realLike, cls: "text-indigo-300" },
                      { label: "占位/回退", value: data.meta.availabilitySummary.placeholder, cls: "text-amber-400" },
                    ].map((item) => (
                      <div key={item.label} className="p-4 rounded-2xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
                        <div className="text-[10px] text-muted-foreground uppercase tracking-widest font-bold">{item.label}</div>
                        <div className={`mt-2 text-2xl font-black tabular-nums ${item.cls}`}>{item.value}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 text-[11px] text-muted-foreground leading-6">
                    当前仍是占位的主要是 PBOC 资产负债表和 LPR。后端已经支持两种真实接入方式：
                    配置 `PBOC_BALANCE_SHEET_URL / PBOC_LPR_URL`，或者在 `FINSCOPE_DATA_DIR` 下放 `pboc_balance_sheet.json` 和 `pboc_lpr.json`。
                  </div>
                </div>
              ) : null}

              {/* Deep Research & Announcements */}
              <div className="md:col-span-2 grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-2">
                      <Brain className="w-5 h-5 text-purple-400" />
                      <h3 className="text-lg font-bold text-foreground">深度研报 (Research)</h3>
                    </div>
                    {loadingDeep && <div className="animate-spin rounded-full h-4 w-4 border-2 border-purple-400 border-t-transparent" />}
                  </div>
                  <div className="space-y-3">
                    {reports.map((rep) => (
                      <div key={rep.id} className="p-4 rounded-xl bg-muted/10 border border-[color:var(--finstar-border-soft)]/30 hover:bg-muted/20 transition-all cursor-pointer">
                        <div className="text-xs font-bold text-foreground line-clamp-2 mb-2">{rep.title}</div>
                        <div className="flex items-center justify-between text-[10px] text-muted-foreground font-medium">
                          <span>{rep.org} · {rep.author}</span>
                          <span>{rep.time.split(" ")[0]}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-2">
                      <Radio className="w-5 h-5 text-blue-400" />
                      <h3 className="text-lg font-bold text-foreground">上市公司公告 (Announce)</h3>
                    </div>
                    {loadingDeep && <div className="animate-spin rounded-full h-4 w-4 border-2 border-blue-400 border-t-transparent" />}
                  </div>
                  <div className="space-y-3">
                    {announcements.map((ann) => (
                      <div key={ann.id} className="p-4 rounded-xl bg-muted/10 border border-[color:var(--finstar-border-soft)]/30 hover:bg-muted/20 transition-all cursor-pointer">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="text-[9px] font-black bg-blue-500/10 text-blue-400 px-1.5 py-0.5 rounded">{ann.code}</span>
                          <span className="text-[9px] font-black text-muted-foreground">{ann.name}</span>
                        </div>
                        <div className="text-xs font-bold text-foreground line-clamp-1">{ann.title}</div>
                        <div className="text-[9px] text-muted-foreground mt-2 text-right font-medium">{ann.time}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-6 animate-fade-in-up">
          {/* Calendar Header with filters */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[var(--finstar-panel)] p-6 rounded-3xl border border-[color:var(--finstar-border-soft)]">
            <div className="flex items-center gap-4">
              <div className="flex p-1 bg-muted/30 rounded-xl border border-[color:var(--finstar-border-soft)]">
                <button onClick={() => setFutureTab("okx")} className={`px-4 py-1.5 rounded-lg text-[10px] font-bold transition-all ${futureTab === "okx" ? "bg-background text-indigo-400 shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>官方数据</button>
                <button onClick={() => setFutureTab("ai")} className={`px-4 py-1.5 rounded-lg text-[10px] font-bold transition-all ${futureTab === "ai" ? "bg-background text-indigo-400 shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>AI预测</button>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
	              <select value={okxCat} onChange={(e) => setOkxCat(e.target.value)} className="bg-background border border-[color:var(--finstar-border-soft)] rounded-lg px-3 py-1.5 text-[10px] font-bold text-foreground outline-none">
	                <option value="all">所有分类</option>
	                <option value="economic">宏观</option>
	                <option value="crypto">加密</option>
                  <option value="policy">政策</option>
                  <option value="earnings">财报</option>
	              </select>
              <select value={okxLevel} onChange={(e) => setOkxLevel(e.target.value)} className="bg-background border border-[color:var(--finstar-border-soft)] rounded-lg px-3 py-1.5 text-[10px] font-bold text-foreground outline-none">
                <option value="all">所有权重</option>
                <option value="极高">极高权重</option>
                <option value="高">高权重</option>
              </select>
            </div>
          </div>

          {/* Calendar Content */}
          <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl overflow-hidden min-h-[400px]">
	            {futureTab === "okx" ? (
	              <div className="divide-y divide-[color:var(--finstar-border-soft)]/30">
	                {loadingCalendar && <div className="p-20 text-center animate-pulse text-muted-foreground font-bold">同步全球经济日历中...</div>}
	                {!loadingCalendar && filteredOkx.length === 0 && (
	                  <div className="p-20 text-center text-muted-foreground font-bold">暂无官方事件数据</div>
	                )}
	                {filteredOkx.map((item) => (
	                  <div key={item.id} className="p-5 hover:bg-muted/10 transition-all">
	                    <div className="flex items-center gap-4">
	                      <div className="w-20 text-center shrink-0">
	                        <div className="text-[10px] font-black text-muted-foreground uppercase">{okxCatLabel[item.category] || item.category}</div>
	                        <div className="text-sm font-black text-foreground">{item.time}</div>
	                      </div>
	                      <div className="flex-1 min-w-0">
	                        <div className="flex items-center gap-2 mb-1">
	                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${item.importance === "极高" ? "bg-rose-500/10 text-rose-500" : "bg-indigo-500/10 text-indigo-400"}`}>{item.importance}</span>
	                          <span className="text-sm font-bold text-foreground truncate">{item.name}</span>
	                        </div>
                          <div className="text-[10px] text-muted-foreground font-medium">{item.date} · 来源 {item.source}</div>
	                        <div className="grid grid-cols-3 gap-4 mt-2">
	                          <div className="text-[10px] text-muted-foreground font-medium">前值: <span className="text-foreground">{item.previous || "-"}</span></div>
	                          <div className="text-[10px] text-muted-foreground font-medium">预期: <span className="text-foreground">{item.forecast || "-"}</span></div>
	                          <div className="text-[10px] text-muted-foreground font-medium">公布: <span className="text-indigo-400 font-bold">{item.actual || "-"}</span></div>
	                        </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {(item.affectedAssets || []).slice(0, 6).map((asset) => (
                              <span key={asset} className="px-1.5 py-0.5 rounded text-[9px] font-black bg-white/[0.04] text-slate-300">
                                {asset}
                              </span>
                            ))}
                          </div>
                          <div className="mt-2 text-[11px] text-muted-foreground leading-relaxed">{item.description}</div>
	                      </div>
                        <button
                          onClick={() => toggleOkxAlarm(item.id)}
                          className="shrink-0 p-2 rounded-lg border border-[color:var(--finstar-border-soft)] hover:bg-white/[0.04] transition-all"
                          title={okxAlarms.has(item.id) ? "关闭提醒" : "开启提醒"}
                        >
                          {okxAlarms.has(item.id) ? <Bell className="w-4 h-4 text-amber-400" /> : <BellOff className="w-4 h-4 text-muted-foreground" />}
                        </button>
	                    </div>
	                  </div>
	                ))}
	              </div>
            ) : (
              <div className="p-20 text-center flex flex-col items-center">
                <Brain className="w-12 h-12 text-muted-foreground/20 mb-4" />
                <div className="text-lg font-bold text-muted-foreground mb-2">AI 智能事件预测</div>
                <p className="text-sm text-muted-foreground/60 max-w-md mx-auto">
                  基于大模型分析实时新闻流与链上动向，提前识别可能产生重大市场波动的潜在事件。
                </p>
                <button className="mt-6 px-6 py-2.5 rounded-xl bg-indigo-500 text-white font-bold text-xs hover:bg-indigo-600 transition-all shadow-lg">启动扫描预测</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
