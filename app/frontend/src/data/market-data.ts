// ============ Market Assets ============
export interface MarketAsset {
  id?: string
  name: string
  price: number
  change: number
  category: string
  provider?: string
  symbol?: string
  ts?: number
  prevPrice?: number
  sparkline?: number[]
  volume?: number
  high24h?: number
  low24h?: number
  weekChange?: number
  monthChange?: number
  yearChange?: number
  sourceName?: string
  sourceUrl?: string
}

export const defaultAssets: MarketAsset[] = [
  // 加密货币 (Binance)
  { name: "BTC", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "BTCUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { name: "ETH", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "ETHUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { name: "SOL", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "SOLUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { name: "AVAX", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "AVAXUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { name: "DOGE", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "DOGEUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { name: "XRP", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "XRPUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { name: "BNB", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "BNBUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { name: "ADA", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "ADAUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { name: "DOT", price: 0, change: 0, category: "加密货币", provider: "binance", symbol: "DOTUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },

  // 贵金属 (Stooq)
  { name: "黄金", price: 0, change: 0, category: "贵金属", provider: "stooq", symbol: "xauusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "白银", price: 0, change: 0, category: "贵金属", provider: "stooq", symbol: "xagusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "铂金", price: 0, change: 0, category: "贵金属", provider: "stooq", symbol: "xptusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "钯金", price: 0, change: 0, category: "贵金属", provider: "stooq", symbol: "xpdusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "中国黄金", price: 0, change: 0, category: "贵金属", provider: "stooq", symbol: "600489.cn", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "中国白银", price: 0, change: 0, category: "贵金属", provider: "stooq", symbol: "002716.cn", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  // 能源 (Stooq)
  { name: "美原油", price: 0, change: 0, category: "能源", provider: "stooq", symbol: "cl.f", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "布伦特原油", price: 0, change: 0, category: "能源", provider: "stooq", symbol: "brent.f", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "天然气", price: 0, change: 0, category: "能源", provider: "stooq", symbol: "ng.f", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  // 指数 (Stooq)
  { name: "纳斯达克", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "^ndq", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "标普500", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "^spx", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "道琼斯", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "^dji", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "恒生指数", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "^hsi", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "沪深300", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "2846.hk", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "上证综指", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "^shc", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "创业板指", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "399330.cn", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "日经225", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "^nkx", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "德国DAX", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "^dax", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "富时100", price: 0, change: 0, category: "指数", provider: "stooq", symbol: "^ukx", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  // 外汇 (Stooq)
  { name: "美元指数", price: 0, change: 0, category: "外汇", provider: "stooq", symbol: "dx.f", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "欧元美元", price: 0, change: 0, category: "外汇", provider: "stooq", symbol: "eurusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "英镑美元", price: 0, change: 0, category: "外汇", provider: "stooq", symbol: "gbpusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "美元日元", price: 0, change: 0, category: "外汇", provider: "stooq", symbol: "usdjpy", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "离岸人民币", price: 0, change: 0, category: "外汇", provider: "stooq", symbol: "usdcny", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  // 基金/ETF (Stooq)
  { name: "GLD黄金ETF", price: 0, change: 0, category: "基金/ETF", provider: "stooq", symbol: "gld.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "SLV白银ETF", price: 0, change: 0, category: "基金/ETF", provider: "stooq", symbol: "slv.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "IWM罗素ETF", price: 0, change: 0, category: "基金/ETF", provider: "stooq", symbol: "iwm.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "EEM新兴ETF", price: 0, change: 0, category: "基金/ETF", provider: "stooq", symbol: "eem.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  // 股票 (Stooq)
  { name: "AAPL", price: 0, change: 0, category: "股票", provider: "stooq", symbol: "aapl.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "MSFT", price: 0, change: 0, category: "股票", provider: "stooq", symbol: "msft.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "NVDA", price: 0, change: 0, category: "股票", provider: "stooq", symbol: "nvda.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "TSLA", price: 0, change: 0, category: "股票", provider: "stooq", symbol: "tsla.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "AMZN", price: 0, change: 0, category: "股票", provider: "stooq", symbol: "amzn.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "GOOGL", price: 0, change: 0, category: "股票", provider: "stooq", symbol: "googl.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { name: "META", price: 0, change: 0, category: "股票", provider: "stooq", symbol: "meta.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
]

export const categories = [
  "全部", "加密货币", "贵金属", "能源", "外汇", "指数", "大宗商品",
  "农产品", "股票", "债券", "基金/ETF", "稀有金属", "碳排放",
  "利率", "房地产", "航运", "军工", "半导体", "电力/公用事业", "医疗健康", "消费", "汽车", "科技",
]

// Sub-categories for custom menu
export const subCategories: Record<string, string[]> = {
  "加密货币": ["主流币", "DeFi", "Layer1", "Layer2", "Meme币"],
  "贵金属": ["黄金", "白银", "铂族金属"],
  "能源": ["原油", "天然气", "煤炭", "新能源"],
  "外汇": ["美元对", "交叉盘", "新兴市场"],
  "指数": ["美股指数", "亚太指数", "欧洲指数", "A股指数"],
  "大宗商品": ["有色金属", "黑色系", "化工"],
  "农产品": ["谷物", "软商品", "油脂"],
  "股票": ["美股科技", "美股消费", "A股蓝筹", "港股"],
  "债券": ["美国国债", "中国国债", "欧洲国债"],
  "基金/ETF": ["指数ETF", "商品ETF", "加密ETF"],
  "稀有金属": ["锂", "钴", "稀土"],
  "碳排放": ["欧盟碳市场", "中国碳市场"],
  "利率": ["美债收益率", "利率期货", "政策利率"],
  "房地产": ["美国REITs", "中国地产", "全球REITs"],
  "航运": ["BDI干散货", "集运指数", "油运"],
  "军工": ["美军工", "中国军工"],
  "半导体": ["美半导体", "A股半导体"],
  "电力/公用事业": ["美公用事业", "电力现货", "电价/煤电"],
  "医疗健康": ["美医疗", "A股医药", "生物科技"],
  "消费": ["美消费", "A股消费", "必选消费"],
  "汽车": ["新能源车", "传统车企", "自动驾驶"],
  "科技": ["AI", "云计算", "网络安全"],
}

// Quick-add templates by sub-category
export const quickAddTemplates: Record<string, { name: string; price: number; category: string; provider?: string; symbol?: string }[]> = {
  "主流币": [
    { name: "BTC", price: 68500, category: "加密货币", provider: "binance", symbol: "BTCUSDT" },
    { name: "ETH", price: 3450, category: "加密货币", provider: "binance", symbol: "ETHUSDT" },
    { name: "SOL", price: 145, category: "加密货币", provider: "binance", symbol: "SOLUSDT" },
  ],
  "黄金": [
    { name: "黄金", price: 2350, category: "贵金属", provider: "stooq", symbol: "xauusd" },
    { name: "中国黄金", price: 550, category: "贵金属", provider: "stooq", symbol: "600489.cn" },
    { name: "GLD黄金ETF", price: 225, category: "基金/ETF", provider: "stooq", symbol: "gld.us" },
  ],
  "白银": [
    { name: "白银", price: 28.5, category: "贵金属", provider: "stooq", symbol: "xagusd" },
    { name: "中国白银", price: 7.2, category: "贵金属", provider: "stooq", symbol: "002716.cn" },
    { name: "SLV白银ETF", price: 26, category: "基金/ETF", provider: "stooq", symbol: "slv.us" },
  ],
  "原油": [
    { name: "美原油", price: 80.5, category: "能源", provider: "stooq", symbol: "cl.f" },
    { name: "布伦特原油", price: 84.2, category: "能源", provider: "stooq", symbol: "brent.f" },
  ],
  "美股指数": [
    { name: "纳斯达克", price: 18200, category: "指数", provider: "stooq", symbol: "^ndq" },
    { name: "标普500", price: 5200, category: "指数", provider: "stooq", symbol: "^spx" },
    { name: "道琼斯", price: 39000, category: "指数", provider: "stooq", symbol: "^dji" },
  ],
  "美股科技": [
    { name: "AAPL", price: 190, category: "股票", provider: "stooq", symbol: "aapl.us" },
    { name: "MSFT", price: 420, category: "股票", provider: "stooq", symbol: "msft.us" },
    { name: "NVDA", price: 900, category: "股票", provider: "stooq", symbol: "nvda.us" },
    { name: "TSLA", price: 180, category: "股票", provider: "stooq", symbol: "tsla.us" },
  ],
  "半导体": [
    { name: "SOXX半导体ETF", price: 225.0, category: "基金/ETF", provider: "stooq", symbol: "soxx.us" },
    { name: "AMD", price: 165.0, category: "股票", provider: "stooq", symbol: "amd.us" },
    { name: "ASML", price: 910.0, category: "股票", provider: "stooq", symbol: "asml.us" },
  ],
}

// ============ Real-time Price Simulation ============
export function simulatePriceUpdate(assets: MarketAsset[]): MarketAsset[] {
  return assets
}

// ============ Abnormal Alerts ============
export interface AbnormalAlert {
  id: string
  type: string
  name: string
  change: string
  desc: string
  severity: "high" | "medium" | "low"
  timestamp: number
  isNew?: boolean
  alertCategory?: string
}

export const alertCategories = [
  { value: "all", label: "全部" },
  { value: "price", label: "价格异动" },
  { value: "volume", label: "成交量" },
  { value: "margin", label: "保证金/杠杆" },
  { value: "funding", label: "资金费率" },
  { value: "whale", label: "巨鲸动向" },
  { value: "liquidation", label: "爆仓清算" },
  { value: "openinterest", label: "持仓量" },
  { value: "onchain", label: "链上数据" },
  { value: "macro", label: "宏观事件" },
  { value: "supply", label: "供需变化" },
]

export const defaultAlerts: AbnormalAlert[] = []

export function generateAlertFromPriceChange(asset: MarketAsset, prevPrice: number): AbnormalAlert | null {
  const pctChange = ((asset.price - prevPrice) / prevPrice) * 100
  const absPct = Math.abs(pctChange)

  if (absPct < 0.3) return null

  let type: string
  let severity: "high" | "medium" | "low"
  let desc: string

  if (absPct > 1.5) {
    type = pctChange > 0 ? "暴涨预警" : "暴跌预警"
    severity = "high"
    desc = pctChange > 0
      ? `短时涨幅${absPct.toFixed(2)}%，巨量资金涌入，注意追高风险`
      : `短时跌幅${absPct.toFixed(2)}%，恐慌抛售加剧，注意止损`
  } else if (absPct > 0.8) {
    type = "异动预警"
    severity = "medium"
    desc = pctChange > 0
      ? `价格快速拉升${absPct.toFixed(2)}%，成交量显著放大`
      : `价格急速下挫${absPct.toFixed(2)}%，空头力量增强`
  } else {
    type = "波动预警"
    severity = "low"
    desc = `价格波动${absPct.toFixed(2)}%，短期方向待确认`
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    name: asset.name,
    change: `${pctChange >= 0 ? "+" : ""}${pctChange.toFixed(2)}%`,
    desc,
    severity,
    timestamp: Date.now(),
    isNew: true,
  }
}

// ============ Desktop Notification ============
export async function requestNotificationPermission(): Promise<boolean> {
  if (!("Notification" in window)) return false
  if (Notification.permission === "granted") return true
  if (Notification.permission === "denied") return false
  const result = await Notification.requestPermission()
  return result === "granted"
}

export function sendDesktopNotification(title: string, body: string, icon?: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return
  try {
    new Notification(title, {
      body,
      icon: icon || "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🚨</text></svg>",
      badge: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📊</text></svg>",
      silent: false,
    })
  } catch {
    // Notification not supported in this context
  }
}

// ============ News ============
export interface NewsItem {
  rank: number
  title: string
  time: string
  src: string
  link?: string
  tag: string
  categories: string[]
  weight: number
  region?: string
  impact?: "极高" | "高" | "中" | "低"
  affectedAssets?: string[]
  factorType?: string
}

export const newsTagFilters = [
  { value: "all", label: "全部" },
  { value: "热门", label: "🔥 热门" },
  { value: "宏观", label: "🏛️ 宏观" },
  { value: "加息", label: "📈 加息动态" },
  { value: "机构", label: "🏢 投资机构" },
  { value: "游资", label: "🚩 游资动向" },
  { value: "人物发言", label: "🗣️ 名人言论" },
  { value: "大面", label: "🍱 市场大面" },
  { value: "黄金坑", label: "�️ 黄金坑" },
  { value: "链闻", label: "⛓️ 链上" },
  { value: "商品", label: "�️ 商品" },
  { value: "外汇", label: "💒 外汇" },
  { value: "政策", label: "📜 政策" },
  { value: "央行", label: "🏦 央行" },
]

export const newsRegionFilters = ["全球", "美国", "中国", "东方财富", "同花顺", "开盘啦", "华尔街见闻", "金十数据"]

export const hotNews: NewsItem[] = []

export const latestNews: any[] = []

export const newsCategories = ["BTC", "ETH", "SOL", "DOGE", "黄金", "白银", "美原油", "纳斯达克", "标普500", "美元指数", "欧元美元", "铜", "美元日元", "天然气"]

export const signalMessages: string[] = []

// ============ Technical Indicators ============
export interface TechIndicator {
  name: string
  signal: "买入" | "卖出" | "中性" | "偏多" | "偏空"
  value: number
  desc: string
  category: string
  correlation: number // -1 to 1, correlation with price movement
  timeframe: string
}

export interface IndicatorGuide {
  name: string
  meaning: string
  usage: string
  keySignals: string[]
}

export const indicatorGuides: Record<string, IndicatorGuide> = {
  "MACD": {
    name: "MACD",
    meaning: "趋势与动能的综合指标，常用于判断趋势方向、动能强弱与转折。",
    usage: "关注 DIF/DEA 金叉死叉、柱状体由负转正/由正转负，以及与价格的背离；震荡市容易假信号，配合趋势过滤。",
    keySignals: ["金叉偏多", "死叉偏空", "柱体放大=动能增强", "顶背离/底背离提示转折风险"],
  },
  "MA均线系统": {
    name: "MA均线系统",
    meaning: "用不同周期均线表示成本与趋势方向，适合趋势跟随与支撑阻力判断。",
    usage: "多头排列（短期>中期>长期）偏多；空头排列偏空；回踩均线企稳常视为二次入场；跌破关键均线需谨慎。",
    keySignals: ["多头排列", "空头排列", "均线回踩/跌破", "均线粘合后放量突破"],
  },
  "EMA指数均线": {
    name: "EMA指数均线",
    meaning: "对最新价格更敏感的均线系统，适合捕捉趋势变化。",
    usage: "短期 EMA 上穿长期 EMA 偏多；下穿偏空；与 MA 结合用于过滤噪声。",
    keySignals: ["EMA 交叉", "EMA 斜率变化", "EMA 回踩确认"],
  },
  "RSI相对强弱": {
    name: "RSI相对强弱",
    meaning: "衡量涨跌强弱与速度，常用于识别超买超卖与背离。",
    usage: "70上方常视为超买、30下方超卖；趋势强时 RSI 可长期高位/低位钝化；背离更值得关注。",
    keySignals: ["超买/超卖", "RSI 钝化", "RSI 背离", "中轴50上/下偏强/偏弱"],
  },
  "布林带": {
    name: "布林带",
    meaning: "以均线为中轨，标准差为上下轨的波动通道，用于判断波动与突破。",
    usage: "带宽收窄后常伴随变盘；放量突破上轨偏强；触及下轨反弹需看量能与趋势。",
    keySignals: ["带宽收窄=变盘前兆", "上轨突破", "下轨反弹", "中轨得失决定强弱"],
  },
  "KDJ随机指标": {
    name: "KDJ随机指标",
    meaning: "短周期动量指标，适合短线拐点与超买超卖判断。",
    usage: "金叉偏多、死叉偏空；高位容易钝化；与趋势指标配合避免反复打脸。",
    keySignals: ["金叉/死叉", "J 过热/过冷", "高位钝化/低位钝化"],
  },
  "成交量分析": {
    name: "成交量分析",
    meaning: "量是价的确认信号，放量常代表资金参与度提升。",
    usage: "放量突破更可信；缩量上涨可能乏力；放量下跌代表抛压释放或趋势转弱。",
    keySignals: ["放量突破确认", "缩量整理", "放量下跌风险", "量价背离"],
  },
}

export interface IndicatorComboElement {
  name: string
  description: string
  components: string[]
  typicalInterpretation: string
}

export const indicatorComboElements: IndicatorComboElement[] = [
  { name: "MACD金叉 + RSI超卖回升", description: "动能转强叠加超卖修复，常见于阶段性反弹起点。", components: ["MACD", "RSI"], typicalInterpretation: "短线买入信号更强，优先关注支撑位与放量确认。" },
  { name: "均线多头排列 + 布林带开口", description: "趋势向上且波动扩张，常见于趋势加速段。", components: ["MA", "布林带"], typicalInterpretation: "趋势跟随更优，回踩中轨/均线可作为加仓观察点。" },
  { name: "价格创新高但RSI走低（顶背离）", description: "上涨动能衰减，常提示回撤/趋势切换风险。", components: ["RSI"], typicalInterpretation: "减少追高，等待结构确认或止盈保护。" },
  { name: "放量突破关键阻力 + 回踩不破", description: "突破有效性确认，适合作为“二次买点”。", components: ["成交量", "支撑阻力"], typicalInterpretation: "回踩企稳是更稳健的入场方式。" },
]

export interface IndicatorTerm {
  term: string
  meaning: string
  usage: string
}

export const indicatorTerms: IndicatorTerm[] = [
  { term: "背离（顶背离/底背离）", meaning: "价格与指标走势不一致，提示动能衰减与转折风险。", usage: "顶背离常提示回撤风险；底背离常提示反弹机会；需结合结构与量能确认。" },
  { term: "金叉/死叉", meaning: "短周期线向上/向下穿越长周期线的交叉信号。", usage: "趋势市更可靠；震荡市易假信号，配合趋势过滤与止损。" },
  { term: "超买/超卖", meaning: "价格短期过热/过冷的状态，并不等于立刻反转。", usage: "强趋势中可能钝化；更适合作为风控与分批策略参考。" },
  { term: "多头排列/空头排列", meaning: "均线由短到长依次向上/向下排列，代表趋势方向与强弱。", usage: "多头排列以回踩为机会；空头排列以反弹为风险管理或做空信号。" },
  { term: "放量突破/缩量回调", meaning: "资金参与度变化会显著影响突破有效性。", usage: "突破看量能，回调看承接；放量突破后缩量回踩更健康。" },
]

export const indicatorNewElements: string[] = [
  ...indicatorComboElements.map((x) => `指标组合：${x.name}`),
  ...indicatorTerms.map((x) => `术语：${x.term}`),
]

export const indicatorCategories = [
  { value: "all", label: "全部指标" },
  { value: "trend", label: "趋势类" },
  { value: "momentum", label: "动量类" },
  { value: "volume", label: "量能类" },
  { value: "volatility", label: "波动类" },
  { value: "support", label: "支撑阻力" },
  { value: "pattern", label: "形态识别" },
  { value: "composite", label: "综合评分" },
]

export function getIndicators(symbol: string = "BTC"): TechIndicator[] {
  const seed = symbol.charCodeAt(0) % 10
  const r = (base: number, range: number) => base + Math.floor(Math.random() * range) + (seed % 5)
  const sig = (v: number): TechIndicator["signal"] => v > 75 ? "买入" : v > 60 ? "偏多" : v > 45 ? "中性" : v > 30 ? "偏空" : "卖出"
  const corr = (v: number) => +((v - 50) / 50 * 0.95 + (Math.random() - 0.5) * 0.1).toFixed(2)

  const indicators: TechIndicator[] = [
    // 趋势类
    { name: "MACD", signal: sig(r(70, 20)), value: r(70, 20), desc: `DIF: ${(Math.random() * 200 - 50).toFixed(1)}, DEA: ${(Math.random() * 150 - 40).toFixed(1)}, 柱状: ${(Math.random() * 100 - 20).toFixed(1)}`, category: "trend", correlation: corr(r(70, 20)), timeframe: "日线" },
    { name: "MA均线系统", signal: sig(r(68, 18)), value: r(68, 18), desc: `MA5>${symbol === "BTC" ? "72,100" : "2,380"} MA10>${symbol === "BTC" ? "71,500" : "2,365"} MA20>${symbol === "BTC" ? "70,800" : "2,348"}，多头排列`, category: "trend", correlation: corr(r(68, 18)), timeframe: "日线" },
    { name: "EMA指数均线", signal: sig(r(65, 20)), value: r(65, 20), desc: `EMA12/26交叉确认，短期均线上穿长期均线`, category: "trend", correlation: corr(r(65, 20)), timeframe: "4小时" },
    { name: "ADX趋势强度", signal: sig(r(55, 25)), value: r(55, 25), desc: `ADX=${r(20, 30)}，${r(20, 30) > 25 ? "趋势明确" : "震荡行情"}，+DI=${r(15, 25)} -DI=${r(10, 20)}`, category: "trend", correlation: corr(r(55, 25)), timeframe: "日线" },
    { name: "抛物线SAR", signal: sig(r(60, 22)), value: r(60, 22), desc: `SAR点位于K线${r(60, 22) > 55 ? "下方，多头趋势" : "上方，空头趋势"}`, category: "trend", correlation: corr(r(60, 22)), timeframe: "日线" },
    { name: "一目均衡表", signal: sig(r(58, 22)), value: r(58, 22), desc: `转换线${r(58, 22) > 55 ? "上穿" : "下穿"}基准线，云层${r(58, 22) > 60 ? "看涨" : "中性"}`, category: "trend", correlation: corr(r(58, 22)), timeframe: "周线" },
    // 动量类
    { name: "RSI相对强弱", signal: sig(r(52, 20)), value: r(52, 20), desc: `RSI(14)=${r(35, 40)}，${r(35, 40) > 70 ? "超买区域" : r(35, 40) < 30 ? "超卖区域" : "中性区间"}`, category: "momentum", correlation: corr(r(52, 20)), timeframe: "日线" },
    { name: "KDJ随机指标", signal: sig(r(64, 20)), value: r(64, 20), desc: `K=${r(40, 45)}, D=${r(35, 40)}, J=${r(45, 50)}，${r(64, 20) > 60 ? "金叉看多" : "死叉看空"}`, category: "momentum", correlation: corr(r(64, 20)), timeframe: "日线" },
    { name: "CCI顺势指标", signal: sig(r(56, 22)), value: r(56, 22), desc: `CCI=${r(-50, 250)}，${r(-50, 250) > 100 ? "超买强势" : r(-50, 250) < -100 ? "超卖反弹" : "正常波动"}`, category: "momentum", correlation: corr(r(56, 22)), timeframe: "4小时" },
    { name: "威廉%R", signal: sig(r(54, 20)), value: r(54, 20), desc: `W%R=${-r(10, 80)}，${r(10, 80) > 80 ? "超卖区域" : r(10, 80) < 20 ? "超买区域" : "中间区域"}`, category: "momentum", correlation: corr(r(54, 20)), timeframe: "日线" },
    { name: "动量指标MOM", signal: sig(r(58, 18)), value: r(58, 18), desc: `10日动量=${(Math.random() * 8 - 2).toFixed(2)}%，动量${r(58, 18) > 55 ? "向上加速" : "减弱"}`, category: "momentum", correlation: corr(r(58, 18)), timeframe: "日线" },
    { name: "ROC变动率", signal: sig(r(55, 20)), value: r(55, 20), desc: `12日ROC=${(Math.random() * 10 - 3).toFixed(2)}%，价格变动速率${r(55, 20) > 55 ? "加快" : "放缓"}`, category: "momentum", correlation: corr(r(55, 20)), timeframe: "日线" },
    // 量能类
    { name: "成交量分析", signal: sig(r(60, 18)), value: r(60, 18), desc: `当前量能为20日均量的${(0.8 + Math.random() * 1.5).toFixed(1)}倍，${r(60, 18) > 60 ? "放量上攻" : "缩量整理"}`, category: "volume", correlation: corr(r(60, 18)), timeframe: "日线" },
    { name: "OBV能量潮", signal: sig(r(62, 18)), value: r(62, 18), desc: `OBV持续${r(62, 18) > 55 ? "上升，资金净流入" : "下降，资金净流出"}`, category: "volume", correlation: corr(r(62, 18)), timeframe: "日线" },
    { name: "VWAP成交量加权", signal: sig(r(58, 20)), value: r(58, 20), desc: `价格${r(58, 20) > 55 ? "位于VWAP上方，多头占优" : "位于VWAP下方，空头占优"}`, category: "volume", correlation: corr(r(58, 20)), timeframe: "日内" },
    { name: "资金流量MFI", signal: sig(r(55, 22)), value: r(55, 22), desc: `MFI=${r(30, 50)}，${r(30, 50) > 80 ? "资金过热" : r(30, 50) < 20 ? "资金枯竭" : "资金流正常"}`, category: "volume", correlation: corr(r(55, 22)), timeframe: "日线" },
    { name: "A/D累积派发", signal: sig(r(56, 20)), value: r(56, 20), desc: `累积派发线${r(56, 20) > 55 ? "上升，买盘主导" : "下降，卖盘主导"}`, category: "volume", correlation: corr(r(56, 20)), timeframe: "日线" },
    // 波动类
    { name: "布林带", signal: sig(r(66, 18)), value: r(66, 18), desc: `价格触及${r(66, 18) > 65 ? "下轨反弹" : r(66, 18) < 45 ? "上轨回落" : "中轨附近"}，带宽${(Math.random() * 5 + 2).toFixed(1)}%`, category: "volatility", correlation: corr(r(66, 18)), timeframe: "日线" },
    { name: "ATR真实波幅", signal: sig(r(50, 20)), value: r(50, 20), desc: `ATR(14)=${(Math.random() * 500 + 100).toFixed(0)}，波动率${r(50, 20) > 55 ? "扩大，趋势行情" : "收窄，即将变盘"}`, category: "volatility", correlation: corr(r(50, 20)), timeframe: "日线" },
    { name: "肯特纳通道", signal: sig(r(58, 18)), value: r(58, 18), desc: `价格${r(58, 18) > 60 ? "突破上轨，强势" : r(58, 18) < 40 ? "跌破下轨，弱势" : "通道内运行"}`, category: "volatility", correlation: corr(r(58, 18)), timeframe: "日线" },
    { name: "历史波动率HV", signal: sig(r(50, 18)), value: r(50, 18), desc: `30日HV=${(Math.random() * 40 + 15).toFixed(1)}%，${r(50, 18) > 55 ? "波动加剧" : "波动平稳"}`, category: "volatility", correlation: corr(r(50, 18)), timeframe: "日线" },
    // 支撑阻力
    { name: "斐波那契回撤", signal: sig(r(62, 18)), value: r(62, 18), desc: `关键支撑0.618位，阻力0.382位，当前${r(62, 18) > 55 ? "突破0.5分界" : "回测0.618支撑"}`, category: "support", correlation: corr(r(62, 18)), timeframe: "日线" },
    { name: "枢轴点Pivot", signal: sig(r(58, 20)), value: r(58, 20), desc: `PP=${symbol === "BTC" ? "72,200" : "2,375"}，R1/R2阻力位，S1/S2支撑位`, category: "support", correlation: corr(r(58, 20)), timeframe: "日线" },
    { name: "成交密集区", signal: sig(r(60, 18)), value: r(60, 18), desc: `主要筹码密集区${symbol === "BTC" ? "$70,000-$72,500" : "$2,350-$2,390"}，${r(60, 18) > 55 ? "支撑有效" : "面临压力"}`, category: "support", correlation: corr(r(60, 18)), timeframe: "日线" },
    // 形态识别
    { name: "K线形态", signal: sig(r(60, 22)), value: r(60, 22), desc: `识别到${r(60, 22) > 65 ? "看涨吞没/锤子线" : r(60, 22) < 45 ? "看跌吞没/射击之星" : "十字星/纺锤线"}`, category: "pattern", correlation: corr(r(60, 22)), timeframe: "日线" },
    { name: "头肩形态", signal: sig(r(52, 22)), value: r(52, 22), desc: `${r(52, 22) > 55 ? "头肩底形态形成中，颈线位待突破" : "暂无明确头肩形态"}`, category: "pattern", correlation: corr(r(52, 22)), timeframe: "周线" },
    { name: "三角形收敛", signal: sig(r(55, 20)), value: r(55, 20), desc: `${r(55, 20) > 55 ? "上升三角形，倾向向上突破" : "对称三角形，方向待定"}`, category: "pattern", correlation: corr(r(55, 20)), timeframe: "4小时" },
    // 综合评分
    { name: "多空力量对比", signal: sig(r(60, 20)), value: r(60, 20), desc: `多头力量${r(55, 30)}% vs 空头力量${100 - r(55, 30)}%，${r(60, 20) > 55 ? "多头占优" : "空头占优"}`, category: "composite", correlation: corr(r(60, 20)), timeframe: "综合" },
    { name: "技术面综合评分", signal: sig(r(62, 18)), value: r(62, 18), desc: `综合30项指标，买入信号${Math.floor(r(62, 18) / 10)}个，卖出信号${Math.floor((100 - r(62, 18)) / 15)}个`, category: "composite", correlation: corr(r(62, 18)), timeframe: "综合" },
  ]

  return indicators.map((ind) => ({
    ...ind,
    signal: sig(ind.value),
    correlation: Math.max(-1, Math.min(1, ind.correlation)),
  }))
}

export const indicatorSymbols = [
  { value: "BTC", label: "BTC 比特币" },
  { value: "ETH", label: "ETH 以太坊" },
  { value: "SOL", label: "SOL" },
  { value: "AVAX", label: "AVAX" },
  { value: "DOGE", label: "DOGE" },
  { value: "XRP", label: "XRP" },
  { value: "BNB", label: "BNB" },
  { value: "ADA", label: "ADA" },
  { value: "DOT", label: "DOT" },
  { value: "黄金", label: "黄金" },
  { value: "白银", label: "白银" },
  { value: "铂金", label: "铂金" },
  { value: "钯金", label: "钯金" },
  { value: "中国黄金", label: "中国黄金" },
  { value: "中国白银", label: "中国白银" },
  { value: "美原油", label: "美原油" },
  { value: "布伦特原油", label: "布伦特原油" },
  { value: "天然气", label: "天然气" },
  { value: "纳斯达克", label: "纳斯达克" },
  { value: "标普500", label: "标普500" },
  { value: "道琼斯", label: "道琼斯" },
  { value: "恒生指数", label: "恒生指数" },
  { value: "沪深300", label: "沪深300" },
  { value: "上证综指", label: "上证综指" },
  { value: "创业板指", label: "创业板指" },
  { value: "日经225", label: "日经225" },
  { value: "德国DAX", label: "德国DAX" },
  { value: "富时100", label: "富时100" },
  { value: "美元指数", label: "美元指数" },
  { value: "欧元美元", label: "欧元美元" },
  { value: "英镑美元", label: "英镑美元" },
  { value: "美元日元", label: "美元日元" },
  { value: "离岸人民币", label: "离岸人民币" },
  { value: "AAPL", label: "苹果AAPL" },
  { value: "MSFT", label: "微软MSFT" },
  { value: "NVDA", label: "英伟达NVDA" },
  { value: "TSLA", label: "特斯拉TSLA" },
  { value: "AMZN", label: "亚马逊AMZN" },
  { value: "GOOGL", label: "谷歌GOOGL" },
  { value: "META", label: "META" },
]

// K-line simulation data for indicator overlay
export interface KlineBar {
  time: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export function generateKlineData(symbol: string, count: number = 60): KlineBar[] {
  const basePrices: Record<string, number> = {
    BTC: 72000, ETH: 3800, SOL: 138, DOGE: 0.128, XRP: 0.62, BNB: 598,
    "黄金": 2385, "白银": 27.5, "铂金": 952, "美原油": 79.6, "天然气": 2.18,
    "纳斯达克": 18482, "标普500": 5168, "道琼斯": 38420, "恒生指数": 17280,
    "日经225": 39250, "美元指数": 104.8, "欧元美元": 1.086, "美元日元": 150.4,
    "铜": 3.88, "铁矿石": 118.5, "大豆": 1184, "英伟达NVDA": 875,
    "特斯拉TSLA": 172, "苹果AAPL": 178,
  }
  const base = basePrices[symbol] || 100
  const bars: KlineBar[] = []
  let price = base * (0.95 + Math.random() * 0.05)

  for (let i = count; i >= 0; i--) {
    const date = new Date()
    date.setDate(date.getDate() - i)
    const volatility = base * 0.015
    const open = price
    const change1 = (Math.random() - 0.45) * volatility
    const change2 = (Math.random() - 0.45) * volatility
    const close = open + change1
    const high = Math.max(open, close) + Math.abs(change2) * 0.5
    const low = Math.min(open, close) - Math.abs(change2) * 0.5
    const volume = Math.floor(50000 + Math.random() * 200000)

    bars.push({
      time: `${date.getMonth() + 1}/${date.getDate()}`,
      open: +open.toFixed(2),
      high: +high.toFixed(2),
      low: +low.toFixed(2),
      close: +close.toFixed(2),
      volume,
    })
    price = close
  }
  return bars
}

// ============ Causal Logic ============
export interface CausalItem {
  cause: string
  logic: string
  effect: string
  verified?: boolean
  result?: {
    conf: number
    logicScore: number
    historyWin: number
    verdict: string
    persona?: string
    evidenceUsed?: string[]
  }
}

export const defaultCausals: CausalItem[] = []

// ============ Correlation ============
export const correlationData = [
  { a: "黄金", b: "美元指数", val: -0.82, text: "高度负相关" },
  { a: "BTC", b: "纳斯达克", val: 0.71, text: "高度正相关" },
  { a: "原油", b: "黄金", val: 0.44, text: "中度正相关" },
  { a: "美元指数", b: "美股", val: -0.51, text: "中度负相关" },
  { a: "BTC", b: "黄金", val: 0.63, text: "高度正相关" },
  { a: "ETH", b: "BTC", val: 0.91, text: "极高正相关" },
  { a: "原油", b: "美元指数", val: -0.38, text: "中度负相关" },
]

// ============ Sentiment & Market Behavior (市场情绪与交易行为) ============
export interface SentimentData {
  key: string
  label: string
  value: number
  tip: string
}

export function getSentimentData(): SentimentData[] {
  return [
    { key: "total", label: "全市场总情绪", value: 50, tip: "等待数据同步" },
    { key: "media", label: "全网舆论", value: 50, tip: "等待数据同步" },
    { key: "user", label: "用户评价", value: 50, tip: "等待数据同步" },
    { key: "inst", label: "机构观点", value: 50, tip: "等待数据同步" },
  ]
}

export function getCategorySentiment(): SentimentData[] {
  return [
    { key: "gold", label: "黄金 & 贵金属", value: 50, tip: "等待数据同步" },
    { key: "us", label: "美股市场", value: 50, tip: "等待数据同步" },
    { key: "crypto", label: "加密货币", value: 50, tip: "等待数据同步" },
    { key: "dxy", label: "美元指数", value: 50, tip: "等待数据同步" },
    { key: "oil", label: "原油", value: 50, tip: "等待数据同步" },
    { key: "fx", label: "外汇市场", value: 50, tip: "等待数据同步" },
  ]
}

// Market participant behavior data (市场参与者行为监控)
export interface ParticipantBehavior {
  id: string
  role: "庄家" | "机构" | "散户" | "做市商" | "量化基金" | "矿工"
  action: string
  asset: string
  detail: string
  sentiment: "看多" | "看空" | "中性" | "恐慌" | "贪婪"
  timestamp: number
  impact: "高" | "中" | "低"
}

export const participantBehaviors: ParticipantBehavior[] = []

export const participantRoleFilters = ["全部", "庄家", "机构", "散户", "做市商", "量化基金", "矿工"]
export const participantSentimentFilters = ["全部", "看多", "看空", "中性", "恐慌", "贪婪"]

export interface PublicOpinionItem {
  id: string
  platform: string
  stance: "看多" | "看空" | "中性" | "恐慌" | "贪婪"
  content: string
  asset?: string
  author?: string
  category?: string
  timestamp: number
  heat: number
}

export const publicOpinionPlatforms = ["X", "Reddit", "Telegram", "Discord", "微博", "雪球", "知乎", "B站", "抖音", "小红书"]

export const publicOpinionStream: PublicOpinionItem[] = []

// ============ Event Calendar (事件日历) ============
export interface CalendarEvent {
  name: string
  time: string
  level: string
  category: string
  source: string
  affectedAssets?: string[]
  region?: string
  desc?: string
}

export const eventCategories = [
  { value: "all", label: "全部事件" },
  { value: "宏观经济", label: "🏛️ 宏观经济" },
  { value: "央行决议", label: "🏦 央行决议" },
  { value: "加密链上", label: "⛓️ 加密链上" },
  { value: "企业财报", label: "📊 企业财报" },
  { value: "商品能源", label: "🛢️ 商品能源" },
  { value: "地缘政治", label: "🌍 地缘政治" },
  { value: "监管政策", label: "📜 监管政策" },
  { value: "交易所", label: "🏪 交易所" },
  { value: "技术升级", label: "⚙️ 技术升级" },
  { value: "农业气象", label: "🌾 农业气象" },
]

export const calendarEvents: CalendarEvent[] = []

// ============ Strategy ============
export const indiOptions = ["MACD金叉", "MACD死叉", "MA多头排列", "MA空头排列", "KDJ金叉", "KDJ死叉", "RSI超买(>70)", "RSI超卖(<30)", "RSI偏多(50-70)", "放量上涨", "缩量下跌", "布林带上轨突破", "布林带下轨支撑", "布林带收窄", "均线金叉(5/20)", "均线金叉(10/60)", "成交量突破20日均量", "ATR波动率扩大", "OBV能量潮上升", "威廉指标超卖"]
export const sentiOptions = ["极度恐慌(<20)", "恐慌(20-40)", "中性(40-60)", "贪婪(60-80)", "极度贪婪(>80)", "恐慌筑底反转", "中性转多", "贪婪走强", "极度贪婪见顶"]
export const causalFactorOptions = [
  // 宏观因子
  { group: "宏观经济", items: ["美联储降息", "美联储加息", "CPI下降", "CPI上升", "非农超预期", "非农不及预期", "GDP增速放缓", "GDP增速加快", "失业率上升", "失业率下降", "PMI扩张", "PMI收缩"] },
  // 地缘政治
  { group: "地缘政治", items: ["战争冲突升级", "和平协议达成", "贸易制裁", "贸易协定签署", "政治不确定性", "大选结果"] },
  // 资金流向
  { group: "资金流向", items: ["ETF资金大量流入", "ETF资金大量流出", "机构增持", "机构减持", "北向资金流入", "北向资金流出", "巨鲸买入", "巨鲸卖出"] },
  // 链上数据
  { group: "链上数据", items: ["交易所余额减少", "交易所余额增加", "活跃地址数增加", "矿工抛售减少", "Gas费飙升", "DeFi TVL增长", "稳定币发行量增加"] },
  // 政策监管
  { group: "政策监管", items: ["全球宽松政策", "全球紧缩政策", "加密监管利好", "加密监管利空", "碳排放政策收紧", "新能源补贴增加"] },
  // 供需基本面
  { group: "供需基本面", items: ["供应短缺", "供应过剩", "需求激增", "需求萎缩", "库存下降", "库存上升", "产量削减", "产量增加"] },
]
export const exchangeOptions = [
  { value: "okx", label: "OKX 加密货币" },
  { value: "binance", label: "Binance 加密货币" },
  { value: "traditional", label: "传统交易所" },
  { value: "forex", label: "货币/外汇" },
  { value: "commodity", label: "大宗商品" },
  { value: "cn", label: "A股/港股" },
  { value: "us", label: "美股" },
  { value: "futures", label: "期货" },
]
export const positionMethods = [
  { value: "fixed", label: "固定金额", desc: "每次交易固定投入金额" },
  { value: "percent", label: "资金百分比", desc: "按总资金百分比投入" },
  { value: "kelly", label: "凯利公式", desc: "基于胜率和赔率计算最优仓位" },
  { value: "martingale", label: "马丁格尔", desc: "亏损后加倍投入" },
  { value: "anti-martingale", label: "反马丁格尔", desc: "盈利后加倍投入" },
]
export const backtestPeriods = [
  { value: "1d", label: "日线", desc: "按日K线回测" },
  { value: "1w", label: "周线", desc: "按周K线回测" },
  { value: "1m", label: "月线", desc: "按月K线回测" },
  { value: "4h", label: "4小时", desc: "按4H K线回测" },
  { value: "1h", label: "1小时", desc: "按1H K线回测" },
]

// ============ Backtest Engine ============
export interface StrategyCondition {
  id: string
  type: "indicator" | "sentiment" | "causal" | "price" | "factor"
  value: string
  operator: ">" | "<" | "=" | ">=" | "<="
  threshold?: string
}

export interface ConditionGroup {
  id: string
  logic: "AND" | "OR"
  conditions: StrategyCondition[]
}

export interface AdvancedStrategy {
  name: string
  exchange: string
  conditionGroups: ConditionGroup[]
  groupLogic: "AND" | "OR"
  takeProfit: number
  stopLoss: number
  trailingStop: boolean
  trailingStopPct: number
  positionMethod: string
  positionValue: number
  maxPositions: number
  targetAssets: string[]
}

export interface BacktestReport {
  strategyName: string
  period: string
  totalTrades: number
  winTrades: number
  lossTrades: number
  winRate: number
  totalReturn: number
  annualizedReturn: number
  sharpeRatio: number
  sortinoRatio: number
  maxDrawdown: number
  maxDrawdownDuration: string
  profitLossRatio: number
  avgWin: number
  avgLoss: number
  largestWin: number
  largestLoss: number
  consecutiveWins: number
  consecutiveLosses: number
  calmarRatio: number
  expectancy: number
  avgHoldingDays: number
  aiAnalysis?: string
  warnings?: string[]
  raw?: any
  tradeHistory: TradeRecord[]
  equityCurve: number[]
  monthlyReturns: { month: string; ret: number }[]
}

export interface TradeRecord {
  id: number
  asset: string
  direction: "买入" | "卖出"
  entryPrice: number
  exitPrice: number
  entryDate: string
  exitDate: string
  pnl: number
  pnlPct: number
  holdDays: number
  exitReason: string
}

export function runBacktestEngine(strategy: AdvancedStrategy, period: string): BacktestReport {
  return {
    strategyName: strategy.name,
    period,
    totalTrades: 0,
    winTrades: 0,
    lossTrades: 0,
    winRate: 0,
    totalReturn: 0,
    annualizedReturn: 0,
    sharpeRatio: 0,
    sortinoRatio: 0,
    maxDrawdown: 0,
    maxDrawdownDuration: "0天",
    profitLossRatio: 0,
    avgWin: 0,
    avgLoss: 0,
    largestWin: 0,
    largestLoss: 0,
    consecutiveWins: 0,
    consecutiveLosses: 0,
    calmarRatio: 0,
    expectancy: 0,
    avgHoldingDays: 0,
    tradeHistory: [],
    equityCurve: [10000],
    monthlyReturns: [],
    aiAnalysis: "回测引擎正在升级中，目前仅支持实时行情分析。请连接后端历史数据库以启用历史逐根回测功能。",
  }
}

export function getSentimentLabel(v: number): { color: string; tag: string; tip: string } {
  if (v <= 20) return { color: "#ef4444", tag: "😨 极度恐慌", tip: "恐慌筑底" }
  if (v <= 40) return { color: "#f59e0b", tag: "😰 恐慌", tip: "观望企稳" }
  if (v <= 60) return { color: "#6366f1", tag: "😐 中性", tip: "技术面为主" }
  if (v <= 80) return { color: "#22c55e", tag: "🤑 贪婪", tip: "趋势走强" }
  return { color: "#059669", tag: "🚀 极度贪婪", tip: "高位注意风险" }
}

// ============ Opinion Monitoring (舆论监测) ============
export interface OpinionTopic {
  id: string
  topic: string
  heat: number // 0-100
  trend: "rising" | "falling" | "stable"
  sentiment: "bullish" | "bearish" | "neutral"
  sources: string[]
  mentions: number
  keyPhrases: string[]
  relatedAssets: string[]
  summary: string
  timestamp: number
}

export const opinionTopics: OpinionTopic[] = []

// ============ AI News Analysis (新闻AI分析) ============
export interface NewsAIAnalysis {
  newsId: number
  newsTitle: string
  relevanceScore: number // 0-100
  impactLevel: "极高" | "高" | "中" | "低"
  direction: "利多" | "利空" | "中性"
  affectedAssets: {
    name: string
    impact: "强烈利多" | "利多" | "轻微利多" | "中性" | "轻微利空" | "利空" | "强烈利空"
    confidence: number // 0-100
    priceTarget?: string
    timeframe: string
    reasoning: string
  }[]
  buyRecommendation?: {
    asset: string
    action: "强烈买入" | "买入" | "观望" | "卖出" | "强烈卖出"
    entryZone: string
    targetPrice: string
    stopLoss: string
    confidence: number
    reasoning: string
  }
  keyInsight: string
  riskWarning: string
  factorChain: string // cause → logic → effect
  timestamp: number
}

export const newsAIAnalyses: NewsAIAnalysis[] = []

// ============ Data Sources (信息来源) ============
export interface DataSource {
  id: string
  name: string
  nameEn: string
  icon: string
  url: string
  category: "crypto" | "macro" | "news" | "exchange"
  description: string
  dataTypes: string[]
  updateFreq: string
  status: "online" | "delayed" | "offline"
  reliability: number // 1-5
  color: string
}

export const dataSources: DataSource[] = [
  {
    id: "coinglass",
    name: "Coinglass",
    nameEn: "Coinglass",
    icon: "🔮",
    url: "https://www.coinglass.com",
    category: "crypto",
    description: "全球领先的加密货币衍生品数据平台，提供资金费率、爆仓数据、持仓量、多空比等核心链上衍生品数据",
    dataTypes: ["资金费率", "爆仓数据", "持仓量(OI)", "多空比", "清算热力图", "交易所流入流出", "灰度持仓", "ETF流入", "期权数据", "杠杆率"],
    updateFreq: "实时",
    status: "online",
    reliability: 5,
    color: "#6366f1",
  },
  {
    id: "coinmarketcap",
    name: "CoinMarketCap",
    nameEn: "CoinMarketCap",
    icon: "📊",
    url: "https://coinmarketcap.com",
    category: "crypto",
    description: "全球最大的加密货币市场数据聚合平台，提供市值排名、交易量、市场占有率、涨跌幅等全面市场数据",
    dataTypes: ["市值排名", "24h交易量", "BTC市占率", "总市值", "涨跌幅排行", "新币上线", "交易所排名", "DeFi数据", "NFT数据", "恐贪指数"],
    updateFreq: "实时",
    status: "online",
    reliability: 5,
    color: "#3861fb",
  },
  {
    id: "blockbeats",
    name: "律动BlockBeats",
    nameEn: "BlockBeats",
    icon: "⚡",
    url: "https://www.theblockbeats.info",
    category: "news",
    description: "华语区顶级区块链媒体，提供快讯、深度分析、项目研报，覆盖DeFi、NFT、Layer2等前沿赛道",
    dataTypes: ["快讯推送", "深度文章", "项目研报", "融资动态", "监管政策", "行业活动", "KOL观点", "链上异动"],
    updateFreq: "实时快讯",
    status: "online",
    reliability: 4,
    color: "#ff6b35",
  },
  {
    id: "feixiaohao",
    name: "非小号",
    nameEn: "Feixiaohao",
    icon: "📈",
    url: "https://www.feixiaohao.com",
    category: "crypto",
    description: "国内领先的数字货币行情数据平台，提供全面的币种行情、交易所数据、概念板块、链上数据等",
    dataTypes: ["币种行情", "交易所排名", "概念板块", "涨跌排行", "新币日历", "空投信息", "合约数据", "链上大额转账", "矿池数据", "DeFi收益"],
    updateFreq: "实时",
    status: "online",
    reliability: 4,
    color: "#1890ff",
  },
  {
    id: "jin10",
    name: "金十数据",
    nameEn: "Jin10",
    icon: "🏛️",
    url: "https://www.jin10.com",
    category: "macro",
    description: "专业的全球财经数据和快讯平台，覆盖外汇、贵金属、原油、股指等传统金融市场，提供经济日历和实时快讯",
    dataTypes: ["财经快讯", "经济日历", "央行动态", "非农数据", "CPI/PPI", "GDP数据", "PMI指数", "利率决议", "EIA原油库存", "初请失业金"],
    updateFreq: "实时快讯",
    status: "online",
    reliability: 5,
    color: "#e74c3c",
  },
  {
    id: "followin",
    name: "Followin",
    nameEn: "Followin",
    icon: "🌐",
    url: "https://followin.io",
    category: "news",
    description: "Web3信息聚合平台，汇集全球加密货币头条新闻、快讯、KOL观点和热门话题，支持多语言",
    dataTypes: ["头条新闻", "实时快讯", "KOL观点", "热门话题", "项目动态", "链上分析", "市场情绪", "融资快报"],
    updateFreq: "实时",
    status: "online",
    reliability: 4,
    color: "#8b5cf6",
  },
  {
    id: "okx",
    name: "OKX交易所",
    nameEn: "OKX",
    icon: "🏦",
    url: "https://www.okx.com",
    category: "exchange",
    description: "全球领先的加密货币交易所，交易页面提供未来新闻事件日历（如美国CPI发布、非农数据等），帮助交易者提前布局",
    dataTypes: ["未来事件日历", "CPI数据发布", "非农就业", "FOMC会议", "GDP数据", "利率决议", "交易深度", "资金费率", "大宗交易", "期权到期"],
    updateFreq: "实时",
    status: "online",
    reliability: 5,
    color: "#000000",
  },
  {
    id: "reuters",
    name: "路透社Reuters",
    nameEn: "Reuters",
    icon: "📰",
    url: "https://www.reuters.com",
    category: "news",
    description: "全球顶级财经新闻机构之一，覆盖宏观、市场、行业、地缘等高质量新闻与快讯",
    dataTypes: ["全球要闻", "市场快讯", "宏观政策", "行业动态", "地缘风险"],
    updateFreq: "实时",
    status: "online",
    reliability: 5,
    color: "#f59e0b",
  },
  {
    id: "wsj",
    name: "华尔街日报WSJ",
    nameEn: "WSJ",
    icon: "🗞️",
    url: "https://www.wsj.com",
    category: "news",
    description: "全球重要财经媒体，适合跟踪美股、公司新闻与宏观政策（部分内容可能需订阅）",
    dataTypes: ["公司新闻", "宏观政策", "美股市场", "评论观点"],
    updateFreq: "滚动更新",
    status: "delayed",
    reliability: 5,
    color: "#111827",
  },
  {
    id: "fred",
    name: "FRED宏观数据库",
    nameEn: "FRED",
    icon: "🏛️",
    url: "https://fred.stlouisfed.org",
    category: "macro",
    description: "美国圣路易斯联储宏观数据平台，覆盖利率、通胀、就业、信用、房地产等核心指标时间序列",
    dataTypes: ["宏观时间序列", "利率/收益率曲线", "CPI/PCE", "就业数据", "信贷与金融条件", "房地产"],
    updateFreq: "日/周/月",
    status: "online",
    reliability: 5,
    color: "#10b981",
  },
  {
    id: "tradingeconomics",
    name: "TradingEconomics",
    nameEn: "TradingEconomics",
    icon: "📅",
    url: "https://tradingeconomics.com",
    category: "macro",
    description: "全球宏观数据与经济日历平台，适合跟踪各国关键数据发布与历史修订",
    dataTypes: ["经济日历", "各国宏观指标", "历史修订", "利率决议"],
    updateFreq: "实时/按发布",
    status: "online",
    reliability: 4,
    color: "#3b82f6",
  },
  {
    id: "binance",
    name: "Binance交易所",
    nameEn: "Binance",
    icon: "🪙",
    url: "https://www.binance.com",
    category: "exchange",
    description: "全球最大加密货币交易所之一，提供现货/合约行情、深度与成交数据",
    dataTypes: ["现货行情", "合约行情", "深度/成交", "资金费率", "交易所公告"],
    updateFreq: "实时",
    status: "online",
    reliability: 5,
    color: "#fbbf24",
  },
  {
    id: "bybit",
    name: "Bybit交易所",
    nameEn: "Bybit",
    icon: "⚡",
    url: "https://www.bybit.com",
    category: "exchange",
    description: "主流衍生品交易所之一，适合跟踪合约市场结构、资金费率与爆仓数据",
    dataTypes: ["合约行情", "资金费率", "爆仓数据", "持仓量(OI)"],
    updateFreq: "实时",
    status: "online",
    reliability: 4,
    color: "#a855f7",
  },
  {
    id: "deribit",
    name: "Deribit期权",
    nameEn: "Deribit",
    icon: "🎯",
    url: "https://www.deribit.com",
    category: "exchange",
    description: "加密期权核心市场之一，适合跟踪隐含波动率、期权到期与大额持仓结构",
    dataTypes: ["期权链", "隐含波动率(IV)", "期权到期", "大额持仓"],
    updateFreq: "实时",
    status: "online",
    reliability: 4,
    color: "#06b6d4",
  },
]

// ============ Coinglass Mock Data ============
export interface CoinglassData {
  fundingRates: { exchange: string; symbol: string; rate: number; nextFunding: string }[]
  liquidations: { period: string; longLiq: number; shortLiq: number; total: number }[]
  openInterest: { symbol: string; oi: number; change24h: number }[]
  longShortRatio: { symbol: string; longPct: number; shortPct: number; ratio: number }[]
  leverageStats: { exchange: string; avgLeverage: number; maxLeverage: number }[]
}

export const coinglassData: CoinglassData = {
  fundingRates: [],
  liquidations: [],
  openInterest: [],
  longShortRatio: [],
  leverageStats: [],
}

// ============ CoinMarketCap Mock Data ============
export interface CMCMarketOverview {
  totalMarketCap: number
  totalVolume24h: number
  btcDominance: number
  ethDominance: number
  totalCryptos: number
  totalExchanges: number
  fearGreedIndex: number
  fearGreedLabel: string
  topGainers: { name: string; symbol: string; change24h: number; price: number }[]
  topLosers: { name: string; symbol: string; change24h: number; price: number }[]
}

export const cmcMarketOverview: CMCMarketOverview = {
  totalMarketCap: 0,
  totalVolume24h: 0,
  btcDominance: 0,
  ethDominance: 0,
  totalCryptos: 0,
  totalExchanges: 0,
  fearGreedIndex: 50,
  fearGreedLabel: "中性",
  topGainers: [],
  topLosers: [],
}

// ============ Live Flash News (多源快讯) ============
export interface FlashNews {
  id: string
  source: string
  sourceIcon: string
  sourceColor: string
  title: string
  time: string
  timestamp: number
  important: boolean
  category: "crypto" | "macro" | "policy" | "defi" | "nft" | "exchange"
  tags: string[]
  url?: string
}

export const multiSourceFlashNews: FlashNews[] = []

// ============ OKX Future Events (交易所事件日历) ============
export interface OKXFutureEvent {
  id: string
  name: string
  time: string
  date: string
  category: "economic" | "crypto" | "earnings" | "policy"
  importance: "极高" | "高" | "中"
  previous?: string
  forecast?: string
  actual?: string
  affectedAssets: string[]
  source: string
  description: string
}

export const okxFutureEvents: OKXFutureEvent[] = []

export interface PastMarketEvent {
  id: string
  date: string
  category: "加密货币" | "贵金属" | "能源" | "外汇" | "指数" | "股票" | "宏观" | "政策" | "地缘"
  title: string
  summary: string
  affectedAssets: string[]
  tags: string[]
}

export const pastMarketEvents: PastMarketEvent[] = []

// Source filter options for flash news
export const flashNewsSourceFilters = [
  { value: "all", label: "全部来源" },
  { value: "律动", label: "⚡ 律动" },
  { value: "金十数据", label: "🏛️ 金十数据" },
  { value: "Followin", label: "🌐 Followin" },
  { value: "Coinglass", label: "🔮 Coinglass" },
  { value: "非小号", label: "📈 非小号" },
  { value: "OKX", label: "🏦 OKX" },
  { value: "CoinMarketCap", label: "📊 CMC" },
]

export const flashNewsCategoryFilters = [
  { value: "all", label: "全部类型" },
  { value: "crypto", label: "🪙 加密货币" },
  { value: "macro", label: "🏛️ 宏观经济" },
  { value: "policy", label: "📜 监管政策" },
  { value: "defi", label: "🔗 DeFi" },
  { value: "nft", label: "🖼️ NFT" },
  { value: "exchange", label: "🏦 交易所" },
]
