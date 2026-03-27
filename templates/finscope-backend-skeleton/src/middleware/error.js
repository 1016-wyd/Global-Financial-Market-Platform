export function notFoundHandler(_req, res) {
  res.status(404).json({ error: "Endpoint Not Found" })
}

export function errorHandler(err, _req, res, _next) {
  const status = Number(err?.status) || 500
  const message = String(err?.message || "Internal Server Error")
  const payload = { error: message }
  if (process.env.NODE_ENV !== "production" && err?.stack) payload.stack = String(err.stack)
  res.status(status).json(payload)
}
