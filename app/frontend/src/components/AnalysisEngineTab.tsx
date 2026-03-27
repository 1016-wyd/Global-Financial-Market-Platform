import { useState, useEffect, useRef } from "react"
import { Brain, Zap, CheckCircle, AlertCircle, Database, FlaskConical, Search, Play, Activity, Clock, Users, ArrowRight, CheckCircle2, Type, Link as LinkIcon, FileVideo, FileAudio, Upload, X, Paperclip } from "lucide-react"

// --- Causal Analysis Interfaces ---
interface Method {
  id: string
  name: string
  category: string
  description: string
  steps: string[]
  usage: string
  applicable_scenarios?: string[]
  purpose?: string[]
}

interface AnalysisResult {
  summary: string
  causalChain: Array<{ step: string; result: string }>
  conclusion: string
  verification: string
  methodsUsed?: string[]
  contextUsed?: {
    sources?: string[]
    concepts?: string[]
    indicators?: string[]
    roles?: string[]
  }
  llmEnhanced?: boolean
}

interface CatalogOption {
  id: string
  label: string
  group?: string
  description: string
}

interface CausalCatalog {
  informationSources: CatalogOption[]
  marketConcepts: CatalogOption[]
  technicalIndicators: CatalogOption[]
  participantRoles: CatalogOption[]
}

// --- Sandbox Interfaces ---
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

type InputType = "text" | "link" | "file"

