import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

export type Lang = "zh" | "en"

type Dict = Record<string, string>

const dict: Record<Lang, Dict> = {
  zh: {
    "app.name": "FinStar",
    "app.tagline": "全球金融行情监控平台",
    "app.intro": "星球级市场雷达 · 行情 / 情绪 / 事件 / 因果",
    "tab.market": "实时行情",
    "tab.sentiment": "市场指标",
    "tab.news": "新闻因子",
    "tab.macro": "宏观数据",
    "tab.publichub": "公共数据Hub",
    "tab.analysis": "投研引擎",
    "tab.indicator": "技术指标",
    "tab.corr": "因果推断",
    "tab.strategy": "策略买入",
    "tab.developer": "开发者后台",
    "btn.live": "LIVE",
    "btn.paused": "PAUSED",
    "btn.sync": "同步",
    "auth.login": "登录",
    "auth.register": "注册",
    "auth.logout": "退出",
    "auth.account": "账号",
    "auth.guest": "游客",
    "auth.email": "邮箱",
    "auth.password": "密码",
    "auth.submit": "提交",
    "auth.switchToLogin": "已有账号？去登录",
    "auth.switchToRegister": "没有账号？去注册",
    "auth.error": "操作失败，请重试",
    "lang.zh": "中文",
    "lang.en": "EN",
    "strategy.dailyFactors.title": "每日新因子弹幕",
    "strategy.dailyFactors.desc": "每天自动抽取/生成新的因子提示，用于启发策略组合与因果挖掘。",
    "strategy.blocks.title": "策略积木模块库",
    "strategy.blocks.desc": "点击积木即可添加到当前条件组（更像搭积木一样组装策略）",
    "strategy.blocks.searchPlaceholder": "搜索积木（如 RSI / 均线 / 布林带）",
    "strategy.blocks.currentGroup": "当前组：",
    "strategy.blocks.notFoundTip": "没找到想要的积木？你也可以在下方“条件组”里从完整下拉列表选择。",
    "strategy.backtest.history.title": "历史回测记录（可回看/复盘）",
    "strategy.backtest.history.clear": "清空",
    "strategy.backtest.history.load": "加载",
    "strategy.backtest.history.replay": "复盘",
    "strategy.backtest.history.delete": "删除",
    "strategy.backtest.mode.real": "真实K线逐根回测",
    "strategy.backtest.mode.sim": "模拟回测(用于对比)",
    "causal.persona.personality": "性格",
    "causal.persona.occupation": "职业",
    "causal.persona.role": "角色",
  },
  en: {
    "app.name": "FinStar",
    "app.tagline": "Global Markets Monitor",
    "app.intro": "Planet-grade market radar · Markets / Sentiment / Events / Causality",
    "tab.market": "Markets",
    "tab.sentiment": "Market Signals",
    "tab.news": "News Factors",
    "tab.macro": "Macro Data",
    "tab.publichub": "Public Hub",
    "tab.analysis": "Analysis Engine",
    "tab.indicator": "Indicators",
    "tab.corr": "Causality",
    "tab.strategy": "Strategy",
    "tab.developer": "Developer",
    "btn.live": "LIVE",
    "btn.paused": "PAUSED",
    "btn.sync": "Sync",
    "auth.login": "Sign in",
    "auth.register": "Sign up",
    "auth.logout": "Sign out",
    "auth.account": "Account",
    "auth.guest": "Guest",
    "auth.email": "Email",
    "auth.password": "Password",
    "auth.submit": "Submit",
    "auth.switchToLogin": "Have an account? Sign in",
    "auth.switchToRegister": "New here? Sign up",
    "auth.error": "Request failed. Please try again.",
    "lang.zh": "中文",
    "lang.en": "EN",
    "strategy.dailyFactors.title": "Daily Factor Ticker",
    "strategy.dailyFactors.desc": "Daily factor ideas to inspire strategy composition and causal discovery.",
    "strategy.blocks.title": "Strategy Blocks Library",
    "strategy.blocks.desc": "Click a block to add it to the active group (build strategies like LEGO).",
    "strategy.blocks.searchPlaceholder": "Search blocks (e.g., RSI / MA / Bollinger)",
    "strategy.blocks.currentGroup": "Active group:",
    "strategy.blocks.notFoundTip": "Can't find a block? Use the full dropdowns in “Condition Groups” below.",
    "strategy.backtest.history.title": "Backtest History (Replayable)",
    "strategy.backtest.history.clear": "Clear",
    "strategy.backtest.history.load": "Load",
    "strategy.backtest.history.replay": "Replay",
    "strategy.backtest.history.delete": "Delete",
    "strategy.backtest.mode.real": "Bar-by-bar Backtest (Real Klines)",
    "strategy.backtest.mode.sim": "Simulated Backtest (Comparison)",
    "causal.persona.personality": "Personality",
    "causal.persona.occupation": "Occupation",
    "causal.persona.role": "Role",
    "白": "Light",
    "绿": "Green",
    "自动": "Auto",
    "黑": "Dark",
    "主题": "Theme",
    "关闭桌面通知": "Disable desktop notifications",
    "开启桌面通知": "Enable desktop notifications",
    "跨设备同步配置": "Cross-device sync",
    "变动": "Change",
    "配置同步": "Sync Settings",
    "同步码用于跨设备拉取/推送你的自定义资产列表与信息来源": "Use the sync code to pull/push your custom assets and sources across devices.",
    "当前同步码": "Current sync code",
    "复制": "Copy",
    "切换同步码（在另一台设备输入同一同步码）": "Switch sync code (use the same code on another device)",
    "输入同步码": "Enter sync code",
    "应用": "Apply",
    "从云端拉取": "Pull from cloud",
    "推送到云端": "Push to cloud",
    "同步中...": "Syncing...",
    "已完成": "Done",
    "同步失败（检查后端是否启动）": "Sync failed (check backend)",
    "关闭": "Close",
    "系统正常": "System OK",
    "数据同步中...": "Syncing data...",
    "搜索资产...": "Search assets...",
    "添加资产": "Add Asset",
    "新增分类名称...": "New category name...",
    "确认添加": "Add",
    "输入资产名称": "Enter asset name",
    "添加自定义标的": "Add custom symbol",
    "当前市场结构显示": "Market structure indicates",
    "强劲多头排列": "Strong bullish alignment",
    "震荡回调趋势": "Range pullback trend",
    "基于近期波动率模型（ATR）和买卖盘深度（OBV），": "Based on recent volatility (ATR) and order-flow depth (OBV),",
    "短期核心支撑位在": "Key near-term support is at",
    "上方关键阻力区在": "Key overhead resistance is at",
    "动能指标进入超买区间，建议通过追踪止损锁定利润。": "Momentum is in overbought territory; consider trailing stops to lock in profits.",
    "趋势正在蓄力，建议关注关键点位的放量突破信号。": "Trend is building; watch for a volume-backed breakout at key levels.",
    "当前市场整体呈现": "Overall market shows a",
    "态势": "regime",
    "强势板块集中在": "Strong sectors are concentrated in",
    "弱势板块出现在": "Weak sectors appear in",
    "领涨品种": "Top gainer",
    "领跌品种": "Top loser",
    "全部": "All",
    "加密货币": "Crypto",
    "贵金属": "Precious Metals",
    "能源": "Energy",
    "外汇": "FX",
    "指数": "Indices",
    "大宗商品": "Commodities",
    "农产品": "Agriculture",
    "股票": "Equities",
    "债券": "Bonds",
    "基金/ETF": "Funds/ETF",
    "稀有金属": "Rare Metals",
    "碳排放": "Carbon",
    "利率": "Rates",
    "房地产": "Real Estate",
    "航运": "Shipping",
    "军工": "Defense",
    "半导体": "Semiconductors",
    "电力/公用事业": "Utilities",
    "医疗健康": "Healthcare",
    "消费": "Consumer",
    "汽车": "Autos",
    "科技": "Technology",
    "震荡上行": "Choppy Uptrend",
    "弱势下行": "Weak Downtrend",
    "区间震荡": "Range-bound",
  },
}

type I18nCtx = {
  lang: Lang
  setLang: (l: Lang) => void
  t: (key: string) => string
}

const I18nContext = createContext<I18nCtx | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const v = localStorage.getItem("finstar_lang")
      return v === "en" ? "en" : "zh"
    } catch {
      return "zh"
    }
  })

  const setLang = (l: Lang) => {
    setLangState(l)
    try {
      localStorage.setItem("finstar_lang", l)
    } catch {}
  }

  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN"
  }, [lang])

  const t = useMemo(() => {
    const table = dict[lang]
    return (key: string) => table[key] || dict.zh[key] || key
  }, [lang])

  return createElement(I18nContext.Provider, { value: { lang, setLang, t } }, children)
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error("useI18n must be used within I18nProvider")
  return ctx
}
