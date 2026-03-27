import db from "../db.js"
import { randomUUID } from "node:crypto"

export const analysisMethodSeeds = [
  {
    name: "事件链法",
    category: "案例分析",
    description: "收集案例并生成时间线，围绕事件前因、触发点、扩散链路和反馈结果建立完整因果路径。",
    steps: ["收集案例", "生成事件链", "对比差异", "提取规律", "反推验证", "得出结论"],
    applicable_scenarios: ["案例可查找", "事件可量化", "舆情、政策、财报、价格冲击类问题"],
    purpose: ["分析成功模式", "识别关键因素", "判断市场冲击的传导顺序"],
  },
  {
    name: "逆向工程法",
    category: "案例分析",
    description: "从最终结果倒推每一步决策、资源与路径，识别促成结果的关键环节。",
    steps: ["明确成功结果", "倒推关键步骤", "分析资源和决策", "总结规律"],
    applicable_scenarios: ["已有清晰结果", "需要复盘路径", "研究龙头行情或投资成败"],
    purpose: ["理解成功路径", "优化执行策略", "提炼可复用打法"],
  },
  {
    name: "对比分析法",
    category: "案例分析",
    description: "将成功与失败样本做横向对比，找出真正造成分化的关键变量。",
    steps: ["收集成功和失败案例", "对比关键因素", "总结差异"],
    applicable_scenarios: ["存在成功/失败对照样本", "需要识别成败分水岭"],
    purpose: ["发现成败关键因素", "识别伪相关"],
  },
  {
    name: "模式归纳法",
    category: "案例分析",
    description: "从大量样本中抽取重复出现的组合特征，形成可复用经验模式。",
    steps: ["收集大量案例", "分析特征", "归纳共性", "提炼模式"],
    applicable_scenarios: ["案例丰富", "需要提炼通用框架"],
    purpose: ["提炼通用模式", "识别高概率信号组合"],
  },
  {
    name: "多维度因果分析法",
    category: "案例分析",
    description: "将价格、量能、基本面、政策、舆情、资金流等多维变量纳入同一因果框架。",
    steps: ["收集多维数据", "建立因果框架", "分析交互作用", "识别主因子"],
    applicable_scenarios: ["多因素交互", "市场噪音大", "需要避免单因子误判"],
    purpose: ["发现真正驱动因素", "提升归因准确度"],
  },
  {
    name: "条件模式挖掘法",
    category: "案例分析",
    description: "观察策略在不同成交额、风险偏好、指数位置、政策环境下的表现差异。",
    steps: ["确定条件分组", "分类观察表现", "总结触发规律", "输出适用边界"],
    applicable_scenarios: ["策略在不同环境下表现差异大", "需要识别触发条件"],
    purpose: ["精准预测策略在不同情境下的有效性", "识别何时该做/不该做"],
  },
  {
    name: "第一性原理法",
    category: "原理分析",
    description: "把问题拆到最基础事实，从企业现金流、供需、估值、风险偏好等底层逻辑重建结论。",
    steps: ["拆解问题", "找基础事实", "重建模型", "应用模型"],
    applicable_scenarios: ["案例不足", "问题复杂", "需要摆脱叙事噪音"],
    purpose: ["设计底层策略", "识别真正决定价值的变量"],
  },
  {
    name: "系统思维法",
    category: "原理分析",
    description: "从系统元素、关系、反馈和延迟效应出发理解市场联动，而不是只看单点事件。",
    steps: ["识别系统元素", "分析关系", "识别反馈循环", "总结规律"],
    applicable_scenarios: ["复杂系统", "宏观联动", "跨市场传导"],
    purpose: ["优化流程或策略", "识别连锁反应"],
  },
  {
    name: "跨学科类比法",
    category: "原理分析",
    description: "借用其他学科中的稳定规律，为金融问题提供新解释框架。",
    steps: ["识别问题", "寻找类比学科", "映射规律", "验证类比"],
    applicable_scenarios: ["复杂或创新问题", "传统框架解释力不足"],
    purpose: ["发现非传统解决方案", "提升思考宽度"],
  },
  {
    name: "系统动力学建模法",
    category: "原理分析",
    description: "围绕变量、库存、流量、正负反馈和滞后，分析趋势强化或反转的机制。",
    steps: ["建立变量图", "模拟系统", "识别反馈循环", "总结策略"],
    applicable_scenarios: ["复杂系统", "长期趋势分析", "政策与流动性问题"],
    purpose: ["预测趋势", "优化策略布局"],
  },
  {
    name: "多学科融合分析法",
    category: "原理分析",
    description: "融合经济学、心理学、行为金融、博弈论与产业逻辑，对同一问题进行联合解释。",
    steps: ["选择相关学科", "提取各自规律", "融合应用", "验证结论"],
    applicable_scenarios: ["复杂创新问题", "单一学科解释不足"],
    purpose: ["寻找非直觉规律", "增强结论稳健性"],
  },
  {
    name: "大数据分析法",
    category: "数据分析",
    description: "使用大量行情、成交、财报、舆情与事件数据进行统计分析，寻找稳定规律。",
    steps: ["数据收集", "数据清洗", "统计分析", "提取规律"],
    applicable_scenarios: ["数据丰富", "需要样本验证"],
    purpose: ["统计规律", "预测概率"],
  },
  {
    name: "网络分析法",
    category: "数据分析",
    description: "把资金、人物、题材、舆论、上下游关系建成网络，找关键节点和扩散中心。",
    steps: ["收集网络数据", "建立关系图", "识别关键节点", "分析扩散路径"],
    applicable_scenarios: ["存在社交/资源/产业网络", "研究游资、舆情、产业链"],
    purpose: ["发现关键连接", "识别影响力源头"],
  },
  {
    name: "机器学习预测法",
    category: "数据分析",
    description: "结合历史特征训练预测模型，对走势、事件影响或胜率做概率判断。",
    steps: ["准备训练数据", "模型训练", "输出预测", "回测验证"],
    applicable_scenarios: ["大量量化数据", "目标可标签化"],
    purpose: ["预测成功概率", "识别非线性模式"],
  },
  {
    name: "因果推断与实验设计法",
    category: "数据分析",
    description: "用因果推断框架区分表面相关和真正驱动关系，并设计验证路径。",
    steps: ["提出假设", "控制混杂因素", "分析因果", "验证结论"],
    applicable_scenarios: ["有数据可验证", "需要区分相关与因果"],
    purpose: ["区分表面相关与驱动因素", "提高验证可信度"],
  },
  {
    name: "聚类与特征组合分析法",
    category: "数据分析",
    description: "把案例按特征分组，研究不同簇中各自有效的成功路径。",
    steps: ["提取特征", "执行聚类", "分析各类样本", "总结组合规律"],
    applicable_scenarios: ["特征丰富", "同类样本差异大"],
    purpose: ["发现不同类型成功路径", "提升策略分层能力"],
  },
  {
    name: "贝叶斯概率推理法",
    category: "数据分析",
    description: "根据新信息不断更新先验概率，动态修正对市场情景的判断。",
    steps: ["设定初始概率", "收集新证据", "更新概率", "调整策略"],
    applicable_scenarios: ["信息持续变化", "需要滚动决策"],
    purpose: ["实时优化决策", "提高动态判断能力"],
  },
  {
    name: "模拟实验法",
    category: "实验与模拟",
    description: "构建情景模型，测试不同变量假设下策略结果如何变化。",
    steps: ["建立模型", "执行模拟", "比较结果", "提取规律"],
    applicable_scenarios: ["策略可建模", "需要预演风险"],
    purpose: ["优化策略", "降低风险"],
  },
  {
    name: "A/B测试法",
    category: "实验与模拟",
    description: "在可控场景中对比不同方案表现，用结果验证假设而不是只靠经验。",
    steps: ["设计方案", "实施测试", "收集反馈", "分析结果"],
    applicable_scenarios: ["行为可量化", "存在多个可比较方案"],
    purpose: ["验证假设", "筛选更优执行策略"],
  },
  {
    name: "迭代优化法",
    category: "实验与模拟",
    description: "把分析和执行做成闭环，通过反馈不断修正策略。",
    steps: ["实验", "收集反馈", "调整参数", "重新实验"],
    applicable_scenarios: ["需要持续改进", "策略可循环优化"],
    purpose: ["提升方案效果", "形成演化式优化能力"],
  },
  {
    name: "多场景模拟法",
    category: "实验与模拟",
    description: "同时模拟乐观、中性、悲观等多种场景，找最稳健而不是最理想的方案。",
    steps: ["定义场景", "分别模拟", "评估稳健性", "输出方案"],
    applicable_scenarios: ["环境多变", "需要评估策略鲁棒性"],
    purpose: ["优化策略鲁棒性", "降低单情景偏见"],
  },
  {
    name: "Agent-Based仿真法",
    category: "实验与模拟",
    description: "用不同类型智能体模拟游资、机构、散户、做市商在同一事件下的互动。",
    steps: ["定义参与者", "设定行为规则", "执行仿真", "总结群体反馈"],
    applicable_scenarios: ["多参与者博弈", "短线情绪和流动性问题"],
    purpose: ["理解群体行为", "识别反馈强化与踩踏风险"],
  },
]

