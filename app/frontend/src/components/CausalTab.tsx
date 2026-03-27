import { useState, useEffect } from "react"
import { Brain, Zap, CheckCircle, AlertCircle, Database, FlaskConical, Search } from "lucide-react"

interface Method {
  id: string
  name: string
  category: string
  description: string
  steps: string[]
  usage: string
}

interface AnalysisResult {
  summary: string
  causalChain: Array<{ step: string; result: string }>
  conclusion: string
  verification: string
}

export default function CausalTab() {
  const [methods, setMethods] = useState<Method[]>([])
  const [selectedMethodIds, setSelectedMethodIds] = useState<string[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<AnalysisResult | null>(null)

  useEffect(() => {
    fetch("/api/causal/methods")
      .then(res => res.json())
      .then(data => setMethods(data.methods))
  }, [])

  const handleToggleMethod = (id: string) => {
    setSelectedMethodIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  const handleAnalyze = async () => {
    if (!input || selectedMethodIds.length === 0) return
    setLoading(true)
    try {
      const selectedNames = methods
        .filter(m => selectedMethodIds.includes(m.id))
        .map(m => m.name)

      const res = await fetch("/api/causal/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, selectedMethods: selectedNames })
      })
      const data = await res.json()
      setResult(data.result)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Left Column: Method Selection & Input */}
      <div className="lg:col-span-4 space-y-6">
        <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
          <div className="flex items-center gap-2 mb-6">
            <Search className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-bold text-white">因果输入器</h3>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">输入分析内容 (事件/案例/逻辑)</label>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="例如：2023年某科技股放量大跌，分析其是否为黄金坑..."
                className="w-full h-32 bg-black/20 border border-white/10 rounded-xl p-4 text-sm text-white focus:border-indigo-500 transition-all resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-3">选择分析方法 (可多选)</label>
              <div className="space-y-2 max-h-[400px] overflow-y-auto pr-2 scrollbar-hide">
                {methods.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => handleToggleMethod(m.id)}
                    className={`w-full p-3 rounded-xl border text-left transition-all ${
                      selectedMethodIds.includes(m.id)
                        ? "bg-indigo-500/10 border-indigo-500/40"
                        : "bg-white/[0.02] border-white/5 hover:bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-white">{m.name}</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/10 text-slate-400">{m.category}</span>
                    </div>
                    <p className="text-[10px] text-slate-500 line-clamp-2">{m.description}</p>
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleAnalyze}
              disabled={loading || !input || selectedMethodIds.length === 0}
              className="w-full py-4 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-bold transition-all shadow-lg shadow-indigo-500/20 flex items-center justify-center gap-2"
            >
              {loading ? <Zap className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
              <span>{loading ? "正在运行大模型分析..." : "开始自动化因果分析"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Analysis Results */}
      <div className="lg:col-span-8 space-y-6">
        {!result && !loading ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-12 bg-white/[0.01] border-2 border-dashed border-white/[0.05] rounded-[2rem]">
            <Brain className="w-16 h-16 text-slate-800 mb-6" />
            <div className="text-xl font-bold text-slate-500 mb-3">等待输入指令</div>
            <p className="text-sm text-slate-600 max-w-md">
              选择适合的分析方法库，由 AI 自动运用第一性原理、事件链等逻辑进行验证与因果推演。
            </p>
          </div>
        ) : loading ? (
          <div className="h-full flex flex-col items-center justify-center p-12 bg-white/[0.01] border border-white/[0.05] rounded-[2rem]">
            <div className="relative w-20 h-20">
              <div className="absolute inset-0 border-4 border-indigo-500/20 rounded-full" />
              <div className="absolute inset-0 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              <Brain className="absolute inset-0 m-auto w-8 h-8 text-indigo-400" />
            </div>
            <div className="mt-8 text-lg font-bold text-white animate-pulse">正在提取规律并验证因果关系...</div>
            <div className="mt-2 text-xs text-slate-500">正在调用程序化方法库：{selectedMethodIds.length} 个方法运行中</div>
          </div>
        ) : (
          <div className="space-y-6 animate-fade-in">
            {/* Summary Card */}
            <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-8">
              <div className="flex items-center gap-2 mb-4 text-emerald-400">
                <CheckCircle className="w-5 h-5" />
                <span className="text-xs font-black uppercase tracking-widest">分析总结 (Summary)</span>
              </div>
              <h2 className="text-xl font-bold text-white leading-relaxed mb-6">{result?.summary}</h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.04]">
                  <div className="flex items-center gap-2 mb-3 text-indigo-400">
                    <FlaskConical className="w-4 h-4" />
                    <span className="text-[10px] font-bold uppercase">结论 (Conclusion)</span>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{result?.conclusion}</p>
                </div>
                <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.04]">
                  <div className="flex items-center gap-2 mb-3 text-amber-400">
                    <Database className="w-4 h-4" />
                    <span className="text-[10px] font-bold uppercase">反推验证 (Verification)</span>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{result?.verification}</p>
                </div>
              </div>
            </div>

            {/* Causal Chain */}
            <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-8">
              <div className="flex items-center gap-2 mb-8">
                <Zap className="w-5 h-5 text-indigo-400" />
                <h3 className="text-lg font-bold text-white">推演过程 (Causal Chain)</h3>
              </div>

              <div className="relative space-y-8 before:absolute before:left-[19px] before:top-2 before:bottom-2 before:w-0.5 before:bg-white/5">
                {result?.causalChain.map((item, idx) => (
                  <div key={idx} className="relative flex gap-6 pl-12">
                    <div className="absolute left-0 top-0 w-10 h-10 rounded-full bg-[var(--finstar-deep)] border-2 border-indigo-500/30 flex items-center justify-center text-xs font-black text-indigo-400 z-10">
                      {idx + 1}
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-500 uppercase tracking-widest mb-1">{item.step}</div>
                      <div className="text-base font-bold text-white">{item.result}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-amber-500/5 border border-amber-500/10 flex gap-4">
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
              <div className="text-xs text-amber-200/60 leading-relaxed">
                <span className="font-bold text-amber-400 block mb-1">免责声明</span>
                自动化分析仅供参考。建议结合东方财富、同花顺等工具实时查看三市成交额与量能，避免过度交易。
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
