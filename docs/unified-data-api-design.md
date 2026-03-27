# 统一数据中台 API 设计（大面/中面/小面）

本文档给出一套可直接开发的 API 方案，用于把宏观、行业公司、交易执行数据统一成一个可查询中台。

## 1. 设计目标

- 全局统一：不同数据源映射到同一字段体系，避免每个页面单独适配。
- 三层联动：`大面`（宏观主导）-> `中面`（行业/公司传导）-> `小面`（交易执行）。
- 可追溯：每条结论带 `source`、`timestamp`、`confidence`。
- 可扩展：新增数据源只需实现 adaptor，不改上层业务接口。

## 2. API 总览（建议前缀 `/api/v1`）

- `GET /api/v1/sources`
- `GET /api/v1/market/snapshot`
- `GET /api/v1/market/indicators`
- `GET /api/v1/macro/summary`
- `GET /api/v1/events/calendar`
- `GET /api/v1/company/profile`
- `GET /api/v1/company/filings`
- `GET /api/v1/company/research`
- `GET /api/v1/sentiment/summary`
- `GET /api/v1/flow/capital`
- `GET /api/v1/signals/trend-strength`
- `GET /api/v1/signals/regime`
- `POST /api/v1/analysis/compose`

## 3. 统一数据模型

### 3.1 通用响应壳

```json
{
  "ok": true,
  "data": {},
  "meta": {
    "generatedAt": "2026-03-25T08:30:00.000Z",
    "latencyMs": 143,
    "cache": "hit",
    "traceId": "trc_123",
    "sources": [
      {
        "name": "finnhub",
        "dataset": "economic_calendar",
        "asOf": "2026-03-25T08:29:48.000Z",
        "confidence": 0.86
      }
    ]
  }
}
```

### 3.2 统一时间与标识规范

- 时间字段统一 UTC ISO8601：`2026-03-25T08:30:00.000Z`
- 证券主键：
- A 股：`XSHE:000001` / `XSHG:600519`
- 美股：`XNAS:NVDA` / `XNYS:BRK.B`
- 港股：`XHKG:00700`
- 币种统一：`USD`、`CNY`、`HKD`

## 4. 关键端点定义

### 4.1 数据源状态

`GET /api/v1/sources`

查询参数：
- `level`：`macro|industry|execution|all`

返回重点字段：
- `source`、`coverage`、`status`、`lastSuccessAt`、`rateLimit`

### 4.2 行情总览

`GET /api/v1/market/snapshot`

查询参数：
- `symbols`：逗号分隔，如 `XSHG:000001,XNAS:SPY`
- `window`：`1d|5d|1m`

返回重点字段：
- `last`、`changePct`、`volume`、`turnover`、`volatility`

### 4.3 技术指标

`GET /api/v1/market/indicators`

查询参数：
- `symbol`
- `indicators`：`rsi,macd,atr,boll,adx`
- `timeframe`：`1m|5m|1h|1d|1w`

返回重点字段：
- `indicator`、`value`、`signal`、`lookback`

### 4.4 宏观摘要（大面）

`GET /api/v1/macro/summary`

返回重点字段：
- `growth`（GDP/PMI/工业增加值）
- `inflation`（CPI/PPI）
- `liquidity`（M2/社融/利率）
- `policy`（央行/FOMC/监管要点）
- `macroScore`（0-100）

### 4.5 事件日历

`GET /api/v1/events/calendar`

查询参数：
- `start`、`end`（UTC）
- `importance`：`low|medium|high`
- `region`：`CN|US|EU|GLOBAL`

返回重点字段：
- `eventType`（财报/宏观/政策/解禁/分红）
- `expected`、`actual`、`surprise`

### 4.6 公司资料与公告

`GET /api/v1/company/profile?symbol=XSHG:600519`
`GET /api/v1/company/filings?symbol=XSHG:600519&limit=50`
`GET /api/v1/company/research?symbol=XSHG:600519&limit=30`

返回重点字段：
- `fundamentals`（营收、利润、ROE、负债率）
- `filings`（公告标题、类型、发布时间、原文链接）
- `research`（机构、评级、目标价、发布日期）

### 4.7 情绪与资金