export const causalOptionCatalog = {
  informationSources: [
    { id: "eastmoney", label: "东方财富", group: "综合投研", description: "全球指数、三市成交额、财报、K线、资讯一站式覆盖。" },
    { id: "ths", label: "同花顺", group: "交易终端", description: "券商交易、技术指标自定义、实时盘口与量价观察。" },
    { id: "kai", label: "开盘啦", group: "短线情绪", description: "龙虎榜游资席位、题材热度、短线情绪跟踪。" },
    { id: "pbc", label: "中国人民银行", group: "宏观政策", description: "货币政策报告、社融、金融统计数据。" },
    { id: "stats", label: "国家统计局", group: "宏观政策", description: "CPI、PPI、PMI、GDP 等宏观经济数据。" },
    { id: "csrc", label: "证监会/交易所", group: "监管公告", description: "监管政策、上市公司公告、交易所规则。" },
    { id: "chinamoney", label: "中国货币网", group: "利率债券", description: "SHIBOR、债券市场与货币市场数据。" },
    { id: "fomc", label: "美联储/FOMC", group: "海外宏观", description: "美国货币政策、点阵图、经济预测。" },
    { id: "imf", label: "IMF/世界银行", group: "海外宏观", description: "全球经济展望与国别报告。" },
    { id: "bis", label: "BIS", group: "海外宏观", description: "全球金融体系与流动性观察。" },
    { id: "oecd", label: "OECD", group: "海外宏观", description: "领先指标、经济预测、跨国比较。" },
    { id: "wscn", label: "华尔街见闻", group: "快讯媒体", description: "实时快讯与市场深度分析。" },
    { id: "jin10", label: "金十数据", group: "快讯媒体", description: "全球数据日历与财经快讯。" },
    { id: "cls", label: "财联社", group: "快讯媒体", description: "电报式快讯，消息覆盖广。" },
    { id: "cninfo", label: "巨潮资讯", group: "公司公告", description: "上市公司公告与定期报告原文。" },
    { id: "xueqiu", label: "雪球", group: "社区舆论", description: "优质 UGC 讨论与投资观点筛选。" },
    { id: "ir", label: "公司 IR", group: "公司公告", description: "官网投资者关系材料和演示文稿。" },
    { id: "industry_assoc", label: "行业协会", group: "产业数据", description: "行业数据、统计与政策动态。" },
    { id: "ft", label: "Financial Times", group: "国际视角", description: "全球视角与宏观、公司深度报道。" },
    { id: "wsj", label: "WSJ Markets", group: "国际视角", description: "美股市场与全球资产深度。" },
    { id: "investing", label: "Investing.com", group: "国际视角", description: "多市场行情和技术工具。" },
    { id: "trading_economics", label: "Trading Economics", group: "国际视角", description: "全球经济数据可视化。" },
    { id: "wind", label: "Wind/Bloomberg/Eikon", group: "专业终端", description: "机构级全量金融数据库。" },
    { id: "jq_rq", label: "JoinQuant/RiceQuant/Uqer", group: "量化平台", description: "策略回测、因子研究与量化实验。" },
    { id: "report_platform", label: "慧博/ReportEdge", group: "研报平台", description: "深度研报聚合与检索。" },
  ],
  marketConcepts: [
    { id: "big_face", label: "大面", description: "宏观市场和主要指数层面的整体涨跌，主导市场情绪。" },
    { id: "mid_face", label: "中面", description: "行业板块或二线指数层面的传导与轮动。" },
    { id: "small_face", label: "小面", description: "个股与微观标的层面的执行与反馈。" },
    { id: "golden_pit", label: "黄金坑", description: "恐慌性下跌后可能出现的价值买点。" },
    { id: "hot_money", label: "游资", description: "短线高频资金，对题材和情绪放大明显。" },
    { id: "value_investing", label: "价值投资", description: "重视财报、现金流、护城河和长期回报。" },
    { id: "public_opinion", label: "市场舆论", description: "新闻、社媒、社区观点和情绪方向。" },
  ],
  technicalIndicators: [
    { id: "volume", label: "量能/成交量", description: "判断资金活跃度和趋势确认。" },
    { id: "turnover_3m", label: "三市成交额", description: "评估 A 股整体流动性与市场温度。" },
    { id: "global_indices", label: "全球指数", description: "观察全球风险偏好与跨市场联动。" },
    { id: "kline", label: "K线结构", description: "观察价格形态、反转与突破。" },
    { id: "ma", label: "均线系统", description: "识别趋势方向、均线金叉/死叉与支撑压力。" },
    { id: "macd", label: "MACD", description: "观察动能和趋势拐点。" },
    { id: "rsi", label: "RSI", description: "衡量超买超卖和动量强弱。" },
    { id: "boll", label: "布林带", description: "观察波动区间、带宽收敛和突破。" },
    { id: "vix", label: "VIX", description: "美股风险偏好和恐慌程度。" },
    { id: "hs300_vol", label: "沪深300波动率", description: "A 股情绪波动指标。" },
    { id: "northbound", label: "北向资金", description: "观察外资偏好与边际资金流向。" },
    { id: "margin", label: "融资融券", description: "跟踪杠杆资金动向。" },
    { id: "etf_flow", label: "ETF资金流", description: "监控 ETF 申购赎回与配置倾向。" },
    { id: "search_trend", label: "搜索热度", description: "百度/谷歌等热点关注度。" },
    { id: "social_sentiment", label: "社交媒体情绪", description: "Twitter/股吧/雪球等情绪挖掘。" },
  ],
  participantRoles: [
    { id: "trader", label: "交易者", description: "关注量能、全球指数、波动与节奏。" },
    { id: "value", label: "价值投资者", description: "借助市场指标辅助财报和估值判断。" },
    { id: "buffett", label: "巴菲特式投资者", description: "强调长期价值、逆向、避免游资陷阱。" },
    { id: "hot_money_role", label: "游资", description: "偏题材、博弈、短线情绪与席位变化。" },
    { id: "institution", label: "机构资金", description: "看重配置、盈利预期和流动性框架。" },
  ],
}