export default function AnalysisEngineTab() {
  const [activeSubTab, setActiveSubTab] = useState<"causal" | "sandbox">("causal")
  
  // Causal State
  const [methods, setMethods] = useState<Method[]>([])
  const [selectedMethodIds, setSelectedMethodIds] = useState<string[]>([])
  const [catalog, setCatalog] = useState<CausalCatalog | null>(null)
  const [selectedSources, setSelectedSources] = useState<string[]>([])
  const [selectedConcepts, setSelectedConcepts] = useState<string[]>(["big_face", "mid_face", "small_face"])
  const [selectedIndicators, setSelectedIndicators] = useState<string[]>(["volume", "turnover_3m", "global_indices"])
  const [selectedRoles, setSelectedRoles] = useState<string[]>(["trader", "value"])
  const [customNotes, setCustomNotes] = useState("大面主导，中面传导，小面执行；验证时优先看量能、三市成交额、全球指数，并结合财报和研报避免游资陷阱。")
  
  // Multi-input states
  const [inputType, setInputType] = useState<InputType>("text")
  const [inputText, setInputText] = useState("")
  const [inputLink, setInputLink] = useState("")
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [loadingCausal, setLoadingCausal] = useState(false)
  const [causalResult, setCausalResult] = useState<AnalysisResult | null>(null)

  // Sandbox State
  const [scenarios, setScenarios] = useState<Scenario[]>([])
  const [activeScenario, setActiveScenario] = useState<Scenario | null>(null)
  const [loadingSandbox, setLoadingSandbox] = useState(true)
  const [runningSandbox, setRunningSandbox] = useState(false)
  const [sandboxProgress, setSandboxProgress] = useState(0)

  useEffect(() => {
    // Load Causal Methods
    fetch("/api/causal/methods")
      .then(res => res.json())
      .then(data => {
        setMethods(Array.isArray(data.methods) ? data.methods : [])
        setCatalog(data.catalog || null)
      })
      .catch(err => console.error("Failed to load causal methods", err))

    // Load Sandbox Scenarios
    fetch("/api/opinion/sandbox")
      .then(res => res.json())
      .then(d => {
        setScenarios(d.scenarios)
        setLoadingSandbox(false)
      })
      .catch(() => setLoadingSandbox(false))
  }, [])

  // Causal Handlers
  const handleToggleMethod = (id: string) => {
    setSelectedMethodIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  const toggleChoice = (value: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter((prev) => prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value])
  }

  const handleAnalyze = async () => {
    let finalInput = ""
    if (inputType === "text") finalInput = inputText
    else if (inputType === "link") finalInput = inputLink
    else if (inputType === "file") finalInput = selectedFile ? `File: ${selectedFile.name}` : ""

    if (!finalInput || selectedMethodIds.length === 0) return
    
    setLoadingCausal(true)
    try {
      const selectedNames = methods
        .filter(m => selectedMethodIds.includes(m.id))
        .map(m => m.id)

      const res = await fetch("/api/causal/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: finalInput,
          inputType,
          selectedMethods: selectedNames,
          analysisContext: {
            informationSources: selectedSources,
            marketConcepts: selectedConcepts,
            technicalIndicators: selectedIndicators,
            participantRoles: selectedRoles,
            customNotes,
          },
        })
      })
      const data = await res.json()
      setCausalResult(data.result)
    } finally {
      setLoadingCausal(false)
    }
  }

  const OptionGroup = ({ title, options, selected, onToggle }: { title: string; options: CatalogOption[]; selected: string[]; onToggle: (id: string) => void }) => (
    <div>
      <label className="block text-xs font-bold text-muted-foreground uppercase mb-3">{title}</label>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = selected.includes(option.id)
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onToggle(option.id)}
              className={`px-3 py-2 rounded-xl border text-left transition-all max-w-full ${
                active
                  ? "bg-indigo-500/10 border-indigo-500/40 text-foreground"
                  : "bg-white/[0.02] border-[color:var(--finstar-border-soft)] text-muted-foreground hover:bg-white/[0.04]"
              }`}
              title={option.description}
            >
              <span className="text-[11px] font-semibold">{option.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setSelectedFile(file)
    }
  }

  // Sandbox Handlers
  const runSimulation = (scenario: Scenario) => {
    setActiveScenario(scenario)
    setRunningSandbox(true)
    setSandboxProgress(0)
    
    const interval = setInterval(() => {
      setSandboxProgress(prev => {
        if (prev >= 100) {
          clearInterval(interval)
          setRunningSandbox(false)
          return 100
        }
        return prev + 5
      })
    }, 100)
  }

  return (
    <div className="space-y-6">
      {/* Sub-tab Navigation */}
      <div className="flex items-center gap-1 bg-[var(--finstar-panel)] p-1 rounded-2xl border border-[color:var(--finstar-border-soft)] w-fit">
        <button
          onClick={() => setActiveSubTab("causal")}
          className={`px-6 py-2 rounded-xl text-xs font-bold transition-all ${
            activeSubTab === "causal" 
              ? "bg-indigo-500 text-white shadow-lg" 
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          因果输入器 (Causal Engine)
        </button>
        <button
          onClick={() => setActiveSubTab("sandbox")}
          className={`px-6 py-2 rounded-xl text-xs font-bold transition-all ${
            activeSubTab === "sandbox" 
              ? "bg-indigo-500 text-white shadow-lg" 
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          沙盒演练 (Sandbox)
        </button>
      </div>

      {activeSubTab === "causal" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-fade-in-up">
          {/* Left Column: Method Selection & Input */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
              <div className="flex items-center gap-2 mb-6">
                <Search className="w-5 h-5 text-indigo-400" />
                <h3 className="text-lg font-bold text-foreground">因果分析配置</h3>
              </div>

              <div className="space-y-6">
                {/* Input Type Selector */}
                <div className="flex items-center gap-2 p-1 bg-muted/30 rounded-xl border border-[color:var(--finstar-border-soft)]">
                  <button
                    onClick={() => setInputType("text")}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-[10px] font-bold transition-all ${inputType === "text" ? "bg-background text-indigo-400 shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    <Type className="w-3 h-3" />
                    文字
                  </button>
                  <button
                    onClick={() => setInputType("link")}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-[10px] font-bold transition-all ${inputType === "link" ? "bg-background text-indigo-400 shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    <LinkIcon className="w-3 h-3" />
                    链接
                  </button>
                  <button
                    onClick={() => setInputType("file")}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-[10px] font-bold transition-all ${inputType === "file" ? "bg-background text-indigo-400 shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    <Paperclip className="w-3 h-3" />
                    音视频
                  </button>
                </div>

                {/* Dynamic Input Area */}
                <div className="min-h-[160px]">
                  {inputType === "text" && (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground uppercase mb-2">输入分析内容</label>
                      <textarea
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        placeholder="例如：2023年某科技股放量大跌，分析其是否为黄金坑..."
                        className="w-full h-32 bg-background/50 border border-[color:var(--finstar-border-soft)] rounded-xl p-4 text-sm text-foreground focus:border-indigo-500 transition-all resize-none outline-none"
                      />
                    </div>
                  )}

                  {inputType === "link" && (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground uppercase mb-2">粘贴文章/新闻链接</label>
                      <div className="relative">
                        <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <input
                          type="url"
                          value={inputLink}
                          onChange={(e) => setInputLink(e.target.value)}
                          placeholder="https://example.com/finance-news..."
                          className="w-full pl-10 pr-4 py-3 bg-background/50 border border-[color:var(--finstar-border-soft)] rounded-xl text-sm text-foreground focus:border-indigo-500 transition-all outline-none"
                        />
                      </div>
                      <p className="mt-2 text-[10px] text-muted-foreground">支持主流财经媒体链接自动抓取内容分析</p>
                    </div>
                  )}

                  {inputType === "file" && (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground uppercase mb-2">上传音频或视频文件</label>
                      <div 
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-32 border-2 border-dashed border-[color:var(--finstar-border-soft)] rounded-xl flex flex-col items-center justify-center gap-2 cursor-pointer hover:bg-muted/10 transition-all"
                      >
                        <input 
                          type="file" 
                          ref={fileInputRef} 
                          onChange={handleFileChange} 
                          className="hidden" 
                          accept="video/*,audio/*"
                        />
                        {selectedFile ? (
                          <div className="flex flex-col items-center p-4">
                            {selectedFile.type.startsWith("video") ? <FileVideo className="w-8 h-8 text-indigo-400" /> : <FileAudio className="w-8 h-8 text-indigo-400" />}
                            <span className="mt-2 text-xs text-foreground font-medium text-center truncate max-w-[200px]">{selectedFile.name}</span>
                            <button 
                              onClick={(e) => { e.stopPropagation(); setSelectedFile(null); }}
                              className="mt-2 text-[10px] text-rose-500 font-bold hover:underline"
                            >
                              移除文件
                            </button>
                          </div>
                        ) : (
                          <>
                            <Upload className="w-8 h-8 text-muted-foreground/40" />
                            <span className="text-xs text-muted-foreground">点击或拖拽上传视频/音频</span>
                            <span className="text-[10px] text-muted-foreground/60">支持 MP4, MP3, WAV 等格式</span>
                          </>
                        )}
                      </div>
                      <p className="mt-2 text-[10px] text-muted-foreground">自动提取语音并进行语义逻辑识别</p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-muted-foreground uppercase mb-3">选择方法库 (多选)</label>
                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-2 scrollbar-hide">
                    {methods.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => handleToggleMethod(m.id)}
                        className={`w-full p-3 rounded-xl border text-left transition-all ${
                          selectedMethodIds.includes(m.id)
                            ? "bg-indigo-500/10 border-indigo-500/40"
                            : "bg-white/[0.02] border-[color:var(--finstar-border-soft)] hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-bold text-foreground">{m.name}</span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">{m.category}</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground line-clamp-2">{m.description}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {catalog && (
                  <>
                    <OptionGroup title="优质信息源" options={catalog.informationSources} selected={selectedSources} onToggle={(id) => toggleChoice(id, setSelectedSources)} />
                    <OptionGroup title="市场结构概念" options={catalog.marketConcepts} selected={selectedConcepts} onToggle={(id) => toggleChoice(id, setSelectedConcepts)} />
                    <OptionGroup title="技术与市场指标" options={catalog.technicalIndicators} selected={selectedIndicators} onToggle={(id) => toggleChoice(id, setSelectedIndicators)} />
                    <OptionGroup title="分析角色视角" options={catalog.participantRoles} selected={selectedRoles} onToggle={(id) => toggleChoice(id, setSelectedRoles)} />
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground uppercase mb-2">补充约束 / 执行偏好</label>
                      <textarea
                        value={customNotes}
                        onChange={(e) => setCustomNotes(e.target.value)}
                        placeholder="例如：优先参考东方财富、巨潮、FOMC；用大面/中面/小面框架分析；验证时优先看量能、三市成交额、全球指数。"
                        className="w-full h-28 bg-background/50 border border-[color:var(--finstar-border-soft)] rounded-xl p-4 text-sm text-foreground focus:border-indigo-500 transition-all resize-none outline-none"
                      />
                    </div>
                  </>
                )}

                <button
                  onClick={handleAnalyze}
                  disabled={loadingCausal || (inputType === "text" && !inputText) || (inputType === "link" && !inputLink) || (inputType === "file" && !selectedFile) || selectedMethodIds.length === 0}
                  className="w-full py-4 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-bold transition-all shadow-lg shadow-indigo-500/20 flex items-center justify-center gap-2"
                >
                  {loadingCausal ? <Zap className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
                  <span>{loadingCausal ? "正在解析内容并推演..." : "启动自动化因果分析"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Analysis Results */}
          <div className="lg:col-span-8 space-y-6">
            {!causalResult && !loadingCausal ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-12 bg-white/[0.01] border-2 border-dashed border-[color:var(--finstar-border-soft)] rounded-[2rem]">
                <Brain className="w-16 h-16 text-muted-foreground/30 mb-6" />
                <div className="text-xl font-bold text-muted-foreground mb-3">等待输入分析指令</div>
                <p className="text-sm text-muted-foreground max-w-md">
                  支持多种输入方式：文字描述、文章链接、或直接上传视频/音频。AI 将自动解析内容并应用所选方法库进行深度推演。
                </p>
              </div>
            ) : loadingCausal ? (
              <div className="h-full flex flex-col items-center justify-center p-12 bg-white/[0.01] border border-[color:var(--finstar-border-soft)] rounded-[2rem]">
                <div className="relative w-20 h-20">
                  <div className="absolute inset-0 border-4 border-indigo-500/20 rounded-full" />
                  <div className="absolute inset-0 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                  <Brain className="absolute inset-0 m-auto w-8 h-8 text-indigo-400" />
                </div>
                <div className="mt-8 text-lg font-bold text-foreground animate-pulse">正在进行多模态内容解析与规律提取...</div>
                <div className="mt-2 text-xs text-muted-foreground">正在运用：{selectedMethodIds.length} 种程序化分析方法</div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-8">
                  <div className="flex items-center gap-2 mb-4 text-emerald-400">
                    <CheckCircle className="w-5 h-5" />
                    <span className="text-xs font-black uppercase tracking-widest">分析总结 (Summary)</span>
                  </div>
                  <h2 className="text-xl font-bold text-foreground leading-relaxed mb-6">{causalResult?.summary}</h2>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="p-5 rounded-2xl bg-muted/30 border border-[color:var(--finstar-border-soft)]">
                      <div className="flex items-center gap-2 mb-3 text-indigo-400">
                        <FlaskConical className="w-4 h-4" />
                        <span className="text-[10px] font-bold uppercase">核心结论 (Conclusion)</span>
                      </div>
                      <p className="text-sm text-foreground leading-relaxed">{causalResult?.conclusion}</p>
                    </div>
                    <div className="p-5 rounded-2xl bg-muted/30 border border-[color:var(--finstar-border-soft)]">
                      <div className="flex items-center gap-2 mb-3 text-amber-400">
                        <Database className="w-4 h-4" />
                        <span className="text-[10px] font-bold uppercase">因果验证 (Verification)</span>
                      </div>
                      <p className="text-sm text-foreground leading-relaxed">{causalResult?.verification}</p>
                    </div>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-2">
                    {(causalResult?.methodsUsed || []).map((item) => (
                      <span key={item} className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                        {item}
                      </span>
                    ))}
                    {causalResult?.llmEnhanced && (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                        大模型增强
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-8">
                  <div className="flex items-center gap-2 mb-8">
                    <Zap className="w-5 h-5 text-indigo-400" />
                    <h3 className="text-lg font-bold text-foreground">推演链条 (Causal Chain)</h3>
                  </div>
                  <div className="relative space-y-8 before:absolute before:left-[19px] before:top-2 before:bottom-2 before:w-0.5 before:bg-indigo-500/10">
                    {causalResult?.causalChain.map((item, idx) => (
                      <div key={idx} className="relative flex gap-6 pl-12">
                        <div className="absolute left-0 top-0 w-10 h-10 rounded-full bg-background border-2 border-indigo-500/30 flex items-center justify-center text-xs font-black text-indigo-400 z-10">
                          {idx + 1}
                        </div>
                        <div>
                          <div className="text-xs font-black text-muted-foreground uppercase tracking-widest mb-1">{item.step}</div>
                          <div className="text-base font-bold text-foreground">{item.result}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-8">
                  <div className="flex items-center gap-2 mb-6">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <h3 className="text-lg font-bold text-foreground">调用上下文 (Execution Context)</h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div className="p-4 rounded-2xl bg-muted/30 border border-[color:var(--finstar-border-soft)]">
                      <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">信息源</div>
                      <div className="text-foreground leading-relaxed">{(causalResult?.contextUsed?.sources || []).join("、") || "未指定"}</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-muted/30 border border-[color:var(--finstar-border-soft)]">
                      <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">市场概念</div>
                      <div className="text-foreground leading-relaxed">{(causalResult?.contextUsed?.concepts || []).join("、") || "未指定"}</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-muted/30 border border-[color:var(--finstar-border-soft)]">
                      <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">技术/市场指标</div>
                      <div className="text-foreground leading-relaxed">{(causalResult?.contextUsed?.indicators || []).join("、") || "未指定"}</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-muted/30 border border-[color:var(--finstar-border-soft)]">
                      <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">角色视角</div>
                      <div className="text-foreground leading-relaxed">{(causalResult?.contextUsed?.roles || []).join("、") || "未指定"}</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 animate-fade-in-up">
          {/* Scenario Selection */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl p-6">
              <div className="flex items-center gap-2 mb-6">
                <Activity className="w-5 h-5 text-indigo-400" />
                <h3 className="text-lg font-bold text-foreground">剧本库</h3>
              </div>
              
              <div className="grid grid-cols-1 gap-4">
                {scenarios.map((scenario) => (
                  <button
                    key={scenario.id}
                    onClick={() => setActiveScenario(scenario)}
                    className={`p-4 rounded-2xl border text-left transition-all group ${
                      activeScenario?.id === scenario.id
                        ? "bg-indigo-500/10 border-indigo-500/40 shadow-lg"
                        : "bg-background/50 border-[color:var(--finstar-border-soft)] hover:bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest ${
                        activeScenario?.id === scenario.id ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground"
                      }`}>
                        {scenario.timeframe}
                      </span>
                      <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                    </div>
                    <div className="text-[14px] font-bold text-foreground group-hover:text-indigo-400 transition-colors">
                      {scenario.title}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Simulation Display */}
          <div className="lg:col-span-2 space-y-6">
            {!activeScenario ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-12 bg-white/[0.01] border-2 border-dashed border-[color:var(--finstar-border-soft)] rounded-[2rem]">
                <Users className="w-12 h-12 text-muted-foreground/30 mb-6" />
                <div className="text-xl font-bold text-muted-foreground mb-3">请选择演练剧本</div>
                <p className="text-sm text-muted-foreground max-w-md">
                  模拟不同市场参与者在特定事件下的博弈逻辑与行为反馈。
                </p>
              </div>
            ) : (
              <div className="bg-[var(--finstar-panel)] border border-[color:var(--finstar-border-soft)] rounded-3xl overflow-hidden">
                <div className="p-8 border-b border-[color:var(--finstar-border-soft)] bg-background/20">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-2xl font-black text-foreground">{activeScenario.title}</h2>
                    <button
                      onClick={() => runSimulation(activeScenario)}
                      disabled={runningSandbox}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-bold transition-all shadow-lg disabled:opacity-50"
                    >
                      {runningSandbox ? <Activity className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                      <span>{runningSandbox ? "模拟中..." : "启动演练"}</span>
                    </button>
                  </div>
                  
                  {runningSandbox && (
                    <div className="mt-6 w-full h-1.5 bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-500 transition-all duration-100" style={{ width: `${sandboxProgress}%` }} />
                    </div>
                  )}
                </div>

                <div className="p-8 space-y-8">
                  {activeScenario.characters.map((char, idx) => (
                    <div key={idx} className={`flex gap-6 p-6 rounded-2xl border transition-all duration-500 ${
                      runningSandbox && sandboxProgress < (idx + 1) * 30 ? "opacity-30 translate-x-4" : "opacity-100 translate-x-0"
                    } bg-muted/10 border-[color:var(--finstar-border-soft)]`}>
                      <div className="flex-shrink-0 w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-lg font-black text-indigo-400">
                        {char.name[0]}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-sm font-black text-foreground">{char.name}</span>
                          <ArrowRight className="w-3 h-3 text-muted-foreground" />
                          <span className="text-xs font-bold text-indigo-400">{char.behavior}</span>
                        </div>
                        <div className="text-sm text-muted-foreground leading-relaxed bg-background/50 p-4 rounded-xl border border-[color:var(--finstar-border-soft)]">
                          <span className="text-emerald-400 font-bold mr-2">演练结果:</span>
                          {char.result}
                        </div>
                      </div>
                    </div>
                  ))}

                  {(sandboxProgress === 100 || !runningSandbox) && (
                    <div className="p-6 rounded-2xl bg-indigo-500/5 border border-indigo-500/20">
                      <div className="text-xs font-black text-indigo-400 uppercase tracking-widest mb-3">预期演练结论 (Expected Outcome)</div>
                      <div className="text-lg font-bold text-foreground leading-relaxed">
                        {activeScenario.expectedOutcome}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