`GET /api/v1/sentiment/summary`
`GET /api/v1/flow/capital`

返回重点字段：
- `vix`、`hs300Vol`、`searchHeat`
- `northboundNetFlow`、`marginBalanceChange`、`etfNetSubscription`
- `sentimentScore`、`flowScore`

### 4.8 三层联动信号

`GET /api/v1/signals/trend-strength?symbol=XSHG:000300`

返回：
- `bigFaceScore`、`midFaceScore`、`smallFaceScore`
- `trendStrength`（0-100）
- `regime`：`risk_on|risk_off|neutral`

`GET /api/v1/signals/regime`

返回：
- 全市场状态、风格轮动、拥挤度、建议仓位区间

### 4.9 合成分析（给前端一个总结果）

`POST /api/v1/analysis/compose`

请求体：

```json
{
  "symbol": "XSHG:600519",
  "horizon": "swing",
  "riskProfile": "balanced",
  "include": ["macro", "events", "company", "flow", "sentiment", "technical"]
}
```

返回重点字段：
- `summary`
- `scores`（大/中/小面）
- `risks`
- `positionHint`
- `evidence`（可追溯证据列表）

## 5. 三层评分模型（核心）

### 5.1 评分定义

- `bigFaceScore`：宏观与政策（40%）
- `midFaceScore`：行业景气与公司基本面（35%）
- `smallFaceScore`：技术面与交易结构（25%）

综合趋势强度：

`trendStrength = 0.4 * big + 0.35 * mid + 0.25 * small`

### 5.2 信号解释

- `>= 70`：趋势明确，可执行
- `40~70`：震荡，降低频率
- `< 40`：防守，避免追涨杀跌

### 5.3 防“游资陷阱”规则（可配置）

- 当 `smallFaceScore` 高但 `midFaceScore` 低于阈值（例如 35），触发 `speculative_risk=true`。
- 当成交额放大 > 2.5 倍但公告/财报无增量证据，触发 `volume_without_fundamental=true`。

## 6. 数据源映射（按你给的清单）

### 6.1 宏观与政策（大面）

- 中国人民银行：政策报告、金融统计
- 国家统计局：CPI/PPI/PMI/GDP
- 中国货币网/SHIBOR：利率与债市
- 美联储/FOMC、IMF、世界银行、BIS、OECD、FRED

### 6.2 行业与公司（中面）

- 证监会/交易所：监管政策、公告
- 巨潮资讯：上市公司公告
- SEC EDGAR（美股）
- 公司 IR 页面、行业协会数据
- 研报平台：慧博、ReportEdge（需授权）

### 6.3 交易执行（小面）

- 东方财富 Choice、同花顺 iFinD（授权接口）
- Wind/Bloomberg/Refinitiv（机构授权）
- Polygon/AlphaVantage/Finnhub/TradingEconomics（按套餐）
- 港交所北向持股披露、融资融券、ETF 申赎

## 7. 工程落地建议

### 7.1 目录建议

```text
app/backend/
  adapters/
    macro/
    market/
    filings/
    sentiment/
  services/
    normalize/
    scoring/
    compose/
  routes/
    unified.js
```

### 7.2 适配器接口（约束）

每个 adaptor 实现统一函数签名：

```ts
type AdapterResult<T> = {
  rows: T[]
  asOf: string
  source: string
  confidence: number
}
```

### 7.3 缓存策略

- 行情：`5~30s`
- 新闻与情绪：`30~120s`
- 宏观：`1h~24h`
- 财报/公告：`10m~1h`

## 8. 最小可用版本（MVP）

先做 6 个接口即可上线试运行：

- `GET /api/v1/market/snapshot`
- `GET /api/v1/macro/summary`
- `GET /api/v1/events/calendar`
- `GET /api/v1/company/filings`
- `GET /api/v1/flow/capital`
- `GET /api/v1/signals/trend-strength`

这样可以先支撑你说的“实时看盘 + 基本面过滤 + 避免过度交易”流程。

## 9. 合规与风险提醒

- 新闻与研报有版权和再分发限制，接口层要保留原始链接与来源。
- 部分交易所/终端 API 有商用和并发限制，必须加配额与审计日志。
- 投资建议输出需明确“仅供研究，不构成投资建议”。