export const causalCorrelationKnowledgeBase = [
  {
    id: "kb_dxy_real_rate_gold",
    title: "美元与实际利率上行通常压制黄金",
    cause: "DXY 与美国10Y实际利率同步上行",
    logic: "无息资产黄金在真实利率抬升时机会成本上升，美元走强也会压制美元计价商品。",
    effect: "黄金价格短中期承压，波动率上升。",
    direction: "risk_off",
    assetClasses: ["commodity", "fx", "macro"],
    lagWindow: "0-5d",
    timeHorizon: "1d-4w",
    tags: ["美元", "利率", "黄金", "跨资产"],
    conditions: ["美债收益率抬升由实际利率主导", "避险需求未显著主导市场"],
    confounders: ["突发地缘风险提升黄金避险溢价", "央行购金行为改变供需"],
    invalidation: ["DXY 回落且实际利率转负", "黄金在高利率环境下持续放量走强"],
    verificationChecklist: ["DXY 周线趋势", "TIPS 实际利率", "黄金 ETF 净流入"],
    dataSources: ["FRED", "ICE", "World Gold Council"],
    confidence: 0.75,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_us10y_growth_equity",
    title: "长端利率快速上行压缩成长股估值",
    cause: "美国10Y收益率短期快速上行",
    logic: "贴现率上升对远期现金流更敏感，成长风格估值弹性更大。",
    effect: "科技成长板块相对价值/高股息板块走弱。",
    direction: "style_rotation",
    assetClasses: ["equity", "macro", "rates"],
    lagWindow: "1-10d",
    timeHorizon: "1w-8w",
    tags: ["利率", "估值", "成长股", "风格轮动"],
    conditions: ["盈利预期没有同步大幅上修", "风险溢价未显著下降"],
    confounders: ["AI 或产业创新带来盈利超预期", "政策性流动性宽松对冲贴现压力"],
    invalidation: ["长端利率回落且成长板块重获盈利驱动", "价值板块基本面恶化快于成长"],
    verificationChecklist: ["US10Y 变化率", "纳指/道指相对强弱", "成长与价值 ETF 比值"],
    dataSources: ["FRED", "Stooq", "SEC filings"],
    confidence: 0.73,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_credit_spread_risk_assets",
    title: "信用利差走阔预示风险资产承压",
    cause: "高收益债利差持续走阔",
    logic: "融资成本与违约风险预期抬升，风险偏好下降并传导至权益与高波动资产。",
    effect: "股票与加密等风险资产回撤概率提升。",
    direction: "risk_off",
    assetClasses: ["credit", "equity", "crypto", "macro"],
    lagWindow: "3-15d",
    timeHorizon: "2w-12w",
    tags: ["信用利差", "风险偏好", "宏观风控"],
    conditions: ["利差扩张非短期技术扰动", "流动性边际趋紧"],
    confounders: ["政策救助/再融资窗口开启", "市场提前计入衰退并反身性反弹"],
    invalidation: ["利差快速收敛并伴随成交修复", "风险资产对利差变化显著脱敏"],
    verificationChecklist: ["HY OAS", "VIX 方向", "风险资产成交额结构"],
    dataSources: ["FRED", "CBOE", "交易所公开数据"],
    confidence: 0.77,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_cny_weak_export_chain",
    title: "人民币阶段性走弱有利出口链利润弹性",
    cause: "人民币对美元阶段性贬值",
    logic: "外币结算收入折算改善，出口型企业利润弹性提升。",
    effect: "部分出口制造板块盈利预期上修、股价相对占优。",
    direction: "sector_positive",
    assetClasses: ["fx", "equity", "china_macro"],
    lagWindow: "5-30d",
    timeHorizon: "1m-2q",
    tags: ["人民币", "出口", "盈利修复"],
    conditions: ["原材料进口成本未同步显著抬升", "外需未明显走弱"],
    confounders: ["贸易壁垒上升", "海外需求下滑抵消汇率优势"],
    invalidation: ["出口订单/PMI 新出口订单持续走弱", "企业汇兑损益未体现改善"],
    verificationChecklist: ["USDCNH 趋势", "新出口订单 PMI", "重点公司汇兑损益"],
    dataSources: ["SAFE", "NBS", "上市公司财报"],
    confidence: 0.66,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_china_credit_impulse_cyclical",
    title: "社融脉冲回升通常领先顺周期修复",
    cause: "社融同比增速回升并持续",
    logic: "信用扩张先于需求与投资修复，顺周期行业订单和价格改善通常滞后兑现。",
    effect: "地产后周期、可选消费与周期制造相对受益。",
    direction: "pro_cyclical",
    assetClasses: ["china_macro", "equity", "credit"],
    lagWindow: "1-3m",
    timeHorizon: "1q-4q",
    tags: ["社融", "信用扩张", "顺周期"],
    conditions: ["政策端稳定支持", "居民与企业融资需求改善"],
    confounders: ["信用投放结构偏弱", "地产链条传导受阻"],
    invalidation: ["社融回升但 M1/M2 与库存周期不共振", "顺周期盈利未修复"],
    verificationChecklist: ["社融存量同比", "工业企业库存", "顺周期板块盈利预期"],
    dataSources: ["PBOC", "NBS", "上市公司业绩预告"],
    confidence: 0.71,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_northbound_trend_confirmation",
    title: "北向资金连续净流入常作为A股趋势确认信号",
    cause: "北向资金连续多日净流入",
    logic: "外资偏好变化对核心资产估值与情绪具有锚定作用，连续性比单日更有效。",
    effect: "大盘风格与核心资产短期胜率提升。",
    direction: "trend_confirmation",
    assetClasses: ["equity", "flow", "china_macro"],
    lagWindow: "1-7d",
    timeHorizon: "1w-6w",
    tags: ["北向资金", "资金面", "趋势确认"],
    conditions: ["成交额同步放大", "指数未处于极端拥挤区"],
    confounders: ["被动再平衡造成的短期流入", "单一权重股驱动失真"],
    invalidation: ["北向转负且内资未接力", "流入集中度过高而扩散度不足"],
    verificationChecklist: ["北向净买额与连续性", "沪深300 成交占比", "板块扩散度"],
    dataSources: ["Eastmoney", "交易所披露数据"],
    confidence: 0.69,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_turnover_breakout_a_share",
    title: "三市成交额放量是A股突破可持续性的关键验证",
    cause: "指数突破关键阻力位但成交额不足",
    logic: "价格突破若无资金增量配合，易形成假突破并快速回落。",
    effect: "无量突破的延续性偏弱，有量共振更可靠。",
    direction: "execution_rule",
    assetClasses: ["equity", "flow", "technical"],
    lagWindow: "0-3d",
    timeHorizon: "1d-3w",
    tags: ["三市成交额", "量价关系", "突破"],
    conditions: ["阻力位为中期关键密集区", "消息面无重大突发利好"],
    confounders: ["政策驱动导致情绪持续抬升", "期权/期指对冲结构改变现货形态"],
    invalidation: ["缩量突破后仍能高位横盘并二次放量", "板块轮动带来结构性增量"],
    verificationChecklist: ["三市成交额", "突破后3日回踩情况", "涨跌家数与中位数收益"],
    dataSources: ["Eastmoney", "交易所日度统计"],
    confidence: 0.8,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_policy_signal_hard_tech",
    title: "产业政策催化对硬科技板块存在事件驱动溢价",
    cause: "高规格政策文件或财政支持明确落地",
    logic: "政策提升行业确定性并降低估值折价，资金偏好向受益链条聚焦。",
    effect: "主题先行上涨，随后业绩兑现决定中期分化。",
    direction: "event_driven",
    assetClasses: ["equity", "policy", "industry"],
    lagWindow: "0-20d",
    timeHorizon: "1w-2q",
    tags: ["政策", "硬科技", "主题投资"],
    conditions: ["政策具备明确资金或订单抓手", "产业环节存在可验证受益公司"],
    confounders: ["市场提前透支预期", "政策落地节奏慢于交易节奏"],
    invalidation: ["核心公司业绩与订单未改善", "题材仅停留在情绪层面"],
    verificationChecklist: ["政策文本级别", "核心公司订单与CapEx", "估值与盈利匹配度"],
    dataSources: ["国务院/部委公告", "公司IR", "财报"],
    confidence: 0.65,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_btc_liquidity_usd",
    title: "美元流动性边际宽松常支撑BTC风险偏好",
    cause: "美元流动性改善与实际收益率回落",
    logic: "高beta资产对全球流动性变化敏感，资金风险偏好回升时加密资产受益。",
    effect: "BTC 与主流山寨币阶段性走强概率提升。",
    direction: "risk_on",
    assetClasses: ["crypto", "macro", "fx"],
    lagWindow: "2-20d",
    timeHorizon: "1w-3m",
    tags: ["BTC", "流动性", "风险偏好"],
    conditions: ["链上抛压可控", "监管冲击温和"],
    confounders: ["交易所风险事件", "突发监管打击导致风险偏好逆转"],
    invalidation: ["流动性改善但 BTC 持续跌破关键支撑", "稳定币净流入转负"],
    verificationChecklist: ["美元流动性代理指标", "稳定币净增发", "BTC ETF 净流入"],
    dataSources: ["FRED", "Glassnode", "交易所披露"],
    confidence: 0.7,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_btc_etf_inflow_price",
    title: "现货ETF持续净流入强化BTC中期趋势",
    cause: "BTC现货ETF连续净流入",
    logic: "被动资金持续买入减少流通筹码，叠加叙事强化形成趋势正反馈。",
    effect: "BTC 中期趋势延续概率提升，回调深度受限。",
    direction: "trend_following",
    assetClasses: ["crypto", "flow"],
    lagWindow: "1-14d",
    timeHorizon: "2w-4m",
    tags: ["ETF", "BTC", "资金流", "趋势"],
    conditions: ["链上长期持有者未集中抛售", "宏观风险未显著恶化"],
    confounders: ["衍生品杠杆过高导致踩踏", "矿工抛压阶段性上升"],
    invalidation: ["ETF 资金转负且价格跌破中期均线", "基差与资金费率出现极端背离"],
    verificationChecklist: ["ETF 日度净流入", "期货资金费率", "现货/期货成交占比"],
    dataSources: ["发行商披露", "交易所数据", "链上数据平台"],
    confidence: 0.74,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_oil_spike_inflation_rates",
    title: "油价上行抬升通胀预期并影响利率路径",
    cause: "原油价格持续上行",
    logic: "能源价格传导至通胀预期和企业成本，货币政策预期随之调整。",
    effect: "债券承压、部分能源链受益、成长估值受压。",
    direction: "inflation_repricing",
    assetClasses: ["commodity", "rates", "equity", "macro"],
    lagWindow: "1-30d",
    timeHorizon: "2w-2q",
    tags: ["原油", "通胀", "利率", "资产定价"],
    conditions: ["供给冲击非短暂扰动", "需求端未同步衰退"],
    confounders: ["需求急剧下行压制油价持续性", "政策释放储备平抑价格"],
    invalidation: ["油价回落且通胀预期不再抬升", "利率端对油价冲击反应弱化"],
    verificationChecklist: ["Brent/WTI 趋势", "通胀预期指标", "能源股与债券相对表现"],
    dataSources: ["EIA", "OPEC", "FRED"],
    confidence: 0.72,
    updatedAt: "2026-03-25",
  },
  {
    id: "kb_vix_spike_deleveraging",
    title: "VIX急升常伴随去杠杆与跨资产联动回撤",
    cause: "VIX 在短时间内大幅上冲",
    logic: "波动率抬升触发风险预算收缩与保证金约束，资金被动降杠杆。",
    effect: "美股与高beta资产出现同步回撤，相关性短期上升。",
    direction: "panic_mode",
    assetClasses: ["equity", "volatility", "crypto", "macro"],
    lagWindow: "0-7d",
    timeHorizon: "1d-3w",
    tags: ["VIX", "去杠杆", "风险事件"],
    conditions: ["波动率冲击来自系统性风险而非单一行业事件", "流动性脆弱"],
    confounders: ["政策口头安抚快速稳定预期", "机构对冲充分导致冲击有限"],
    invalidation: ["VIX 快速回落且成交结构修复", "风险资产出现放量反包"],
    verificationChecklist: ["VIX 绝对值与斜率", "美元与美债同向避险", "跨资产相关性上升"],
    dataSources: ["CBOE", "Stooq", "交易所数据"],
    confidence: 0.79,
    updatedAt: "2026-03-25",
  },
]

