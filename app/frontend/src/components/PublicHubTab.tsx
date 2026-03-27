import { useEffect, useMemo, useState } from "react"
import { RefreshCw, CheckCircle2, XCircle, ShieldCheck, Timer } from "lucide-react"

type HubItem = {
  sourceId: string
  sourceName: string
  layer: string
  trustTier: "T1" | "T2" | "T3" | string
  priority: string
  status: "up" | "down" | "error" | string
  ok: boolean
  error: string | null
  latencyMs?: number
  dataType?: string
  records?: number
  sample?: unknown[]
}

type HubPayload = {
  ok: boolean
  data?: { items?: HubItem[] }
  meta?: {
    summary?: {
      total?: number
      up?: number
      down?: number
      successRate?: number
      totalRecords?: number
    }
    fetchedAt?: string
  }
}

type WorkloadPlan = {
  summary?: {
    total?: number
    phase1NoRegistration?: number
    phase2PublicFixes?: number
    phase3NeedRegistration?: number
    enabledBlocked?: number
    keyMissing?: number
  }
  phases?: {
    phase1_no_registration?: Array<{ sourceId?: string; sourceName?: string; layer?: string; trustTier?: string; priority?: string }>
    phase2_public_but_need_fix?: Array<{ sourceId?: string; sourceName?: string; layer?: string; trustTier?: string; priority?: string; issues?: Array<{ code?: string }> }>
    phase3_need_key_registration?: Array<{ sourceId?: string; sourceName?: string; layer?: string; trustTier?: string; priority?: string }>
  }
}

type PublicScan = {
  summary?: { up?: number; down?: number; successRate?: number }
  items?: Array<{ sourceId?: string; sourceName?: string; ok?: boolean; status?: number; latencyMs?: number; error?: string }>
}

type FixTemplate = {
  summary?: {
    enabledInvalid?: number
    needsKeyMissing?: number
    csvPatchRows?: number
    envSuggestionLines?: number
  }
  templates?: {
    csvPatch?: string
    envAppend?: string
  }
}

type LiteFactor = {
  id: string
  factorType: string
  cause: string
  logic: string
  effect: string
  confidence: number
  verdict: string
  source?: { name?: string; kind?: string; trustTier?: string; ts?: number }
  evidence?: string
}

type LiteFactorsPayload = {
  items?: LiteFactor[]
  meta?: { factorCount?: number; byType?: Record<string, number> }
}

