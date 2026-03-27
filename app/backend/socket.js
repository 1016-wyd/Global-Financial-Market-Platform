import { Server } from 'socket.io';

let io;
let getMarketSnapshot = null;
let triggerMarketRefresh = null;

export const initWebSocket = (server, opts = {}) => {
  io = new Server(server, {
    cors: {
      origin: '*', // For development
      methods: ['GET', 'POST']
    }
  });

  getMarketSnapshot = typeof opts.getMarketSnapshot === "function" ? opts.getMarketSnapshot : null;
  triggerMarketRefresh = typeof opts.triggerMarketRefresh === "function" ? opts.triggerMarketRefresh : null;

  io.on('connection', (socket) => {
    console.log(`[WS] Client connected: ${socket.id}`);

    if (getMarketSnapshot) {
      try {
        socket.emit('market_snapshot', getMarketSnapshot());
      } catch {}
    }

    // Client can join specific rooms to get targeted data
    socket.on('subscribe', (symbol) => {
      socket.join(symbol);
      console.log(`[WS] Client ${socket.id} subscribed to ${symbol}`);
    });

    socket.on('unsubscribe', (symbol) => {
      socket.leave(symbol);
      console.log(`[WS] Client ${socket.id} unsubscribed from ${symbol}`);
    });

    socket.on('request_snapshot', () => {
      if (!getMarketSnapshot) return;
      try {
        socket.emit('market_snapshot', getMarketSnapshot());
      } catch {}
    });

    socket.on('refresh_market', async () => {
      if (!triggerMarketRefresh) return;
      try {
        await triggerMarketRefresh();
      } catch {}
    });

    socket.on('disconnect', () => {
      console.log(`[WS] Client disconnected: ${socket.id}`);
    });
  });

  return io;
};

// Push market updates to connected clients
export const broadcastMarketUpdate = (data) => {
  if (!io) return;
  
  // Broadcast to all clients
  io.emit('market_update', data);
  
  // Also push to specific symbol rooms if needed
  if (Array.isArray(data)) {
    data.forEach(item => {
      if (!item) return;
      const rooms = new Set([item.symbol, item.name, item.id].map((x) => String(x || "").trim()).filter(Boolean));
      rooms.forEach((room) => {
        io.to(room).emit('symbol_update', item);
      });
    });
  }
};

export const broadcastOpinionUpdate = (data) => {
  if (!io) return;
  io.emit('opinion_update', data);
};