function normalizeText(value) {
  return String(value || "").trim().toLowerCase()
}

function toArray(value) {
  if (!value && value !== 0) return []
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean)
  return String(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

export function listCausalCorrelationKnowledgeBase(filters = {}) {
  const keyword = normalizeText(filters.q)
  const assets = toArray(filters.asset).map((item) => item.toLowerCase())
  const tags = toArray(filters.tag).map((item) => item.toLowerCase())
  const direction = normalizeText(filters.direction)
  const minConfidenceRaw = Number(filters.minConfidence)
  const hasMinConfidence = Number.isFinite(minConfidenceRaw)
  const minConfidence = hasMinConfidence ? Math.min(Math.max(minConfidenceRaw, 0), 1) : 0
  const limitRaw = Number(filters.limit)
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 200) : 50

  const filtered = causalCorrelationKnowledgeBase.filter((item) => {
    if (direction && normalizeText(item.direction) !== direction) return false
    if (hasMinConfidence && Number(item.confidence || 0) < minConfidence) return false
    if (assets.length) {
      const bucket = Array.isArray(item.assetClasses) ? item.assetClasses.map((x) => normalizeText(x)) : []
      if (!assets.some((x) => bucket.includes(x))) return false
    }
    if (tags.length) {
      const bucket = Array.isArray(item.tags) ? item.tags.map((x) => normalizeText(x)) : []
      if (!tags.some((x) => bucket.some((tag) => tag.includes(x)))) return false
    }
    if (!keyword) return true
    const haystack = [
      item.title,
      item.cause,
      item.logic,
      item.effect,
      ...(Array.isArray(item.tags) ? item.tags : []),
      ...(Array.isArray(item.assetClasses) ? item.assetClasses : []),
    ].map((x) => normalizeText(x)).join(" ")
    return haystack.includes(keyword)
  })

  const items = filtered
    .slice()
    .sort((a, b) => {
      const ca = Number(a.confidence || 0)
      const cb = Number(b.confidence || 0)
      if (cb !== ca) return cb - ca
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    })
    .slice(0, limit)

  return {
    total: filtered.length,
    items,
    filters: {
      q: keyword || undefined,
      asset: assets,
      tag: tags,
      direction: direction || undefined,
      minConfidence: hasMinConfidence ? minConfidence : undefined,
      limit,
    },
  }
}

