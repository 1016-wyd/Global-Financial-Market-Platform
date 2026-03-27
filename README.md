# FinStar（全球金融行情监控平台）

FinStar 是一套面向交易者与研究者的“实时行情 + 信息聚合 + 因果分析/验证”平台：把行情、宏观事件与资讯流统一到一个可操作的分析界面里，做到“有真实数据就展示、无真实数据不胡编”。

## 功能概览

- 实时行情与 K 线：加密资产（Binance）、全球指数/大宗（Stooq）、A 股 K 线（Sina）。
- A 股特色数据：三市成交额、龙虎榜、北向资金（Eastmoney）。
- 资讯聚合：金十快讯、华尔街见闻快讯，支持前端实时流展示。
- 宏观面板：公开宏观数据汇总（含美联储资产负债表的真实数据拉取）。
- 分析引擎：内置方法库与结构化输出（因果链/结论/验证），支持多模态输入（文本/链接/文件 UI）。
- 信息验证（MVP）：事实风险、逻辑分析（可接 OpenAI）、偏见检测、可选简易回测评分。

## 技术架构

- 前端：Vite + React + TypeScript（组件化 UI，主题变量保证深/浅色一致性）
- 后端：Node.js + Express（多路由聚合数据源、清洗校验、统一 REST API）
- 数据源：Binance / Stooq / Sina / Eastmoney / Jin10 / WallStreetCN / FRED

## 快速开始（开发环境）

### 1) 安装依赖

在项目根目录执行：

```bash
pnpm install
```

### 2) 启动后端

```bash
pnpm dev:backend
```

后端默认端口：`http://localhost:8787`

### 3) 启动前端

```bash
pnpm dev:frontend
```

前端默认端口：`http://localhost:5173`

## 环境变量（后端）

后端环境变量示例文件在 [app/backend/.env.example](file:///Users/yangyang/Downloads/全球金融行情平台/app/backend/.env.example)。

常用字段：

- `PORT`：后端端口（默认 8787）
- `FINSCOPE_DATA_DIR`：本地数据目录
- `OPENAI_API_KEY`（可选）：用于信息验证的“逻辑检查”接入 OpenAI（未配置时使用离线兜底分析）

建议做法：

1. 复制 `app/backend/.env.example` 为 `app/backend/.env`
2. 按需填写 `OPENAI_API_KEY` 等字段（不要提交到仓库）

## API 接口速查

以下路径均以后端 `http://localhost:8787` 为基准。

### 行情（Market）

- `GET /api/market/features/summary`
  - 返回：主要指数 + VIX + 三市成交额（真实来源优先）
- `GET /api/market/features/kline?symbol=...&timeframe=1d&limit=120`
  - 说明：优先 Binance（加密）；A 股走 Sina；其他品种走 Stooq；并写入本地缓存
- `GET /api/market/features/quotes?symbol=...`
- `GET /api/market/features/depth?symbol=...`（仅加密）
- `GET /api/market/features/indicators?symbol=...&timeframe=1d`

示例：

```bash
curl "http://localhost:8787/api/market/features/kline?symbol=000001&timeframe=1d&limit=60"
```

### A 股特色（AShare）

- `GET /api/ashare/turnover`：沪深京三市成交额（Eastmoney 汇总）
- `GET /api/ashare/longhu`：龙虎榜（Eastmoney 数据中心）
- `GET /api/ashare/northbound`：北向资金（Eastmoney）

### 资讯/研报/公告/日历（Opinion）

- `GET /api/opinion/stream?limit=20`：金十 + 华尔街见闻快讯聚合流（混合少量兜底）
- `GET /api/opinion/reports?limit=10`：研报列表（Eastmoney）
- `GET /api/opinion/announcements?limit=10`：公告列表（聚合源）
- `GET /api/opinion/calendar`：宏观日历（Jin10）

### 宏观公开数据（Public Data）

- `GET /api/public-data/summary`
  - 含：美联储资产负债表（FRED WALCL）、利率窗口等

### 因果分析（Causal）

- `GET /api/causal/methods`：方法库
- `GET /api/causal/knowledge-base`：因果相关性知识库（支持关键词/资产/标签/方向/置信度过滤）
- `POST /api/causal/analyze`：结构化因果分析（模拟/占位实现，可扩展接入真实 LLM 与多模态处理）

### 信息验证（Validator MVP）

- `POST /api/validator/analyze`
  - 入参：
    - `text: string`
    - `enable_backtest?: boolean`
  - 出参：`fact / logic / bias / backtest / final_score`

示例：

```bash
curl -X POST "http://localhost:8787/api/validator/analyze" \
  -H "Content-Type: application/json" \
  -d '{"text":"据说这个策略一定赚钱，因此所有人都应该使用","enable_backtest":true}'
```

## 目录结构

```text
app/
  backend/        Node.js + Express 后端
  frontend/       Vite + React + TS 前端
docs/             交接/说明文档
uploads/          上传文件（分析引擎多模态输入）
```

## 数据源说明（重要）

本项目会调用多个第三方公开接口/页面数据。不同数据源在稳定性、权限、限流方面差异很大：

- 生产级接入建议优先使用官方 OpenAPI（例如：东方财富/同花顺 OpenAPI、Wind/巨潮资讯数据分发、金十订阅等）。
- 若第三方源不可用，前端会对“无真实数据”进行空态展示，而不是展示伪造数据。

## 常见问题

- 前端打不开：确认前端服务在 `5173` 端口启动。
- 后端接口 404：确认后端服务在 `8787` 端口启动，且前端代理配置正常。
- 逻辑检查不走 OpenAI：确认后端 `OPENAI_API_KEY` 已配置到 `app/backend/.env` 中。
