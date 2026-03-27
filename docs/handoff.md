# Handoff（快速接手）

目标：跨会话/换人接手时，不依赖聊天记录也能快速恢复上下文并继续开发。

## 项目概览

- 前端：Vite + React（目录：`app/frontend`）
- 后端：Node.js + Express + Socket.IO（目录：`app/backend`）
- 可复用后端骨架模板：`templates/finscope-backend-skeleton`

## 启动方式

### 后端

目录：`app/backend`

- 启动：`pnpm start`
- 开发：`pnpm dev`
- 默认端口：`8787`（可用 `PORT` 覆盖）
- Health：`GET http://localhost:8787/api/health`

说明：后端使用 pnpm workspace。根目录存在 `pnpm-workspace.yaml`，并允许 `better-sqlite3/esbuild` 执行安装脚本。

### 前端

目录：`app/frontend`

- 启动：`pnpm dev`
- 默认端口：`5173`（如被占用会自动递增）
- 本地预览：输出的 `http://localhost:517x/`

代理：Vite proxy 将 `/api` 转发到后端（默认 `http://localhost:8787`，可用 `VITE_API_TARGET` 覆盖），见 `app/frontend/vite.config.ts`。

## 核心接口（市场行情）

### HTTP

- `GET /api/market/catalog`
  - 返回市场标的目录（id/name/category/provider/symbol/sourceName/sourceUrl）
- `GET /api/market/assets`
  - 参数：`limit`（1..500，默认 200）、`refresh=1`、`category`、`q`、`names`（逗号分隔）
  - 返回：`{ items: MarketQuote[], meta: { cachedAt, error, count, cacheSize, refreshing } }`
- `POST /api/market/quotes`
  - body：`{ names: string[] }`
  - 返回：`{ items: MarketQuote[], meta: { cachedAt, error, count, cacheSize, refreshing } }`

MarketQuote 字段（后端返回为准）：
- `id`、`name`、`category`、`provider`、`symbol`
- `price`、`change`、`prevPrice`、`volume`、`high24h`、`low24h`
- `weekChange`、`monthChange`、`yearChange`
- `sourceName`、`sourceUrl`、`ts`

### WebSocket（Socket.IO）

后端 Socket.IO 初始化在 `app/backend/socket.js`，默认与 HTTP 同端口（`8787`）。

服务端 -> 客户端：
- `market_snapshot`：连接后立即推送当前缓存快照（数组）
- `market_update`：市场更新广播（数组）
- `symbol_update`：按房间推送单条（房间支持 `id/name/symbol`）

客户端 -> 服务端：
- `subscribe(room)` / `unsubscribe(room)`：加入/离开房间
- `request_snapshot`：请求一次快照
- `refresh_market`：请求服务端刷新行情

## 前端行情接入点

入口：`app/frontend/src/App.tsx`

- 行情刷新主 effect：`// Real-time price updates`
  - `isLive=true`：优先 Socket.IO 推送；断开时回退到 `POST /api/market/quotes` 轮询
  - 首次无本地 assets：会尝试 `GET /api/market/assets` 初始化列表

展示：`app/frontend/src/components/MarketTab.tsx` 负责展示/筛选/自定义分类；资产数据源来自 App 的 `assets`。

## 已有模板（后端骨架）

目录：`templates/finscope-backend-skeleton`

- Express + Socket.IO + market API + error middleware
- 可直接复制成新项目或作为新服务起点

## 已知注意事项

- 若运行环境无法访问外网行情源（Binance/Stooq），market 接口可能返回 `meta.error = upstream_unreachable`，items 为空。