export function ensureDefaultAnalysisMethods() {
  const insert = db.prepare(`
    INSERT INTO analysis_methods (id, name, category, description, steps_json, applicable_scenarios_json, purpose_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET
      category = excluded.category,
      description = excluded.description,
      steps_json = excluded.steps_json,
      applicable_scenarios_json = excluded.applicable_scenarios_json,
      purpose_json = excluded.purpose_json
  `)

  const now = Date.now()
  const tx = db.transaction((items) => {
    for (const item of items) {
      insert.run(
        randomUUID(),
        item.name,
        item.category,
        item.description,
        JSON.stringify(item.steps || []),
        JSON.stringify(item.applicable_scenarios || []),
        JSON.stringify(item.purpose || []),
        now,
      )
    }
  })

  tx(analysisMethodSeeds)
}

export function listAnalysisMethods() {
  ensureDefaultAnalysisMethods()
  const rows = db.prepare(`
    SELECT *
    FROM analysis_methods
    ORDER BY
      CASE category
        WHEN '案例分析' THEN 1
        WHEN '原理分析' THEN 2
        WHEN '数据分析' THEN 3
        WHEN '实验与模拟' THEN 4
        ELSE 9
      END,
      created_at ASC,
      name ASC
  `).all()

  return rows.map((row) => {
    const steps = JSON.parse(row.steps_json || "[]")
    const applicableScenarios = JSON.parse(row.applicable_scenarios_json || "[]")
    const purpose = JSON.parse(row.purpose_json || "[]")
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      description: row.description,
      steps,
      applicable_scenarios: applicableScenarios,
      purpose,
      usage: purpose[0] || row.description,
      created_at: row.created_at,
    }
  })
}
