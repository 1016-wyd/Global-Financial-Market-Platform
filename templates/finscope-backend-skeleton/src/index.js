import http from "http"
import express from "express"
import cors from "cors"
import dotenv from "dotenv"
import { initWebSocket, broadcastMarketUpdate } from "./socket.js"
import { notFoundHandler, errorHandler } from "./middleware/error.js"
import createMarketRouter from "./routes/market.js"
import { MARKET_CATALOG } from "./data/marketCatalog.js"
import { createMarketCache, refreshMarketQuotes } from "./services/market.js"

dotenv.config()

const app = express()
app.use(cors({ origin: String(process.env.CORS_ORIGIN || "*") }))
app.use(express.json({ limit: "1mb" }))

const marketCache = createMarketCache()

app.get("/api/health", (_req, res) => {
  res.json({ ok: true })
})

app.use(
  "/api/market",
  createMarketRouter({
    cache: marketCache,
    broadcastMarketUpdate,
  })
)

app.use(notFoundHandler)
app.use(errorHandler)

const port = Number.parseInt(String(process.env.PORT || "8787"), 10) || 8787
const server = http.createServer(app)

initWebSocket(server, {
  getMarketSnapshot: () => Array.from(marketCache.byId.values()),
  triggerMarketRefresh: () => refreshMarketQuotes(MARKET_CATALOG, marketCache, broadcastMarketUpdate),
})

server.listen(port, () => {
  process.stdout.write(`finscope-backend-skeleton listening on http://localhost:${port}\n`)
})