export default function PublicHubTab() {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [payload, setPayload] = useState<HubPayload | null>(null)
  const [onlyUp, setOnlyUp] = useState(false)
  const [layer, setLayer] = useState<"" | "大面" | "中面" | "小面">("")
  const [minTier, setMinTier] = useState<"T1" | "T2" | "T3">("T2")
  const [includeT3, setIncludeT3] = useState(false)
  const [plan, setPlan] = useState<WorkloadPlan | null>(null)
  const [scan, setScan] = useState<PublicScan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [fixTemplate, setFixTemplate] = useState<FixTemplate | null>(null)
  const [factorAsset, setFactorAsset] = useState("")
  const [factorMinConfidence, setFactorMinConfidence] = useState(68)
  const [factorMinTier, setFactorMinTier] = useState<"T1" | "T2" | "T3">("T2")
  const [factorLoading, setFactorLoading] = useState(false)
  const [factors, setFactors] = useState<LiteFactorsPayload | null>(null)

  const load = async (force = false) => {
    if (force) setRefreshing(true)
    else setLoading(true)
    try {
      const url = new URL("/api/v1/public-data-hub", window.location.origin)
      url.searchParams.set("limit", "30")
      url.searchParams.set("min_trust_tier", minTier)
      if (layer) url.searchParams.set("layer", layer)
      if (includeT3) url.searchParams.set("include_t3", "1")
      if (force) url.searchParams.set("refresh", "1")
      const r = await fetch(url.toString())
      if (!r.ok) throw new Error("http_error")
      const data = (await r.json()) as HubPayload
      setPayload(data)
    } catch {
      setPayload(null)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    load(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, minTier, includeT3])

  const loadPlan = async () => {
    setPlanning(true)
    try {
      const r = await fetch("/api/source-onboarding/workload-plan")
      if (!r.ok) throw new Error("http_error")
      const d = (await r.json()) as WorkloadPlan
      setPlan(d)
    } catch {
      setPlan(null)
    } finally {
      setPlanning(false)
    }
  }

  const runScan = async () => {
    setScanning(true)
    try {
      const r = await fetch("/api/source-onboarding/public-scan?limit=40&timeout_ms=7000")
      if (!r.ok) throw new Error("http_error")
      const d = (await r.json()) as PublicScan
      setScan(d)
    } catch {
      setScan(null)
    } finally {
      setScanning(false)
    }
  }

  const genFixTemplate = async () => {
    setFixing(true)
    try {
      const r = await fetch("/api/source-onboarding/fix-template?limit=120")
      if (!r.ok) throw new Error("http_error")
      const d = (await r.json()) as FixTemplate
      setFixTemplate(d)
    } catch {
      setFixTemplate(null)
    } finally {
      setFixing(false)
    }
  }

  useEffect(() => {
    loadPlan()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadLiteFactors = async () => {
    setFactorLoading(true)
    try {
      const url = new URL("/api/v1/factors/lite", window.location.origin)
      if (factorAsset.trim()) url.searchParams.set("asset", factorAsset.trim())
      url.searchParams.set("limit", "60")
      url.searchParams.set("min_confidence", String(factorMinConfidence))
      url.searchParams.set("min_trust_tier", factorMinTier)
      const r = await fetch(url.toString())
      if (!r.ok) throw new Error("http_error")
      const d = (await r.json()) as LiteFactorsPayload
      setFactors(d)
    } catch {
      setFactors(null)
    } finally {
      setFactorLoading(false)
    }
  }

  const items = useMemo(() => {
    const arr = Array.isArray(payload?.data?.items) ? payload!.data!.items! : []
    return onlyUp ? arr.filter((x) => x.ok) : arr
  }, [payload, onlyUp])

  const summary = payload?.meta?.summary

  if (loading) return <div className="p-8 text-sm text-muted-foreground">正在加载 Public Data Hub...</div>
  if (!payload) return <div className="p-8 text-sm text-red-400">加载失败，请检查后端接口 `/api/v1/public-data-hub`。</div>

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-panel)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold">Public Data Hub（统一公开源）</div>
            <div className="text-xs text-muted-foreground mt-1">
              总源 {summary?.total ?? 0} · 可用 {summary?.up ?? 0} · 失败 {summary?.down ?? 0} · 数据量 {summary?.totalRecords ?? 0}
            </div>
          </div>
          <button
            onClick={() => load(true)}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-indigo-500/25 bg-indigo-500/10 text-indigo-300 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            刷新
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <button onClick={() => setOnlyUp((v) => !v)} className={`px-2.5 py-1 rounded-md border ${onlyUp ? "border-emerald-400/30 text-emerald-300 bg-emerald-500/10" : "border-[color:var(--finstar-border-soft)] text-muted-foreground"}`}>仅看可用</button>
          <select value={layer} onChange={(e) => setLayer((e.target.value as "" | "大面" | "中面" | "小面") || "")} className="px-2.5 py-1 rounded-md border border-[color:var(--finstar-border-soft)] bg-transparent">
            <option value="">全部层级</option>
            <option value="大面">大面</option>
            <option value="中面">中面</option>
            <option value="小面">小面</option>
          </select>
          <select value={minTier} onChange={(e) => setMinTier((e.target.value as "T1" | "T2" | "T3") || "T2")} className="px-2.5 py-1 rounded-md border border-[color:var(--finstar-border-soft)] bg-transparent">
            <option value="T1">最小可信 T1</option>
            <option value="T2">最小可信 T2</option>
            <option value="T3">最小可信 T3</option>
          </select>
          <button onClick={() => setIncludeT3((v) => !v)} className={`px-2.5 py-1 rounded-md border ${includeT3 ? "border-amber-400/30 text-amber-300 bg-amber-500/10" : "border-[color:var(--finstar-border-soft)] text-muted-foreground"}`}>
            包含 T3
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-panel)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold">一键接入建议</div>
            <div className="text-xs text-muted-foreground mt-1">
              phase1 免注册 {plan?.summary?.phase1NoRegistration ?? 0} · phase2 待修复 {plan?.summary?.phase2PublicFixes ?? 0} · phase3 需注册 {plan?.summary?.phase3NeedRegistration ?? 0}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadPlan}
              className="px-3 py-2 rounded-lg border border-[color:var(--finstar-border-soft)] text-xs font-semibold"
            >
              {planning ? "加载中..." : "刷新计划"}
            </button>
            <button
              onClick={runScan}
              className="px-3 py-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-300 text-xs font-semibold"
            >
              {scanning ? "扫描中..." : "一键扫描公开源"}
            </button>
            <button
              onClick={genFixTemplate}
              className="px-3 py-2 rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-300 text-xs font-semibold"
            >
              {fixing ? "生成中..." : "生成修复模板"}
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[color:var(--finstar-border-soft)] bg-black/10 p-3">
            <div className="text-xs font-semibold text-emerald-300 mb-2">Phase 1（先做）</div>
            <div className="space-y-1 text-xs text-muted-foreground">
              {(plan?.phases?.phase1_no_registration || []).slice(0, 8).map((x) => (
                <div key={`${x.sourceId}_${x.sourceName}`} className="flex items-center justify-between gap-2">
                  <span className="truncate">{x.sourceName || x.sourceId}</span>
                  <span className="text-[10px] text-indigo-300">{x.trustTier}</span>
                </div>
              ))}
              {(plan?.phases?.phase1_no_registration || []).length === 0 && <div>暂无</div>}
            </div>
          </div>

          <div className="rounded-xl border border-[color:var(--finstar-border-soft)] bg-black/10 p-3">
            <div className="text-xs font-semibold text-amber-300 mb-2">Phase 2（修配置）</div>
            <div className="space-y-1 text-xs text-muted-foreground">
              {(plan?.phases?.phase2_public_but_need_fix || []).slice(0, 8).map((x) => (
                <div key={`${x.sourceId}_${x.sourceName}`} className="flex items-center justify-between gap-2">
                  <span className="truncate">{x.sourceName || x.sourceId}</span>
                  <span className="text-[10px] text-red-300">{x.issues?.[0]?.code || "fix"}</span>
                </div>
              ))}
              {(plan?.phases?.phase2_public_but_need_fix || []).length === 0 && <div>暂无</div>}
            </div>
          </div>

          <div className="rounded-xl border border-[color:var(--finstar-border-soft)] bg-black/10 p-3">
            <div className="text-xs font-semibold text-sky-300 mb-2">Phase 3（再注册）</div>
            <div className="space-y-1 text-xs text-muted-foreground">
              {(plan?.phases?.phase3_need_key_registration || []).slice(0, 8).map((x) => (
                <div key={`${x.sourceId}_${x.sourceName}`} className="flex items-center justify-between gap-2">
                  <span className="truncate">{x.sourceName || x.sourceId}</span>
                  <span className="text-[10px] text-slate-300">{x.priority || "P?"}</span>
                </div>
              ))}
              {(plan?.phases?.phase3_need_key_registration || []).length === 0 && <div>暂无</div>}
            </div>
          </div>
        </div>

        {scan && (
          <div className="mt-3 rounded-xl border border-[color:var(--finstar-border-soft)] bg-black/10 p-3">
            <div className="text-xs font-semibold mb-2">
              扫描结果：可用 {scan.summary?.up ?? 0} / 不可用 {scan.summary?.down ?? 0} / 成功率 {Math.round(Number(scan.summary?.successRate || 0) * 100)}%
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {(scan.items || []).slice(0, 12).map((x) => (
                <div key={`${x.sourceId}_${x.sourceName}`} className="flex items-center justify-between rounded-md border border-white/10 px-2 py-1.5">
                  <span className="truncate">{x.sourceName || x.sourceId}</span>
                  <span className={x.ok ? "text-emerald-300" : "text-red-300"}>
                    {x.ok ? `up ${x.latencyMs ?? 0}ms` : `${x.error || x.status || "down"}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {fixTemplate && (
          <div className="mt-3 rounded-xl border border-[color:var(--finstar-border-soft)] bg-black/10 p-3">
            <div className="text-xs font-semibold mb-2">
              修复建议：待修配置 {fixTemplate.summary?.enabledInvalid ?? 0} · 缺 Key {fixTemplate.summary?.needsKeyMissing ?? 0}
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-semibold text-indigo-300 mb-1">CSV 补丁（复制后合并清单）</div>
                <pre className="p-3 rounded-lg text-[11px] leading-5 overflow-auto border border-[color:var(--finstar-border-soft)] bg-black/20 max-h-56">
                  {fixTemplate.templates?.csvPatch || "暂无"}
                </pre>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-emerald-300 mb-1">ENV 补丁（追加到 .env）</div>
                <pre className="p-3 rounded-lg text-[11px] leading-5 overflow-auto border border-[color:var(--finstar-border-soft)] bg-black/20 max-h-56">
                  {fixTemplate.templates?.envAppend || "暂无"}
                </pre>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3">
        {items.map((x) => (
          <div key={`${x.sourceId}_${x.layer}`} className="rounded-xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-panel)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {x.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-red-400" />}
                <div className="text-sm font-bold">{x.sourceName || x.sourceId}</div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10">{x.layer}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  {x.trustTier}
                </span>
              </div>
              <div className="text-xs text-muted-foreground inline-flex items-center gap-3">
                <span className="inline-flex items-center gap-1"><Timer className="w-3.5 h-3.5" />{x.latencyMs ?? 0} ms</span>
                <span>{x.dataType || "-"}</span>
                <span>records: {x.records ?? 0}</span>
              </div>
            </div>

            <div className="mt-2 text-xs text-muted-foreground">
              {x.ok ? `状态: up` : `状态: ${x.status}${x.error ? ` · ${x.error}` : ""}`}
            </div>

            {Array.isArray(x.sample) && x.sample.length > 0 && (
              <pre className="mt-3 p-3 rounded-lg text-[11px] leading-5 overflow-auto border border-[color:var(--finstar-border-soft)] bg-black/20">
                {JSON.stringify(x.sample.slice(0, 2), null, 2)}
              </pre>
            )}
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-panel)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold">低算力因子筛选器</div>
            <div className="text-xs text-muted-foreground mt-1">从新闻/研报/日历提取规则因子，适合低算力快速调用</div>
          </div>
          <button
            onClick={loadLiteFactors}
            className="px-3 py-2 rounded-lg border border-indigo-500/25 bg-indigo-500/10 text-indigo-300 text-xs font-semibold"
          >
            {factorLoading ? "提取中..." : "提取因子"}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
          <input
            value={factorAsset}
            onChange={(e) => setFactorAsset(e.target.value)}
            placeholder="资产关键词（如 BTC/黄金/NVDA）"
            className="px-2.5 py-2 rounded-md border border-[color:var(--finstar-border-soft)] bg-transparent"
          />
          <input
            type="number"
            min={35}
            max={98}
            value={factorMinConfidence}
            onChange={(e) => setFactorMinConfidence(Math.max(35, Math.min(98, Number(e.target.value) || 68)))}
            className="px-2.5 py-2 rounded-md border border-[color:var(--finstar-border-soft)] bg-transparent"
          />
          <select value={factorMinTier} onChange={(e) => setFactorMinTier((e.target.value as "T1" | "T2" | "T3") || "T2")} className="px-2.5 py-2 rounded-md border border-[color:var(--finstar-border-soft)] bg-transparent">
            <option value="T1">最小可信 T1</option>
            <option value="T2">最小可信 T2</option>
            <option value="T3">最小可信 T3</option>
          </select>
          <div className="px-2.5 py-2 rounded-md border border-[color:var(--finstar-border-soft)] bg-black/10">
            因子数：{factors?.meta?.factorCount ?? 0}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2">
          {(factors?.items || []).slice(0, 20).map((f) => (
            <div key={f.id} className="rounded-lg border border-[color:var(--finstar-border-soft)] bg-black/10 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-indigo-300">{f.factorType}</span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">{f.verdict}</span>
                <span className="text-amber-300">置信度 {f.confidence}</span>
                <span className="text-muted-foreground">{f.source?.name} / {f.source?.trustTier}</span>
              </div>
              <div className="text-sm font-semibold mt-2">{f.cause} {"->"} {f.effect}</div>
              <div className="text-xs text-muted-foreground mt-1">{f.logic}</div>
              {f.evidence && <div className="text-xs text-slate-400 mt-1 line-clamp-2">{f.evidence}</div>}
            </div>
          ))}
          {Array.isArray(factors?.items) && factors?.items?.length === 0 && (
            <div className="text-xs text-muted-foreground">当前筛选条件下无结果，可降低最小置信度或放宽可信层级。</div>
          )}
        </div>
      </div>
    </div>
  )
}
