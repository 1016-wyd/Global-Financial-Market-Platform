# FinScope Backend Skeleton

一个可直接复用的 Express + Socket.IO 后端骨架，包含：
- HTTP API：健康检查、市场行情（catalog/assets/quotes）
- WebSocket：连接即推送快照、订阅房间、市场更新广播
- 数据源：Binance（24hr ticker）+ Stooq（CSV 日线）
- 统一错误处理与 404

## 运行

```bash
pnpm install
pnpm dev
```

默认监听：`http://localhost:8787`

## 环境变量

复制 `.env.example` 为 `.env`，按需修改：
- `PORT`：服务端口
- `CORS_ORIGIN`：CORS 允许的 origin（默认 `*`）

## API

- `GET /api/health`
- `GET /api/market/catalog`
- `GET /api/market/assets?limit=200&refresh=1`
- `POST /api/market/quotes` body: `{ "names": ["BTC","黄金"] }`

## WebSocket（Socket.IO）

连接后事件：
- 服务端 → 客户端：`market_snapshot`（数组）
- 服务端 → 客户端：`market_update`（数组）
- 服务端 → 客户端：`symbol_update`（单条，按房间推送）

客户端事件：
- `subscribe(room)` / `unsubscribe(room)`：room 支持 `id/name/symbol`
- `request_snapshot`
- `refresh_market`
