import { useState, useEffect } from "react"
import { Landmark, TrendingUp, TrendingDown, Clock, Info } from "lucide-react"

interface PublicDataSummary {
  fedBalanceSheet: {
    title: string
    current: string
    change: string
    lastUpdate: string
    trend: string
  }
  centralBankPBOC: {
    title: string
    current: string
    change: string
    lastUpdate: string
    trend: string
  }
  cpiData: Array<{
    country: string
    value: string
    type: string
    period: string
    status: string
  }>
  interestRates: Array<{
    bank: string
    rate: string
    nextMeeting: string
  }>
}

export default function PublicDataTab() {
  const [data, setData] = useState<PublicDataSummary | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch("/api/public-data/summary")
      .then(res => res.json())
      .then(d => {
        setData(d)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  if (loading) return <div className="p-10 text-center text-muted-foreground">加载公开数据中...</div>
  if (!data) return <div className="p-10 text-center text-muted-foreground">无法获取公开数据</div>

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {/* Central Bank Balance Sheets */}
      <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-6">
          <Landmark className="w-5 h-5 text-indigo-400" />
          <h3 className="text-lg font-bold text-foreground">央行资产负债表</h3>
        </div>
        
        <div className="space-y-6">
          <div className="p-4 rounded-xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
            <div className="text-sm font-semibold text-foreground/80 mb-2">{data.fedBalanceSheet.title}</div>
            <div className="flex justify-between items-end">
              <div>
                <div className="text-2xl font-black text-foreground">{data.fedBalanceSheet.current}</div>
                <div className="text-xs text-red-400 font-bold mt-1">{data.fedBalanceSheet.change}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">趋势: {data.fedBalanceSheet.trend}</div>
                <div className="text-[10px] text-muted-foreground/60 mt-1">更新: {data.fedBalanceSheet.lastUpdate}</div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
            <div className="text-sm font-semibold text-foreground/80 mb-2">{data.centralBankPBOC.title}</div>
            <div className="flex justify-between items-end">
              <div>
                <div className="text-2xl font-black text-foreground">{data.centralBankPBOC.current}</div>
                <div className="text-xs text-green-400 font-bold mt-1">{data.centralBankPBOC.change}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">趋势: {data.centralBankPBOC.trend}</div>
                <div className="text-[10px] text-muted-foreground/60 mt-1">更新: {data.centralBankPBOC.lastUpdate}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CPI Data */}
      <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-6">
          <TrendingUp className="w-5 h-5 text-amber-400" />
          <h3 className="text-lg font-bold text-foreground">通胀数据 (CPI)</h3>
        </div>
        
        <div className="grid grid-cols-1 gap-3">
          {data.cpiData.map((cpi, idx) => (
            <div key={idx} className="flex items-center justify-between p-4 rounded-xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
              <div>
                <div className="text-sm font-bold text-foreground">{cpi.country} CPI {cpi.type}</div>
                <div className="text-[10px] text-muted-foreground mt-0.5">{cpi.period}</div>
              </div>
              <div className="text-right">
                <div className="text-lg font-black text-foreground">{cpi.value}</div>
                <div className={`text-[10px] font-bold ${cpi.status.includes("高") ? "text-red-400" : "text-green-400"}`}>
                  {cpi.status}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Interest Rates */}
      <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-2xl p-6 md:col-span-2">
        <div className="flex items-center gap-2 mb-6">
          <Clock className="w-5 h-5 text-emerald-400" />
          <h3 className="text-lg font-bold text-foreground">基准利率与会议时间</h3>
        </div>
        
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {data.interestRates.map((rate, idx) => (
            <div key={idx} className="p-4 rounded-xl bg-muted/20 border border-[color:var(--finstar-border-soft)]">
              <div className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-2">{rate.bank}</div>
              <div className="text-xl font-black text-foreground mb-3">{rate.rate}</div>
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground/80">
                <Info className="w-3 h-3" />
                <span>下个议息日: {rate.nextMeeting}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
