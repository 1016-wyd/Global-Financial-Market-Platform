import { Server } from "socket.io"

let io = null
let getMarketSnapshot = null
let triggerMarketRefresh = null

export function initWebSocket(server, opts = {}) {
  io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  })

  getMarketSnapshot = typeof opts.getMarketSnapshot === "function" ? opts.getMarketSnapshot : null
  triggerMarketRefresh = typeof opts.triggerMarketRefresh === "function" ? opts.triggerMarketRefresh : null

  io.on("connection", (socket) => {
    if (getMarketSnapshot) {
      try {
        socket.emit("market_snapshot", getMarketSnapshot())
      } catch {}
    }

    socket.on("subscribe", (room) => {
      const r = String(room || "").trim()
      if (!r) return
      socket.join(r)
    })

    socket.on("unsubscribe", (room) => {
      const r = String(room || "").trim()
      if (!r) return
      socket.leave(r)
    })

    socket.on("request_snapshot", () => {
      if (!getMarketSnapshot) return
      try {
        socket.emit("market_snapshot", getMarketSnapshot())
      } catch {}
    })

    socket.on("refresh_market", async () => {
      if (!triggerMarketRefresh) return
      try {
        await triggerMarketRefresh()
      } catch {}
    })
  })

  return io
}

export function broadcastMarketUpdate(data) {
  if (!io) return
  io.emit("market_update", data)
  if (Array.isArray(data)) {
    data.forEach((item) => {
      if (!item) return
      const rooms = new Set([item.symbol, item.name, item.id].map((x) => String(x || "").trim()).filter(Boolean))
      rooms.forEach((room) => {
        io.to(room).emit("symbol_update", item)
      })
    })
  }
}
