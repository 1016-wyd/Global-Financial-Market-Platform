import { useState, useEffect } from "react"
import { Play, Activity, Clock, Users, ArrowRight, CheckCircle2 } from "lucide-react"

interface Scenario {
  id: string
  title: string
  characters: Array<{
    name: string
    behavior: string
    result: string
  }>
  timeframe: string
  expectedOutcome: string
}

export default function SandboxTab() {
  const [scenarios, setScenarios] = useState<Scenario[]>([])
  const [activeScenario, setActiveScenario] = useState<Scenario | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    fetch("/api/opinion/sandbox")
      .then(res => res.json())
      .then(d => {
        setScenarios(d.scenarios)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  const runSimulation = (scenario: Scenario) => {
    setActiveScenario(scenario)
    setRunning(true)
    setProgress(0)
    
    const interval = setInterval(() => {
      setProgress(prev => {
        if (prev >= 100) {
          clearInterval(interval)
          setRunning(false)
          return 100
        }
        return prev + 5
      })
    }, 100)
  }

  if (loading) return <div className="p-10 text-center text-slate-500">加载沙盒演示中...</div>

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Scenario Selection */}
      <div className="lg:col-span-1 space-y-6">
        <div className="flex items-center gap-2 mb-4">
          <Activity className="w-5 h-5 text-indigo-400" />
          <h3 className="text-lg font-bold text-white">沙盒剧本库</h3>
        </div>
        
        <div className="grid grid-cols-1 gap-4">
          {scenarios.map((scenario) => (
            <button
              key={scenario.id}
              onClick={() => setActiveScenario(scenario)}
              className={`p-4 rounded-2xl border text-left transition-all group ${
                activeScenario?.id === scenario.id
                  ? "bg-indigo-500/10 border-indigo-500/40 shadow-[0_0_24px_rgba(99,102,241,0.15)]"
                  : "bg-[var(--finstar-panel)] border-[color:var(--finstar-border-soft)] hover:bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest ${
                  activeScenario?.id === scenario.id ? "bg-indigo-500 text-white" : "bg-white/10 text-slate-400"
                }`}>
                  {scenario.timeframe}
                </span>
                <Clock className="w-3.5 h-3.5 text-slate-500" />
              </div>
              <div className="text-[14px] font-bold text-white group-hover:text-indigo-200 transition-colors">
                {scenario.title}
              </div>
              <div className="mt-3 flex -space-x-2">
                {scenario.characters.map((c, i) => (
                  <div key={i} className="w-6 h-6 rounded-full bg-slate-800 border-2 border-[var(--finstar-deep)] flex items-center justify-center text-[8px] font-bold text-slate-400">
                    {c.name[0]}
                  </div>
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Simulation Display */}
      <div className="lg:col-span-2 space-y-6">
        {!activeScenario ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-10 bg-white/[0.01] border-2 border-dashed border-white/[0.05] rounded-3xl">
            <Users className="w-12 h-12 text-slate-700 mb-4" />
            <div className="text-lg font-bold text-slate-500 mb-2">选择一个剧本开始演示</div>
            <div className="text-sm text-slate-600 max-w-[320px]">
              模拟不同市场参与者在特定宏观事件下的行为链条，预演可能产生的市场结果。
            </div>
          </div>
        ) : (
          <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl overflow-hidden">
            <div className="p-8 border-b border-white/[0.06] bg-white/[0.01]">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-2xl font-black text-white">{activeScenario.title}</h2>
                <button
                  onClick={() => runSimulation(activeScenario)}
                  disabled={running}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-bold transition-all shadow-[0_8px_24px_rgba(99,102,241,0.3)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {running ? <Activity className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>{running ? "模拟运行中..." : "启动演示"}</span>
                </button>
              </div>
              
              <div className="flex items-center gap-6">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-widest">
                  <Clock className="w-3.5 h-3.5" />
                  <span>预测周期: {activeScenario.timeframe}</span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400 uppercase tracking-widest">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>核心逻辑: 已准备</span>
                </div>
              </div>

              {running && (
                <div className="mt-6 w-full h-1 bg-white/[0.05] rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-500 transition-all duration-100" style={{ width: `${progress}%` }} />
                </div>
              )}
            </div>

            <div className="p-8 space-y-8">
              <div className="grid grid-cols-1 gap-6">
                {activeScenario.characters.map((char, idx) => (
                  <div key={idx} className={`relative flex gap-6 p-6 rounded-2xl border transition-all duration-500 ${
                    running && progress < (idx + 1) * 30 ? "opacity-30 translate-x-4" : "opacity-100 translate-x-0"
                  } bg-white/[0.02] border-white/[0.06]`}>
                    <div className="flex-shrink-0 w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-lg font-black text-indigo-400 shadow-[0_8px_16px_rgba(99,102,241,0.1)]">
                      {char.name[0]}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-sm font-black text-white">{char.name}</span>
                        <ArrowRight className="w-3 h-3 text-slate-600" />
                        <span className="text-xs font-bold text-indigo-400">{char.behavior}</span>
                      </div>
                      <div className="text-sm text-slate-400 leading-relaxed bg-black/20 p-3 rounded-lg border border-white/[0.03]">
                        <span className="text-emerald-400 font-bold mr-2">结果:</span>
                        {char.result}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {(progress === 100 || !running) && (
                <div className="p-6 rounded-2xl bg-gradient-to-br from-indigo-500/10 via-purple-500/10 to-pink-500/10 border border-indigo-500/20 animate-fade-in">
                  <div className="text-xs font-black text-indigo-300 uppercase tracking-[0.2em] mb-3">预期最终结果 (Scenario Outcome)</div>
                  <div className="text-lg font-bold text-white leading-relaxed">
                    {activeScenario.expectedOutcome}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
