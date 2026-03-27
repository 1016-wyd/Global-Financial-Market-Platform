import express from "express"
import cors from "cors"
import fs from "fs/promises"
import { existsSync } from "node:fs"
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)


// Added features
import http from 'http'
import { initWebSocket, broadcastMarketUpdate, broadcastOpinionUpdate } from './socket.js'
import { errorHandler, notFoundHandler } from './middleware/error.js'
import marketRouter from './routes/market.js'
import userRouter from './routes/user.js'
import strategyRouter from './routes/strategy.js'
import opinionRouter from './routes/opinion.js'
import libraryRouter from "./routes/library.js"
import publicDataRouter from "./routes/publicData.js"
import causalRouter from "./routes/causal.js"
import analysisMethodsRouter from "./routes/analysisMethods.js"
import ashareRouter from "./routes/ashare.js"
import validatorRouter from "./routes/validator.js"
import db from "./db.js"
import { fetchSinaKline } from "./utils/scrapers.js"
import { getMacroSummaryCacheState, getMarketSummaryCacheState } from "./services/runtimeState.js"
import { causalOptionCatalog } from "./services/causalCatalog.js"
import { fetchEastmoneyReports } from "./utils/scrapers.js"
import { cachedAsync, invalidateCacheKey } from "./utils/requestCache.js"

const app = express()
app.use(cors())
function createJsonBodyParser(limitBytes) {
  return (req, res, next) => {
    const method = String(req.method || "").toUpperCase()
    if (method === "GET" || method === "HEAD") {
      next()
      return
    }
    const ct = String(req.headers["content-type"] || "").toLowerCase()
    const isJson = ct.includes("application/json") || ct.includes("+json")
    if (!isJson) {
      next()
      return
    }

    let size = 0
    const chunks = []
    req.on("data", (chunk) => {
      size += chunk.length
      if (size > limitBytes) {
        res.status(413).json({ error: "body_too_large" })
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim()
        req.body = raw ? JSON.parse(raw) : {}
        next()
      } catch {
        res.status(400).json({ error: "invalid_json" })
      }
    })
    req.on("error", () => {
      res.status(400).json({ error: "invalid_body" })
    })
  }
}

app.use(createJsonBodyParser(30 * 1024 * 1024))

// Register routes
app.use('/market', marketRouter)
app.use('/user', userRouter)
app.use('/strategy', strategyRouter)
app.use('/opinion', opinionRouter)
app.use('/library', libraryRouter)
app.use('/analysis', analysisMethodsRouter)

function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(String(v ?? ""), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function nowHHmm() {
  const d = new Date()
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${hh}:${mm}`
}

function isoToHHmm(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return nowHHmm()
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${hh}:${mm}`
}

async function readJson(fileUrl, fallback) {
  try {
    const raw = await fs.readFile(fileUrl, "utf8")
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

async function writeJson(fileUrl, data) {
  const pretty = JSON.stringify(data, null, 2)
  const filePath = fileURLToPath(fileUrl)
  const dirPath = path.dirname(filePath)
  await fs.mkdir(dirPath, { recursive: true })
  const tmpPath = `${filePath}.tmp.${Date.now()}`
  await fs.writeFile(tmpPath, pretty, "utf8")
  await fs.rename(tmpPath, filePath)
}

const SOURCE_CHECKLIST_PATH = path.resolve(__dirname, "../../docs/source-api-checklist-template.csv")
const SOURCE_CHECKLIST_OVERRIDE_STORE_URL = new URL("./.finscope_data/source_checklist_overrides.json", import.meta.url)
const FACTOR_INPUT_RULE_STORE_URL = new URL("./.finscope_data/factor_input_rules.json", import.meta.url)
const SOURCE_CHECKLIST_CACHE_TTL_MS = 20_000
const sourceChecklistCache = {
  expiresAt: 0,
  value: null,
}
const factorRuleCache = {
  expiresAt: 0,
  value: null,
}

function parseCsvLine(line) {
  const out = []
  let cur = ""
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === "\"") {
      if (inQuotes && line[i + 1] === "\"") {
        cur += "\""
        i += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }
    if (ch === "," && !inQuotes) {
      out.push(cur)
      cur = ""
      continue
    }
    cur += ch
  }
  out.push(cur)
  return out.map((x) => String(x || "").trim())
}

function parseBoolLoose(v) {
  const s = String(v ?? "").trim().toLowerCase()
  return s === "1" || s === "true" || s === "yes" || s === "y"
}

function parseOptionalBool(v) {
  if (v === undefined || v === null || v === "") return null
  if (typeof v === "boolean") return v
  if (typeof v === "number") return v !== 0
  const s = String(v).trim().toLowerCase()
  if (["1", "true", "yes", "y"].includes(s)) return true
  if (["0", "false", "no", "n"].includes(s)) return false
  return null
}

function trustTierRank(tier) {
  const t = String(tier || "").trim().toUpperCase()
  if (t === "T1") return 1
  if (t === "T2") return 2
  if (t === "T3") return 3
  return 9
}

function normalizeTrustTier(v, fallback = null) {
  const t = String(v || "").trim().toUpperCase()
  if (t === "T1" || t === "T2" || t === "T3") return t
  return fallback
}

function normalizePriorityCode(v, fallback = null) {
  const p = String(v || "").trim().toUpperCase()
  if (/^P\d{1,2}$/.test(p)) return p
  return fallback
}

function invalidateSourceChecklistCache() {
  sourceChecklistCache.expiresAt = 0
  sourceChecklistCache.value = null
}

function sanitizeSourceOverrideInput(raw, keepSourceId = false) {
  const sourceId = String(raw?.sourceId || raw?.source_id || "").trim().toLowerCase()
  if (!sourceId) return null
  const enabled = parseOptionalBool(raw?.enabled)
  const trustTier = normalizeTrustTier(raw?.trustTier || raw?.trust_tier || "", null)
  const priority = normalizePriorityCode(raw?.priority, null)
  const owner = String(raw?.owner || "").trim().slice(0, 64)
  const notes = String(raw?.notes || "").trim().slice(0, 240)
  const out = {
    sourceId,
    enabled,
    trustTier,
    priority,
    owner: owner || null,
    notes: notes || null,
    updatedAt: Number(raw?.updatedAt) || Date.now(),
    updatedBy: String(raw?.updatedBy || "").trim().slice(0, 40) || "manual",
  }
  if (!keepSourceId) {
    // keep shape stable for persistent store
    return out
  }
  return out
}

function hasOwnField(obj, key) {
  return Boolean(obj && Object.prototype.hasOwnProperty.call(obj, key))
}

async function readSourceChecklistOverrides() {
  const payload = await readJson(SOURCE_CHECKLIST_OVERRIDE_STORE_URL, { items: [], updatedAt: 0 }).catch(() => ({ items: [], updatedAt: 0 }))
  const items = Array.isArray(payload?.items) ? payload.items : []
  const cleaned = []
  const seen = new Set()
  for (let i = 0; i < items.length; i++) {
    const row = sanitizeSourceOverrideInput(items[i], true)
    if (!row || seen.has(row.sourceId)) continue
    const hasAny =
      row.enabled !== null ||
      row.trustTier !== null ||
      row.priority !== null ||
      Boolean(row.owner) ||
      Boolean(row.notes)
    if (!hasAny) continue
    seen.add(row.sourceId)
    cleaned.push(row)
  }
  return {
    updatedAt: Number(payload?.updatedAt) || 0,
    items: cleaned,
  }
}

async function writeSourceChecklistOverrides(items) {
  const cleaned = []
  const seen = new Set()
  for (let i = 0; i < items.length; i++) {
    const row = sanitizeSourceOverrideInput(items[i], true)
    if (!row || seen.has(row.sourceId)) continue
    const hasAny =
      row.enabled !== null ||
      row.trustTier !== null ||
      row.priority !== null ||
      Boolean(row.owner) ||
      Boolean(row.notes)
    if (!hasAny) continue
    seen.add(row.sourceId)
    cleaned.push(row)
  }
  await writeJson(SOURCE_CHECKLIST_OVERRIDE_STORE_URL, {
    updatedAt: Date.now(),
    items: cleaned,
  })
  invalidateSourceChecklistCache()
  return cleaned
}

function patchSourceOverrideRecord(sourceId, current, input) {
  const clearRaw = hasOwnField(input, "clear") ? parseOptionalBool(input.clear) : null
  if (clearRaw === true) return { ok: true, clear: true, next: null }
  if (clearRaw === null && hasOwnField(input, "clear")) return { ok: false, error: "invalid_clear" }

  const next = current
    ? { ...current }
    : {
      sourceId,
      enabled: null,
      trustTier: null,
      priority: null,
      owner: null,
      notes: null,
      updatedAt: Date.now(),
      updatedBy: "api",
    }
  let touched = 0

  if (hasOwnField(input, "enabled")) {
    const enabled = parseOptionalBool(input.enabled)
    if (enabled === null) return { ok: false, error: "invalid_enabled" }
    next.enabled = enabled
    touched += 1
  }

  if (hasOwnField(input, "trustTier") || hasOwnField(input, "trust_tier")) {
    const tier = normalizeTrustTier(input.trustTier || input.trust_tier || "", null)
    if (!tier) return { ok: false, error: "invalid_trust_tier" }
    next.trustTier = tier
    touched += 1
  }

  if (hasOwnField(input, "priority")) {
    const priority = normalizePriorityCode(input.priority, null)
    if (!priority) return { ok: false, error: "invalid_priority" }
    next.priority = priority
    touched += 1
  }

  if (hasOwnField(input, "owner")) {
    next.owner = String(input.owner || "").trim().slice(0, 64) || null
    touched += 1
  }

  if (hasOwnField(input, "notes")) {
    next.notes = String(input.notes || "").trim().slice(0, 240) || null
    touched += 1
  }

  if (!touched) return { ok: false, error: "no_patch_fields" }
  next.updatedAt = Date.now()
  next.updatedBy = "api"
  return { ok: true, clear: false, next }
}

function applySourceOverrides(rows, overrides) {
  const map = new Map()
  const list = Array.isArray(overrides) ? overrides : []
  for (let i = 0; i < list.length; i++) {
    const row = sanitizeSourceOverrideInput(list[i], true)
    if (!row) continue
    map.set(row.sourceId, row)
  }

  const merged = []
  for (let i = 0; i < rows.length; i++) {
    const base = rows[i]
    const sourceId = String(base?.source_id || "").trim().toLowerCase()
    const override = map.get(sourceId) || null
    const next = { ...base }
    if (override) {
      if (override.enabled !== null) next.enabled = override.enabled ? "true" : "false"
      if (override.trustTier) next.trust_tier = override.trustTier
      if (override.priority) next.priority = override.priority
      if (override.owner) next.owner = override.owner
      if (override.notes) next.notes = override.notes
      next.__override = {
        sourceId: override.sourceId,
        enabled: override.enabled,
        trustTier: override.trustTier,
        priority: override.priority,
        owner: override.owner,
        notes: override.notes,
        updatedAt: override.updatedAt,
        updatedBy: override.updatedBy,
      }
    } else {
      next.__override = null
    }
    merged.push(next)
  }
  return { rows: merged, map }
}

function envVarKeyBase(sourceId) {
  return String(sourceId || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
}

function parseSourceChecklistCsv(raw) {
  const lines = String(raw || "")
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter((x) => x && !x.startsWith("#"))
  if (!lines.length) return []
  const header = parseCsvLine(lines[0])
  const rows = []
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i])
    const row = {}
    for (let c = 0; c < header.length; c++) {
      row[header[c]] = cols[c] ?? ""
    }
    row.__row = i + 1
    rows.push(row)
  }
  return rows
}

async function readSourceChecklist() {
  if (sourceChecklistCache.value && Date.now() < sourceChecklistCache.expiresAt) {
    return sourceChecklistCache.value
  }
  try {
    const raw = await fs.readFile(SOURCE_CHECKLIST_PATH, "utf8")
    const baseRows = parseSourceChecklistCsv(raw)
    const overrides = await readSourceChecklistOverrides()
    const merged = applySourceOverrides(baseRows, overrides.items)
    const knownIds = new Set(baseRows.map((x) => String(x?.source_id || "").trim().toLowerCase()).filter(Boolean))
    const unmatchedSourceIds = overrides.items
      .map((x) => String(x.sourceId || "").trim().toLowerCase())
      .filter((x) => x && !knownIds.has(x))
    const result = {
      ok: true,
      rows: merged.rows,
      path: SOURCE_CHECKLIST_PATH,
      overrides: {
        count: overrides.items.length,
        updatedAt: overrides.updatedAt || null,
        unmatchedSourceIds,
      },
    }
    sourceChecklistCache.value = result
    sourceChecklistCache.expiresAt = Date.now() + SOURCE_CHECKLIST_CACHE_TTL_MS
    return result
  } catch {
    const result = { ok: false, rows: [], path: SOURCE_CHECKLIST_PATH, overrides: { count: 0, updatedAt: null, unmatchedSourceIds: [] } }
    sourceChecklistCache.value = result
    sourceChecklistCache.expiresAt = Date.now() + 2000
    return result
  }
}

function validateSourceRow(row) {
  const issues = []
  const must = ["source_id", "source_name", "layer", "priority", "api_base_url", "api_path", "method", "auth_type", "fields_needed", "trust_tier"]
  for (const key of must) {
    if (!String(row?.[key] || "").trim()) issues.push({ code: "missing_field", field: key })
  }

  const enabled = parseBoolLoose(row?.enabled)
  const authType = String(row?.auth_type || "").trim().toLowerCase()
  const apiSecret = String(row?.api_key_or_token || "").trim()
  if (enabled && (authType === "apikey" || authType === "bearer" || authType === "oauth" || authType === "session") && !apiSecret) {
    issues.push({ code: "auth_missing_secret", field: "api_key_or_token" })
  }

  const layer = String(row?.layer || "").trim()
  if (!["大面", "中面", "小面"].includes(layer)) issues.push({ code: "invalid_layer", field: "layer", value: layer })

  const method = String(row?.method || "").trim().toUpperCase()
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) issues.push({ code: "invalid_method", field: "method", value: method })

  const tier = String(row?.trust_tier || "").trim().toUpperCase()
  if (!["T1", "T2", "T3"].includes(tier)) issues.push({ code: "invalid_trust_tier", field: "trust_tier", value: tier })

  const cross = String(row?.cross_verify_with || "").trim()
  if (enabled && !cross) issues.push({ code: "missing_cross_verify", field: "cross_verify_with" })

  return { enabled, issues, pass: issues.length === 0 }
}

function findSourceTrustByName(name, checklistRows) {
  const n = String(name || "").trim().toLowerCase()
  if (!n) return { verified: false, trustTier: "T3", sourceId: null }
  const row = checklistRows.find((x) => {
    const id = String(x?.source_id || "").trim().toLowerCase()
    const en = String(x?.source_name || "").trim().toLowerCase()
    return n === id || n === en
  })
  if (!row) return { verified: false, trustTier: "T3", sourceId: null }
  const tier = String(row.trust_tier || "T3").trim().toUpperCase()
  return { verified: true, trustTier: ["T1", "T2", "T3"].includes(tier) ? tier : "T3", sourceId: String(row.source_id || "").trim() || null }
}

function csvToObjects(csvText, maxRows = 20) {
  const lines = String(csvText || "").split(/\r?\n/).filter(Boolean)
  if (lines.length < 2) return []
  const header = parseCsvLine(lines[0])
  const rows = []
  for (let i = 1; i < lines.length && rows.length < maxRows; i++) {
    const cols = parseCsvLine(lines[i])
    const item = {}
    for (let c = 0; c < header.length; c++) item[header[c]] = cols[c] ?? ""
    rows.push(item)
  }
  return rows
}

function findArrayDeep(v, depth = 0) {
  if (depth > 3) return null
  if (Array.isArray(v)) return v
  if (!v || typeof v !== "object") return null
  for (const key of Object.keys(v)) {
    const hit = findArrayDeep(v[key], depth + 1)
    if (hit) return hit
  }
  return null
}

function detectDataTypeFromContentType(contentType, url) {
  const ct = String(contentType || "").toLowerCase()
  const u = String(url || "").toLowerCase()
  if (ct.includes("json")) return "json"
  if (ct.includes("xml") || ct.includes("rss") || ct.includes("atom")) return "rss"
  if (ct.includes("csv") || u.endsWith(".csv") || u.includes("csv=")) return "csv"
  if (u.includes("rss") || u.includes("feed")) return "rss"
  return "text"
}

async function fetchPublicSourceSnapshot({ url, method = "GET", timeoutMs = 8000, sourceName = "unknown" }) {
  const ctrl = new AbortController()
  const startedAt = Date.now()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(url, {
      method,
      signal: ctrl.signal,
      headers: { "user-agent": "FinScopeBackend/0.1", accept: "application/json,text/csv,application/xml,text/xml,text/plain,*/*" },
    })
    const latencyMs = Date.now() - startedAt
    const contentType = String(r.headers.get("content-type") || "")
    const text = await r.text()
    if (!r.ok) {
      return {
        ok: false,
        status: r.status,
        latencyMs,
        contentType,
        dataType: detectDataTypeFromContentType(contentType, url),
        records: 0,
        sample: [],
        error: `HTTP_${r.status}`,
      }
    }

    const dataType = detectDataTypeFromContentType(contentType, url)
    if (dataType === "json") {
      let parsed = null
      try { parsed = JSON.parse(text) } catch {}
      const arr = findArrayDeep(parsed)
      const sample = Array.isArray(arr)
        ? arr.slice(0, 5)
        : parsed && typeof parsed === "object"
          ? [parsed]
          : []
      return {
        ok: true,
        status: r.status,
        latencyMs,
        contentType,
        dataType: "json",
        records: Array.isArray(arr) ? arr.length : sample.length,
        sample,
      }
    }
    if (dataType === "rss") {
      const parsed = parseRss(text, { src: sourceName, region: "全球" })
      const sample = parsed.slice(0, 8).map((x) => ({
        title: x.title,
        link: x.link,
        ts: x.ts,
        src: x.src,
      }))
      return {
        ok: true,
        status: r.status,
        latencyMs,
        contentType,
        dataType: "rss",
        records: parsed.length,
        sample,
      }
    }
    if (dataType === "csv") {
      const parsed = csvToObjects(text, 12)
      return {
        ok: true,
        status: r.status,
        latencyMs,
        contentType,
        dataType: "csv",
        records: parsed.length,
        sample: parsed,
      }
    }

    return {
      ok: true,
      status: r.status,
      latencyMs,
      contentType,
      dataType: "text",
      records: text ? 1 : 0,
      sample: [{ preview: String(text || "").slice(0, 300) }],
    }
  } catch (e) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - startedAt,
      contentType: null,
      dataType: "unknown",
      records: 0,
      sample: [],
      error: e?.name === "AbortError" ? "timeout" : "network_error",
    }
  } finally {
    clearTimeout(timer)
  }
}

function getDataDirUrl() {
  const envDir = String(process.env.FINSCOPE_DATA_DIR || "").trim()
  const dirPath = envDir ? path.resolve(envDir) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".finscope_data")
  return pathToFileURL(dirPath.endsWith(path.sep) ? dirPath : `${dirPath}${path.sep}`)
}

function sanitizeProfileId(v) {
  const s = String(v || "").trim()
  if (!s) return null
  if (s.length > 64) return null
  if (!/^[a-zA-Z0-9_-]+$/.test(s)) return null
  return s
}

function sanitizeEmail(v) {
  const s = String(v || "").trim().toLowerCase()
  if (!s) return null
  if (s.length > 160) return null
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return null
  return s
}

function hashPassword(password, saltHex) {
  const salt = Buffer.from(String(saltHex || ""), "hex")
  const key = scryptSync(String(password || ""), salt, 32)
  return key.toString("hex")
}

function verifyPassword(password, saltHex, hashHex) {
  try {
    const a = Buffer.from(hashPassword(password, saltHex), "hex")
    const b = Buffer.from(String(hashHex || ""), "hex")
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
  } catch {
    return false
  }
}

async function readUsersStore() {
  const storeUrl = new URL("./.finscope_data/users.json", import.meta.url)
  return await readJson(storeUrl, { users: [] })
}

async function writeUsersStore(users) {
  const storeUrl = new URL("./.finscope_data/users.json", import.meta.url)
  await writeJson(storeUrl, { users })
}

async function readSessionsStore() {
  const storeUrl = new URL("./.finscope_data/sessions.json", import.meta.url)
  return await readJson(storeUrl, { sessions: {} })
}

async function writeSessionsStore(sessions) {
  const storeUrl = new URL("./.finscope_data/sessions.json", import.meta.url)
  await writeJson(storeUrl, { sessions })
}

async function readNewsIngestStore() {
  const storeUrl = new URL("./.finscope_data/news_ingest.json", import.meta.url)
  return await readJson(storeUrl, { items: [] })
}

async function writeNewsIngestStore(items) {
  const storeUrl = new URL("./.finscope_data/news_ingest.json", import.meta.url)
  await writeJson(storeUrl, { items })
}

function getBearerToken(req) {
  const h = String(req.get("authorization") || "")
  const m = h.match(/^Bearer\s+(.+)$/i)
  return m ? m[1].trim() : null
}

async function authUserFromReq(req) {
  const token = getBearerToken(req)
  if (!token) return null
  const sessStore = await readSessionsStore()
  const sessions = sessStore && typeof sessStore === "object" && sessStore.sessions && typeof sessStore.sessions === "object" ? sessStore.sessions : {}
  const sess = sessions[token]
  if (!sess) return null
  const expiresAt = Number(sess.expiresAt || 0)
  if (!expiresAt || Date.now() > expiresAt) return null
  const userId = String(sess.userId || "")
  if (!userId) return null
  const userStore = await readUsersStore()
  const users = Array.isArray(userStore?.users) ? userStore.users : []
  const user = users.find((u) => String(u.id) === userId)
  if (!user) return null
  return { id: String(user.id), email: String(user.email) }
}

function normalizeAssetsItems(input) {
  const arr = Array.isArray(input) ? input : []
  const items = []
  for (const raw of arr.slice(0, 200)) {
    if (!raw || typeof raw !== "object") continue
    const id = String(raw.id || "").trim()
    const name = String(raw.name || "").trim()
    if (!name) continue
    const category = String(raw.category || "").trim() || "未分类"
    const provider = String(raw.provider || "").trim()
    const symbol = String(raw.symbol || "").trim()
    const price = Number(raw.price)
    const change = raw.change === undefined ? undefined : Number(raw.change)
    const volume = raw.volume === undefined ? undefined : Number(raw.volume)
    const high24h = raw.high24h === undefined ? undefined : Number(raw.high24h)
    const low24h = raw.low24h === undefined ? undefined : Number(raw.low24h)
    const weekChange = raw.weekChange === undefined || raw.weekChange === null ? undefined : Number(raw.weekChange)
    const monthChange = raw.monthChange === undefined || raw.monthChange === null ? undefined : Number(raw.monthChange)
    const yearChange = raw.yearChange === undefined || raw.yearChange === null ? undefined : Number(raw.yearChange)
    const sourceName = String(raw.sourceName || "").trim()
    const sourceUrl = String(raw.sourceUrl || "").trim()
    items.push({
      ...(id ? { id: id.slice(0, 80) } : {}),
      name: name.slice(0, 80),
      category: category.slice(0, 24),
      ...(provider ? { provider: provider.slice(0, 24) } : {}),
      ...(symbol ? { symbol: symbol.slice(0, 40) } : {}),
      price: Number.isFinite(price) ? price : 0,
      ...(Number.isFinite(change) ? { change } : {}),
      ...(Number.isFinite(volume) ? { volume } : {}),
      ...(Number.isFinite(high24h) ? { high24h } : {}),
      ...(Number.isFinite(low24h) ? { low24h } : {}),
      ...(Number.isFinite(weekChange) ? { weekChange } : {}),
      ...(Number.isFinite(monthChange) ? { monthChange } : {}),
      ...(Number.isFinite(yearChange) ? { yearChange } : {}),
      ...(sourceName ? { sourceName: sourceName.slice(0, 40) } : {}),
      ...(sourceUrl ? { sourceUrl: sourceUrl.slice(0, 240) } : {}),
    })
  }
  return items
}

const NEWS_SOURCES = [
  "CoinDesk",
  "CoinMarketCap",
  "律动BlockBeats",
  "非小号",
  "金十数据",
  "Followin",
  "OKX",
  "路透社",
  "彭博社",
  "华尔街日报",
  "CNBC",
  "新华社",
  "财联社",
  "第一财经",
]

const NEWS_TAGS = ["热门", "宏观", "链闻", "商品", "外汇", "政策", "地缘", "央行", "科技"]
const NEWS_REGIONS = ["全球", "美国", "欧洲", "亚太", "中国", "日本", "中东"]
const NEWS_FACTORS = ["货币政策", "经济数据", "资金流向", "供需数据", "监管政策", "技术升级", "企业财报", "地缘政治", "市场情绪", "链上异动"]
const AFFECTED = ["BTC", "ETH", "SOL", "DOGE", "XRP", "黄金", "白银", "中国黄金", "中国白银", "美原油", "布伦特原油", "美元指数", "纳斯达克", "标普500", "沪深300", "上证综指", "离岸人民币", "铜", "天然气"]

const MARKET_CATALOG = [
  { id: "btc", name: "BTC", category: "加密货币", provider: "binance", symbol: "BTCUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { id: "eth", name: "ETH", category: "加密货币", provider: "binance", symbol: "ETHUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { id: "sol", name: "SOL", category: "加密货币", provider: "binance", symbol: "SOLUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { id: "avax", name: "AVAX", category: "加密货币", provider: "binance", symbol: "AVAXUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { id: "doge", name: "DOGE", category: "加密货币", provider: "binance", symbol: "DOGEUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { id: "xrp", name: "XRP", category: "加密货币", provider: "binance", symbol: "XRPUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { id: "bnb", name: "BNB", category: "加密货币", provider: "binance", symbol: "BNBUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { id: "ada", name: "ADA", category: "加密货币", provider: "binance", symbol: "ADAUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },
  { id: "dot", name: "DOT", category: "加密货币", provider: "binance", symbol: "DOTUSDT", sourceName: "Binance", sourceUrl: "https://www.binance.com" },

  { id: "gold", name: "黄金", category: "贵金属", provider: "stooq", symbol: "xauusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "silver", name: "白银", category: "贵金属", provider: "stooq", symbol: "xagusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "platinum", name: "铂金", category: "贵金属", provider: "stooq", symbol: "xptusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "palladium", name: "钯金", category: "贵金属", provider: "stooq", symbol: "xpdusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "china_gold", name: "中国黄金", category: "贵金属", provider: "stooq", symbol: "600489.cn", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "china_silver", name: "中国白银", category: "贵金属", provider: "stooq", symbol: "002716.cn", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  { id: "wti", name: "美原油", category: "能源", provider: "stooq", symbol: "cl.f", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "brent", name: "布伦特原油", category: "能源", provider: "stooq", symbol: "brent.f", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "natgas", name: "天然气", category: "能源", provider: "stooq", symbol: "ng.f", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  { id: "nasdaq", name: "纳斯达克", category: "指数", provider: "stooq", symbol: "^ndq", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "sp500", name: "标普500", category: "指数", provider: "stooq", symbol: "^spx", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "dow", name: "道琼斯", category: "指数", provider: "stooq", symbol: "^dji", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "hsi", name: "恒生指数", category: "指数", provider: "stooq", symbol: "^hsi", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "csi300", name: "沪深300", category: "指数", provider: "stooq", symbol: "2846.hk", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "sse", name: "上证综指", category: "指数", provider: "stooq", symbol: "^shc", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "chinext", name: "创业板指", category: "指数", provider: "stooq", symbol: "399330.cn", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "nikkei", name: "日经225", category: "指数", provider: "stooq", symbol: "^nkx", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "dax", name: "德国DAX", category: "指数", provider: "stooq", symbol: "^dax", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "ftse", name: "富时100", category: "指数", provider: "stooq", symbol: "^ukx", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  { id: "dxy", name: "美元指数", category: "外汇", provider: "stooq", symbol: "dx.f", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "eurusd", name: "欧元美元", category: "外汇", provider: "stooq", symbol: "eurusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "gbpusd", name: "英镑美元", category: "外汇", provider: "stooq", symbol: "gbpusd", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "usdjpy", name: "美元日元", category: "外汇", provider: "stooq", symbol: "usdjpy", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "usdcny", name: "离岸人民币", category: "外汇", provider: "stooq", symbol: "usdcny", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  { id: "gld", name: "GLD黄金ETF", category: "基金/ETF", provider: "stooq", symbol: "gld.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "slv", name: "SLV白银ETF", category: "基金/ETF", provider: "stooq", symbol: "slv.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "iwm", name: "IWM罗素ETF", category: "基金/ETF", provider: "stooq", symbol: "iwm.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "eem", name: "EEM新兴ETF", category: "基金/ETF", provider: "stooq", symbol: "eem.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },

  { id: "aapl", name: "AAPL", category: "股票", provider: "stooq", symbol: "aapl.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "msft", name: "MSFT", category: "股票", provider: "stooq", symbol: "msft.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "nvda", name: "NVDA", category: "股票", provider: "stooq", symbol: "nvda.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "tsla", name: "TSLA", category: "股票", provider: "stooq", symbol: "tsla.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "amzn", name: "AMZN", category: "股票", provider: "stooq", symbol: "amzn.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "googl", name: "GOOGL", category: "股票", provider: "stooq", symbol: "googl.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
  { id: "meta", name: "META", category: "股票", provider: "stooq", symbol: "meta.us", sourceName: "Stooq", sourceUrl: "https://stooq.com" },
]

const marketIndexByName = new Map(MARKET_CATALOG.map((x) => [x.name, x]))
const marketCache = {
  byId: new Map(),
  lastFetchedAt: 0,
  isRefreshing: false,
  lastError: null,
}

const marketHistory = new Map()

function clampNum(n, min, max, fallback) {
  const x = Number(n)
  if (!Number.isFinite(x)) return fallback
  return Math.max(min, Math.min(max, x))
}

function toNum(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function pctDelta(now, past) {
  if (!Number.isFinite(now) || !Number.isFinite(past) || past === 0) return null
  return ((now - past) / past) * 100
}

function historyPush(id, price, ts) {
  if (!Number.isFinite(price)) return
  const arr = marketHistory.get(id) || []
  arr.push({ ts, price })
  const cutoff = ts - 400 * 24 * 60 * 60 * 1000
  while (arr.length > 0 && arr[0].ts < cutoff) arr.shift()
  if (arr.length > 3000) arr.splice(0, arr.length - 3000)
  marketHistory.set(id, arr)
}

function pctFromHistory(id, tsNow, deltaMs) {
  const arr = marketHistory.get(id)
  if (!arr || arr.length < 2) return null
  const target = tsNow - deltaMs
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i].ts <= target) {
      return pctDelta(arr[arr.length - 1].price, arr[i].price)
    }
  }
  return null
}

async function fetchBinance24hr(symbols) {
  if (!symbols.length) return []
  const u = new URL("https://api.binance.com/api/v3/ticker/24hr")
  u.searchParams.set("symbols", JSON.stringify(symbols))
  const data = await fetchJsonWithTimeout(u, 9000, { accept: "application/json" })
  return Array.isArray(data) ? data : []
}

async function fetchStooqOne(symbol) {
  const u = new URL("https://stooq.com/q/d/l/")
  u.searchParams.set("s", symbol)
  u.searchParams.set("i", "d")
  const text = await fetchCsvTailWithTimeout(u, 12000, 2)
  const lines = String(text || "").trim().split(/\r?\n/)
  if (lines.length < 2) return null
  const cols = lines[lines.length - 1].split(",").map((x) => x.trim())
  if (cols.length < 5) return null
  const [_date, open, high, low, close, volume] = cols
  if (close === "N/D") return null
  const n = (x) => {
    const v = Number(x)
    return Number.isFinite(v) ? v : null
  }
  return {
    symbol: String(symbol),
    open: n(open),
    high: n(high),
    low: n(low),
    close: n(close),
    volume: n(volume),
  }
}

async function refreshMarketQuotes(entries) {
  if (marketCache.isRefreshing) return
  marketCache.isRefreshing = true
  marketCache.lastError = null
  const tsNow = Date.now()
  let guardDone = false
  const guard = setTimeout(() => {
    if (guardDone) return
    marketCache.lastError = "market_timeout"
    marketCache.isRefreshing = false
  }, 20000)
  try {
    const uniq = new Map()
    for (const e of entries) uniq.set(e.id, e)
    const list = Array.from(uniq.values())

    const binance = list.filter((x) => x.provider === "binance")
    const stooq = list.filter((x) => x.provider === "stooq")

    const [bRes, sRes] = await Promise.allSettled([
      fetchBinance24hr(binance.map((x) => x.symbol)),
      Promise.allSettled(stooq.map((x) => fetchStooqOne(x.symbol))),
    ])

    const bArr = bRes.status === "fulfilled" ? bRes.value : []
    const sArr = sRes.status === "fulfilled"
      ? sRes.value.filter((x) => x.status === "fulfilled").map((x) => x.value).filter(Boolean)
      : []

    const bBySymbol = new Map(bArr.map((x) => [String(x.symbol || ""), x]))
    const sBySymbol = new Map(sArr.map((x) => [String(x.symbol || ""), x]))

    let updatedCount = 0
    const newAlerts = []
    for (const e of list) {
      let q = null
      if (e.provider === "binance") {
        const r = bBySymbol.get(e.symbol)
        if (r) {
          const price = toNum(r.lastPrice)
          const change = toNum(r.priceChangePercent)
          const volume = toNum(r.quoteVolume)
          const high24h = toNum(r.highPrice)
          const low24h = toNum(r.lowPrice)
          q = { price, change, volume, high24h, low24h }
        }
      }
      if (e.provider === "stooq") {
        const r = sBySymbol.get(e.symbol)
        if (r) {
          const price = toNum(r.close)
          const change = r.open && r.close ? pctDelta(r.close, r.open) : null
          const volume = toNum(r.volume)
          const high24h = toNum(r.high)
          const low24h = toNum(r.low)
          q = { price, change, volume, high24h, low24h }
        }
      }
      if (!q || q.price === null) continue

      const prev = marketCache.byId.get(e.id)
      const change = q.change === null || q.change === undefined ? null : +clampNum(q.change, -500, 500, q.change).toFixed(2)
      
      // Abnormal Alert Detection
      if (prev && prev.price && Math.abs(pctDelta(q.price, prev.price)) > 2) {
        newAlerts.push({
          id: `alert_${Date.now()}_${e.id}`,
          symbol: e.symbol,
          name: e.name,
          type: "大幅波动",
          desc: `${e.name} 价格变动超过 2%`,
          change: `${pctDelta(q.price, prev.price).toFixed(2)}%`,
          severity: Math.abs(pctDelta(q.price, prev.price)) > 5 ? "high" : "medium",
          timestamp: Date.now()
        })
      }

      marketCache.byId.set(e.id, {
        id: e.id,
        name: e.name,
        category: e.category,
        provider: e.provider,
        symbol: e.symbol,
        price: q.price,
        change,
        volume: q.volume,
        high24h: q.high24h,
        low24h: q.low24h,
        prevPrice: prev && Number.isFinite(prev.price) ? prev.price : null,
        sourceName: e.sourceName,
        sourceUrl: e.sourceUrl,
        ts: tsNow,
      })
      historyPush(e.id, q.price, tsNow)
      updatedCount += 1
    }

    for (const e of list) {
      const it = marketCache.byId.get(e.id)
      if (!it) continue
      const weekChange = pctFromHistory(e.id, tsNow, 7 * 24 * 60 * 60 * 1000)
      const monthChange = pctFromHistory(e.id, tsNow, 30 * 24 * 60 * 60 * 1000)
      const yearChange = pctFromHistory(e.id, tsNow, 365 * 24 * 60 * 60 * 1000)
      marketCache.byId.set(e.id, {
        ...it,
        weekChange: weekChange === null ? null : +clampNum(weekChange, -200, 200, weekChange).toFixed(2),
        monthChange: monthChange === null ? null : +clampNum(monthChange, -400, 400, monthChange).toFixed(2),
        yearChange: yearChange === null ? null : +clampNum(yearChange, -800, 800, yearChange).toFixed(2),
      })
    }

    marketCache.lastFetchedAt = tsNow
    if (updatedCount === 0) {
      const anyUpstreamOk = (bRes.status === "fulfilled" && bArr.length > 0) || (sRes.status === "fulfilled" && sArr.length > 0)
      marketCache.lastError = anyUpstreamOk ? "upstream_empty" : "upstream_unreachable"
    }
    
    // Broadcast updates to WebSocket clients
    broadcastMarketUpdate(Array.from(marketCache.byId.values()))
    if (newAlerts.length > 0) {
      broadcastOpinionUpdate(newAlerts) // Reusing broadcastOpinionUpdate for now or add a new one
    }
  } catch {
    marketCache.lastError = "market_failed"
  } finally {
    guardDone = true
    clearTimeout(guard)
    marketCache.isRefreshing = false
  }
}

function pick(arr, rnd) {
  return arr[Math.floor(rnd() * arr.length)]
}

function makeRng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function generateNewsPool(count = 0) {
  return []
}

let newsPool = generateNewsPool()

const RSS_FEEDS = [
  { src: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/?outputType=xml", region: "全球" },
  { src: "CoinTelegraph", url: "https://cointelegraph.com/rss", region: "全球" },
  { src: "Reuters Top", url: "https://feeds.reuters.com/reuters/topNews", region: "全球" },
  { src: "Reuters Markets", url: "https://feeds.reuters.com/reuters/marketsNews", region: "全球" },
  { src: "Reuters Business", url: "https://feeds.reuters.com/reuters/businessNews", region: "全球" },
  { src: "CNBC", url: "https://www.cnbc.com/id/10000664/device/rss/rss.html", region: "美国" },
  { src: "Yahoo Finance", url: "https://finance.yahoo.com/news/rssindex", region: "全球" },
  { src: "CryptoSlate", url: "https://cryptoslate.com/feed/", region: "全球" },
  { src: "The Defiant", url: "https://thedefiant.io/feed/", region: "全球" },
  { src: "BBC Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml", region: "欧洲" },
  { src: "Investing", url: "https://www.investing.com/rss/news.rss", region: "全球" },
  { src: "MarketWatch", url: "https://www.marketwatch.com/rss/topstories", region: "美国" },
  { src: "CoinMarketCap", url: "https://coinmarketcap.com/headlines/news/rss/", region: "全球" },
  { src: "The Block", url: "https://www.theblock.co/rss.xml", region: "全球" },
  { src: "Decrypt", url: "https://decrypt.co/feed", region: "全球" },
  { src: "Bitcoin Magazine", url: "https://bitcoinmagazine.com/.rss/full/", region: "全球" },
  { src: "IMF", url: "https://www.imf.org/en/News/RSS?language=eng", region: "全球" },
  { src: "World Bank", url: "https://www.worldbank.org/en/news/all?format=rss", region: "全球" },
  { src: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml", region: "美国" },
  { src: "SEC Press", url: "https://www.sec.gov/rss/news/press.xml", region: "美国" },
  { src: "ECB Press", url: "https://www.ecb.europa.eu/press/rss/press.xml", region: "欧洲" },
  { src: "Jin10", url: "https://www.jin10.com/flash_newest.xml", region: "中国" },
  { src: "WallStreetCN", url: "https://wallstreetcn.com/rss", region: "中国" },
]

const CALENDAR_RSS = [
  { src: "ForexFactory", url: "https://www.forexfactory.com/ff_calendar_thisweek.xml" },
  { src: "Investing.com", url: "https://www.investing.com/rss/news_2.rss" },
]

const calendarCache = {
  items: [],
  lastFetchedAt: 0,
  isRefreshing: false,
}

async function refreshCalendar() {
  if (calendarCache.isRefreshing) return
  calendarCache.isRefreshing = true
  try {
    const results = await Promise.allSettled(CALENDAR_RSS.map(f => fetchWithTimeout(f.url, 10000)))
    const flattened = []
    for (const r of results) {
      if (r.status === "fulfilled") {
        const xml = r.value
        const items = xml.match(/<item[\s\S]*?<\/item>/g) || []
        for (const block of items) {
          const title = decodeHtml(extractBetween(block, "<title>", "</title>") || "")
          const pubDate = extractBetween(block, "<pubDate>", "</pubDate>") || ""
          const ts = pubDate ? new Date(pubDate).getTime() : Date.now()
          if (title) {
            flattened.push({
              id: `cal_${ts}_${Math.random().toString(16).slice(2)}`,
              name: title,
              time: hhmmFromMs(ts),
              date: new Date(ts).toLocaleDateString("zh-CN"),
              importance: title.includes("High") || title.includes("CPI") || title.includes("Fed") ? "极高" : "中",
              affectedAssets: inferAssetFromText(title) ? [inferAssetFromText(title)] : ["BTC", "黄金"],
              source: "Global Calendar",
              description: title,
            })
          }
        }
      }
    }
    if (flattened.length) {
      calendarCache.items = flattened.sort((a, b) => b.ts - a.ts).slice(0, 100)
      calendarCache.lastFetchedAt = Date.now()
    }
  } catch (e) {
    console.error("Calendar refresh failed", e)
  } finally {
    calendarCache.isRefreshing = false
  }
}

refreshCalendar()
setInterval(refreshCalendar, 10 * 60 * 1000)

const rssCache = {
  items: [],
  ingested: [],
  lastFetchedAt: 0,
  isRefreshing: false,
  lastError: null,
}

const publicHubCache = {
  generatedAt: 0,
  key: "",
  data: null,
  lastError: null,
}

function extractBetween(s, startTag, endTag) {
  const a = s.indexOf(startTag)
  if (a < 0) return null
  const b = s.indexOf(endTag, a + startTag.length)
  if (b < 0) return null
  return s.slice(a + startTag.length, b)
}

function decodeHtml(text) {
  if (!text) return ""
  let s = text
    .replaceAll("<![CDATA[", "")
    .replaceAll("]]>", "")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", "\"")
    .replaceAll("&#39;", "'")
    .trim()

  s = s.replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
    const code = parseInt(hex, 16)
    if (!Number.isFinite(code)) return ""
    try { return String.fromCodePoint(code) } catch { return "" }
  })
  s = s.replace(/&#(\d+);/g, (_m, dec) => {
    const code = parseInt(dec, 10)
    if (!Number.isFinite(code)) return ""
    try { return String.fromCodePoint(code) } catch { return "" }
  })
  return s
}

function parseRss(xml, feedMeta) {
  const items = []
  const itemBlocks = xml.match(/<item[\s\S]*?<\/item>/g) || []
  for (const block of itemBlocks) {
    const titleRaw = extractBetween(block, "<title>", "</title>") || ""
    const linkRaw = extractBetween(block, "<link>", "</link>") || ""
    const pubRaw =
      extractBetween(block, "<pubDate>", "</pubDate>") ||
      extractBetween(block, "<dc:date>", "</dc:date>") ||
      extractBetween(block, "<published>", "</published>") ||
      extractBetween(block, "<updated>", "</updated>") ||
      ""
    const title = decodeHtml(titleRaw)
    const link = decodeHtml(linkRaw)
    const ts = pubRaw ? new Date(decodeHtml(pubRaw)).getTime() : Date.now()
    items.push({
      id: `rss_${feedMeta.src}_${ts}_${Math.random().toString(16).slice(2)}`,
      title,
      link,
      src: feedMeta.src,
      region: feedMeta.region || "全球",
      ts: Number.isFinite(ts) ? ts : Date.now(),
    })
  }

  const entryBlocks = xml.match(/<entry[\s\S]*?<\/entry>/g) || []
  for (const block of entryBlocks) {
    const titleRaw = extractBetween(block, "<title>", "</title>") || ""
    const updatedRaw = extractBetween(block, "<updated>", "</updated>") || extractBetween(block, "<published>", "</published>") || ""
    const title = decodeHtml(titleRaw)
    const hrefMatch = block.match(/<link[^>]*href="([^"]+)"[^>]*\/?>/i)
    const link = hrefMatch ? decodeHtml(hrefMatch[1]) : ""
    const ts = updatedRaw ? new Date(decodeHtml(updatedRaw)).getTime() : Date.now()
    items.push({
      id: `atom_${feedMeta.src}_${ts}_${Math.random().toString(16).slice(2)}`,
      title,
      link,
      src: feedMeta.src,
      region: feedMeta.region || "全球",
      ts: Number.isFinite(ts) ? ts : Date.now(),
    })
  }

  return items
}

function classifyNews(title) {
  const t = (title || "").toLowerCase()
  const hit = (kw) => t.includes(kw)
  const isMacro = hit("cpi") || hit("pmi") || hit("gdp") || hit("inflation") || hit("rate") || hit("fed") || hit("央行") || hit("降息") || hit("加息") || hit("美联储")
  const isGeo = hit("war") || hit("iran") || hit("israel") || hit("中东") || hit("地缘") || hit("sanction") || hit("制裁")
  const isCrypto = hit("bitcoin") || hit("btc") || hit("ethereum") || hit("eth") || hit("crypto") || hit("defi") || hit("sol") || hit("meme") || hit("token") || hit("链上")
  const isCommodity = hit("oil") || hit("wti") || hit("brent") || hit("gold") || hit("silver") || hit("原油") || hit("黄金") || hit("白银")
  const isFx = hit("dollar") || hit("usd") || hit("eur") || hit("jpy") || hit("外汇") || hit("汇率")
  const isTech = hit("ai") || hit("nvidia") || hit("apple") || hit("microsoft") || hit("科技") || hit("gpu")

  const tag = isMacro ? "宏观" : isGeo ? "地缘" : isCrypto ? "链闻" : isCommodity ? "商品" : isFx ? "外汇" : isTech ? "科技" : "热门"
  const impact = isMacro || isGeo ? "高" : isCrypto || isCommodity ? "中" : "低"
  const weight = impact === "极高" ? 5 : impact === "高" ? 4 : impact === "中" ? 3 : 2
  const factorType = isMacro ? "经济数据" : isGeo ? "地缘政治" : isCrypto ? "链上异动" : isCommodity ? "供需数据" : isFx ? "宏观事件" : isTech ? "产业动态" : "市场情绪"

  const categories = []
  for (const a of AFFECTED) {
    if (a.length >= 2 && (t.includes(a.toLowerCase()) || title.includes(a))) categories.push(a)
    if (categories.length >= 3) break
  }

  return { tag, impact, weight, factorType, categories: categories.length ? categories : ["BTC"] }
}

async function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController()
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { ctrl.abort() } catch {}
      reject(new Error("timeout"))
    }, ms)
  })
  try {
    const r = await Promise.race([fetch(url, { signal: ctrl.signal, headers: { "user-agent": "FinScopeBackend/0.1" } }), timeout])
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.text()
  } finally {
    clearTimeout(timer)
  }
}

async function fetchCsvTailWithTimeout(url, ms, maxLines) {
  const ctrl = new AbortController()
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { ctrl.abort() } catch {}
      reject(new Error("timeout"))
    }, ms)
  })
  try {
    const r = await Promise.race([fetch(url, { signal: ctrl.signal, headers: { "user-agent": "FinScopeBackend/0.1", accept: "text/csv" } }), timeout])
    if (!r.ok) return null
    if (!r.body) return null
    const run = async () => {
      const dec = new TextDecoder("utf-8")
      let buf = ""
      let header = null
      const tail = []
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true })
        let idx
        while ((idx = buf.indexOf("\n")) >= 0) {
          const rawLine = buf.slice(0, idx)
          buf = buf.slice(idx + 1)
          const line = rawLine.replace(/\r$/, "")
          if (!line) continue
          if (!header) {
            header = line
            continue
          }
          tail.push(line)
          if (tail.length > maxLines) tail.shift()
        }
      }
      const last = dec.decode()
      if (last) buf += last
      const finalLine = buf.replace(/\r$/, "").trim()
      if (finalLine) {
        if (!header) header = finalLine
        else {
          tail.push(finalLine)
          if (tail.length > maxLines) tail.shift()
        }
      }
      if (!header) return null
      return [header, ...tail].join("\n")
    }
    return await Promise.race([run(), timeout])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function refreshRssNews() {
  if (rssCache.isRefreshing) return
  rssCache.isRefreshing = true
  rssCache.lastError = null
  try {
    const envFeedsRaw = String(process.env.NEWS_RSS_FEEDS || "").trim()
    const envFeeds = []
    if (envFeedsRaw) {
      for (const part of envFeedsRaw.split(";").map((s) => s.trim()).filter(Boolean)) {
        const [src, url, region] = part.split(",").map((s) => s.trim())
        if (src && url) envFeeds.push({ src, url, region: region || "全球" })
      }
    }
    const feeds = envFeeds.length ? envFeeds : RSS_FEEDS

    const results = await Promise.allSettled(
      feeds.map(async (f) => {
        const xml = await fetchWithTimeout(f.url, 12000)
        return parseRss(xml, f)
      })
    )

    const flattened = []
    for (const r of results) {
      if (r.status === "fulfilled") flattened.push(...r.value)
    }

    const uniq = new Map()
    for (const it of flattened) {
      const key = `${it.src}:${it.title}:${it.link}`
      if (!uniq.has(key)) uniq.set(key, it)
    }

    const mapped = Array.from(uniq.values())
      .filter((i) => i.title)
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 3000)
      .map((i, idx) => {
        const c = classifyNews(i.title)
        return {
          id: i.id,
          rank: idx + 1,
          title: i.title,
          time: isoToHHmm(i.ts),
          src: i.src,
          tag: c.tag,
          categories: c.categories,
          weight: c.weight,
          region: i.region,
          impact: c.impact,
          affectedAssets: c.categories,
          factorType: c.factorType,
          link: i.link,
          ts: i.ts,
        }
      })

    rssCache.items = mapped.length ? mapped : rssCache.items
    rssCache.lastFetchedAt = Date.now()
    if (!mapped.length) {
      rssCache.lastError = "rss_empty"
    }
  } catch (e) {
    rssCache.lastError = "rss_failed"
  } finally {
    rssCache.isRefreshing = false
  }
}

refreshRssNews()
setInterval(() => { refreshRssNews() }, 2 * 60 * 1000)

readNewsIngestStore()
  .then((stored) => {
    const items = Array.isArray(stored?.items) ? stored.items : []
    rssCache.ingested = items.slice(0, 3000)
  })
  .catch(() => {})

const dataSources = [
  { id: "coinglass", name: "Coinglass", category: "crypto", url: "https://www.coinglass.com", status: "online", updateFreq: "分钟级", reliability: 5, icon: "🔮", color: "#6366f1", description: "衍生品数据：爆仓、多空比、资金费率、持仓量、交易所分布等（需API/抓取配置）", dataTypes: ["资金费率", "多空比", "爆仓清算", "持仓量", "交易所分布", "巨鲸指标"] },
  { id: "cmc", name: "CoinMarketCap", category: "crypto", url: "https://coinmarketcap.com", status: "online", updateFreq: "分钟级", reliability: 4, icon: "📊", color: "#06b6d4", description: "加密市场概览与币种行情（需API Key）", dataTypes: ["市场概览", "币种行情", "涨跌榜", "交易量", "市值占比"] },
  { id: "blockbeats", name: "律动 BlockBeats", category: "news", url: "https://www.theblockbeats.info", status: "online", updateFreq: "分钟级", reliability: 4, icon: "📰", color: "#a855f7", description: "华语区快讯、深度文章与研报聚合（需抓取/订阅）", dataTypes: ["快讯推送", "深度文章", "项目研报", "融资动态", "监管政策"] },
  { id: "feixiaohao", name: "非小号", category: "crypto", url: "https://www.feixiaohao.com", status: "delayed", updateFreq: "分钟级", reliability: 3, icon: "🪙", color: "#22c55e", description: "加密行情与交易对数据（需抓取/授权）", dataTypes: ["币种行情", "交易对", "交易所数据", "涨跌榜"] },
  { id: "jin10", name: "金十数据", category: "macro", url: "https://www.jin10.com", status: "online", updateFreq: "秒级", reliability: 4, icon: "⚡", color: "#f59e0b", description: "宏观快讯与数据日历（需订阅/接口）", dataTypes: ["快讯推送", "宏观事件", "经济数据", "央行动态", "数据日历"] },
  { id: "followin", name: "Followin", category: "news", url: "https://followin.io", status: "online", updateFreq: "分钟级", reliability: 3, icon: "🧭", color: "#38bdf8", description: "加密头条与快讯聚合（需抓取/接口）", dataTypes: ["头条", "快讯", "热度排行", "KOL观点"] },
  { id: "okx-events", name: "OKX 未来事件", category: "exchange", url: "https://www.okx.com", status: "online", updateFreq: "分钟级", reliability: 4, icon: "📅", color: "#94a3b8", description: "交易相关未来事件（如CPI/利率决议/上新等）（需抓取/接口）", dataTypes: ["未来事件", "宏观日历", "交易所公告"] },
  { id: "openbb", name: "OpenBB", category: "macro", url: "https://openbb.co", status: "delayed", updateFreq: "按需", reliability: 4, icon: "🧩", color: "#ef4444", description: "OpenBB 数据平台（后端已提供通用代理接口，需配置 OPENBB_BASE_URL / OPENBB_API_KEY）", dataTypes: ["宏观", "股票", "加密", "外汇", "商品", "研报/资讯"] },
]

function sourceCategoryLabel(category) {
  if (category === "crypto") return "加密数据"
  if (category === "macro") return "宏观财经"
  if (category === "news") return "新闻媒体"
  if (category === "exchange") return "交易所"
  if (category === "policy") return "政策/监管"
  if (category === "research") return "研报/终端"
  return "综合"
}

function normalizeSourceCategoryFromGroup(group) {
  const g = String(group || "").toLowerCase()
  if (g.includes("快讯") || g.includes("媒体") || g.includes("国际视角") || g.includes("社区")) return "news"
  if (g.includes("交易") || g.includes("短线")) return "exchange"
  if (g.includes("宏观") || g.includes("利率") || g.includes("债券")) return "macro"
  if (g.includes("公告") || g.includes("监管")) return "policy"
  if (g.includes("终端") || g.includes("量化") || g.includes("研报")) return "research"
  return "macro"
}

function buildDataSourceItems() {
  const liveMap = new Map(dataSources.map((item) => [item.id, item]))
  const catalogItems = Array.isArray(causalOptionCatalog?.informationSources) ? causalOptionCatalog.informationSources : []
  const envMap = {
    coinglass: Boolean(String(process.env.COINGLASS_API_KEY || "").trim()),
    cmc: Boolean(String(process.env.CMC_API_KEY || "").trim()),
    openbb: Boolean(String(process.env.OPENBB_BASE_URL || "").trim()),
    jin10: Boolean(String(process.env.JIN10_FEED_URL || "").trim()),
    followin: Boolean(String(process.env.FOLLOWIN_FEED_URL || "").trim()),
    feixiaohao: Boolean(String(process.env.FEIXIAOHAO_FEED_URL || "").trim()),
    blockbeats: Boolean(String(process.env.BLOCKBEATS_FEED_URL || "").trim()),
    "okx-events": Boolean(String(process.env.OKX_EVENTS_URL || "").trim()),
    pbc: Boolean(String(process.env.PBOC_BALANCE_SHEET_URL || "").trim() || String(process.env.PBOC_LPR_URL || "").trim()),
  }
  const apiPathMap = {
    coinglass: ["/api/coinglass/summary"],
    cmc: ["/api/cmc/proxy/*"],
    openbb: ["/api/openbb/*"],
    jin10: ["/api/opinion/stream", "/api/opinion/calendar"],
    wscn: ["/api/opinion/stream"],
    cls: ["/api/opinion/stream"],
    cninfo: ["/api/opinion/announcements"],
    report_platform: ["/api/opinion/reports"],
    "okx-events": ["/api/okx/future-events"],
    eastmoney: ["/api/ashare/turnover", "/api/ashare/longhu", "/api/ashare/northbound"],
    pbc: ["/api/public-data/summary"],
    fomc: ["/api/public-data/summary"],
    stats: ["/api/public-data/summary"],
    chinamoney: ["/api/public-data/summary"],
    trading_economics: ["/api/public-data/summary"],
  }

  const merged = []
  const seen = new Set()

  for (const live of dataSources) {
    seen.add(live.id)
    merged.push({
      id: live.id,
      name: live.name,
      nameEn: live.name,
      category: live.category,
      categoryLabel: sourceCategoryLabel(live.category),
      group: "live",
      status: live.status,
      access: envMap[live.id] ? "configured" : live.status === "online" ? "builtin" : "optional",
      updateFreq: live.updateFreq,
      reliability: live.reliability,
      url: live.url,
      icon: live.icon,
      color: live.color,
      description: live.description,
      coverage: live.dataTypes,
      apiPaths: apiPathMap[live.id] || [],
      from: "live_registry",
    })
  }

  for (const item of catalogItems) {
    if (seen.has(item.id)) continue
    const category = normalizeSourceCategoryFromGroup(item.group)
    const configured = Boolean(envMap[item.id])
    merged.push({
      id: item.id,
      name: item.label,
      nameEn: item.label,
      category,
      categoryLabel: sourceCategoryLabel(category),
      group: item.group,
      status: configured ? "configured" : "catalog_only",
      access: configured ? "configured" : "manual",
      updateFreq: "按源决定",
      reliability: 3,
      url: null,
      icon: "🧭",
      color: "#64748b",
      description: item.description,
      coverage: [item.group],
      apiPaths: apiPathMap[item.id] || [],
      from: "catalog",
    })
  }

  return merged
}

const coinglassSummary = {
  liquidations: [
    { period: "1h", total: 12.4, longLiq: 7.1, shortLiq: 5.3 },
    { period: "4h", total: 48.2, longLiq: 29.4, shortLiq: 18.8 },
    { period: "24h", total: 132.6, longLiq: 82.5, shortLiq: 50.1 },
    { period: "7d", total: 612.3, longLiq: 388.2, shortLiq: 224.1 },
  ],
  longShortRatio: [
    { symbol: "BTC", ratio: 1.18, longPct: 54, shortPct: 46 },
    { symbol: "ETH", ratio: 1.07, longPct: 52, shortPct: 48 },
    { symbol: "SOL", ratio: 0.92, longPct: 48, shortPct: 52 },
  ],
  fundingRates: [
    { exchange: "Binance", symbol: "BTCUSDT", rate: 0.00012, nextFunding: "02:00" },
    { exchange: "OKX", symbol: "BTC-USDT-SWAP", rate: 0.00018, nextFunding: "02:00" },
    { exchange: "Bybit", symbol: "ETHUSDT", rate: -0.00008, nextFunding: "02:00" },
  ],
}

const cmcOverviewFallback = {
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
  meta: {
    sourceStatus: "fallback",
    configured: false,
  },
}

function fearGreedLabelFromScore(score) {
  if (score >= 75) return "极度贪婪"
  if (score >= 55) return "贪婪"
  if (score >= 45) return "中性"
  if (score >= 25) return "恐惧"
  return "极度恐惧"
}

function hhmmFromMs(ms) {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return "--:--"
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${hh}:${mm}`
}

async function fetchJsonWithTimeout(url, ms, headers) {
  const ctrl = new AbortController()
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { ctrl.abort() } catch {}
      reject(new Error("timeout"))
    }, ms)
  })
  try {
    const r = await Promise.race([fetch(url, { signal: ctrl.signal, headers }), timeout])
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.json()
  } finally {
    clearTimeout(timer)
  }
}

const coinglassCache = {
  data: null,
  lastFetchedAt: 0,
  isRefreshing: false,
  lastError: null,
}

async function refreshCoinglassSummary() {
  if (coinglassCache.isRefreshing) return
  const apiKey = String(process.env.COINGLASS_API_KEY || "").trim()
  if (!apiKey) return
  coinglassCache.isRefreshing = true
  coinglassCache.lastError = null
  try {
    const base = String(process.env.COINGLASS_BASE_URL || "https://open-api-v4.coinglass.com").trim()
    const headers = { accept: "application/json", "CG-API-KEY": apiKey }

    const frUrl = new URL("/api/futures/funding-rate/exchange-list", base.endsWith("/") ? base : `${base}/`)
    const fr = await fetchJsonWithTimeout(frUrl, 8000, headers)
    const frData = Array.isArray(fr?.data) ? fr.data : []

    const pickFunding = (sym) => {
      const row = frData.find((x) => String(x?.symbol || "").toUpperCase() === sym)
      const list = Array.isArray(row?.stablecoin_margin_list) ? row.stablecoin_margin_list : []
      const wanted = ["Binance", "OKX", "Bybit"]
      const picked = []
      for (const ex of wanted) {
        const it = list.find((z) => String(z?.exchange || "") === ex)
        if (it) picked.push(it)
      }
      const fallback = picked.length ? picked : list.slice(0, 3)
      return fallback.map((it) => ({
        exchange: String(it.exchange || ""),
        symbol: `${sym}USDT`,
        rate: Number(it.funding_rate || 0),
        nextFunding: hhmmFromMs(Number(it.next_funding_time || 0)),
      }))
    }

    const fundingRates = [...pickFunding("BTC"), ...pickFunding("ETH")].slice(0, 6)

    const lsFetchOne = async (sym) => {
      const u = new URL("/api/futures/global-long-short-account-ratio/history", base.endsWith("/") ? base : `${base}/`)
      u.searchParams.set("exchange", "Binance")
      u.searchParams.set("symbol", `${sym}USDT`)
      u.searchParams.set("interval", "4h")
      u.searchParams.set("limit", "1")
      const js = await fetchJsonWithTimeout(u, 8000, headers)
      const arr = Array.isArray(js?.data) ? js.data : []
      const last = arr[arr.length - 1]
      const longPct = Number(last?.global_account_long_percent || 0)
      const shortPct = Number(last?.global_account_short_percent || 0)
      const ratio = Number(last?.global_account_long_short_ratio || 0)
      return {
        symbol: sym,
        ratio: Number.isFinite(ratio) && ratio > 0 ? ratio : (shortPct > 0 ? longPct / shortPct : 0),
        longPct: Math.round(longPct),
        shortPct: Math.round(shortPct),
      }
    }

    const longShortRatio = await Promise.allSettled(["BTC", "ETH", "SOL"].map((s) => lsFetchOne(s)))
      .then((list) => list.filter((x) => x.status === "fulfilled").map((x) => x.value))

    const liqUrl = new URL("/api/futures/liquidation/coin-list", base.endsWith("/") ? base : `${base}/`)
    liqUrl.searchParams.set("exchange", "Binance")
    const liq = await fetchJsonWithTimeout(liqUrl, 8000, headers)
    const liqArr = Array.isArray(liq?.data) ? liq.data : []
    const sum = (k) => liqArr.reduce((s, x) => s + Number(x?.[k] || 0), 0)
    const toM = (v) => v / 1e6
    const total1h = sum("liquidation_usd_1h")
    const long1h = sum("long_liquidation_usd_1h")
    const short1h = sum("short_liquidation_usd_1h")
    const total4h = sum("liquidation_usd_4h")
    const long4h = sum("long_liquidation_usd_4h")
    const short4h = sum("short_liquidation_usd_4h")
    const total24h = sum("liquidation_usd_24h")
    const long24h = sum("long_liquidation_usd_24h")
    const short24h = sum("short_liquidation_usd_24h")

    const liquidations = [
      { period: "1h", total: toM(total1h), longLiq: toM(long1h), shortLiq: toM(short1h) },
      { period: "4h", total: toM(total4h), longLiq: toM(long4h), shortLiq: toM(short4h) },
      { period: "24h", total: toM(total24h), longLiq: toM(long24h), shortLiq: toM(short24h) },
      { period: "7d", total: toM(total24h * 7), longLiq: toM(long24h * 7), shortLiq: toM(short24h * 7) },
    ].map((x) => ({
      period: x.period,
      total: Number.isFinite(x.total) ? +x.total.toFixed(1) : 0,
      longLiq: Number.isFinite(x.longLiq) ? +x.longLiq.toFixed(1) : 0,
      shortLiq: Number.isFinite(x.shortLiq) ? +x.shortLiq.toFixed(1) : 0,
    }))

    coinglassCache.data = { fundingRates, longShortRatio, liquidations }
    coinglassCache.lastFetchedAt = Date.now()
  } catch (e) {
    coinglassCache.lastError = "coinglass_failed"
  } finally {
    coinglassCache.isRefreshing = false
  }
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true })
})

function safeTableCount(tableName) {
  try {
    const row = db.prepare(`SELECT COUNT(1) AS c FROM ${tableName}`).get()
    return row && Number.isFinite(Number(row.c)) ? Number(row.c) : 0
  } catch {
    return null
  }
}

app.get("/api/system/status", async (_req, res) => {
  const opinionStore = await readOpinionStore().catch(() => ({ items: [] }))
  const newsIngestStore = await readNewsIngestStore().catch(() => ({ items: [] }))
  res.json({
    ok: true,
    generatedAt: Date.now(),
    services: {
      rssNews: {
        cachedItems: Array.isArray(rssCache.items) ? rssCache.items.length : 0,
        ingestedItems: Array.isArray(rssCache.ingested) ? rssCache.ingested.length : 0,
        lastFetchedAt: rssCache.lastFetchedAt || null,
        lastError: rssCache.lastError || null,
      },
      coinglass: {
        lastFetchedAt: coinglassCache.lastFetchedAt || null,
        lastError: coinglassCache.lastError || null,
      },
      opinionRefresh: {
        running: Boolean(opinionRefreshState.running),
        lastAt: opinionRefreshState.lastAt || null,
        lastError: opinionRefreshState.lastError || null,
      },
      marketSummaryCache: getMarketSummaryCacheState(),
      macroSummaryCache: getMacroSummaryCacheState(),
    },
    stores: {
      opinionItems: Array.isArray(opinionStore?.items) ? opinionStore.items.length : 0,
      newsIngestItems: Array.isArray(newsIngestStore?.items) ? newsIngestStore.items.length : 0,
    },
    database: {
      evidenceItems: safeTableCount("evidence_items"),
      analysisMethods: safeTableCount("analysis_methods"),
      causalHypotheses: safeTableCount("causal_hypotheses"),
      verifyRuns: safeTableCount("verify_runs"),
      klines: safeTableCount("klines"),
      users: safeTableCount("user_profiles"),
    },
    routes: {
      market: true,
      strategy: true,
      opinion: true,
      library: true,
      publicData: true,
      causal: true,
      ashare: true,
      validator: true,
      analysis: true,
      user: true,
    },
  })
})

app.get("/api/news", (req, res) => {
  const limit = clampInt(req.query.limit, 1, 500, 60)
  const cursor = clampInt(req.query.cursor, 0, Number.MAX_SAFE_INTEGER, 0)
  const refresh = String(req.query.refresh || "") === "1"
  if (refresh) refreshRssNews()

  const q = String(req.query.q ?? "").trim().toLowerCase()
  const tag = String(req.query.tag ?? "").trim()
  const region = String(req.query.region ?? "").trim()
  const src = String(req.query.src ?? "").trim()

  if (!rssCache.lastFetchedAt || Date.now() - rssCache.lastFetchedAt > 3 * 60 * 1000) refreshRssNews()

  let list = Array.isArray(rssCache.items) ? rssCache.items.slice() : []
  const ingest = rssCache.ingested && rssCache.ingested.length ? rssCache.ingested : []
  if (ingest.length) list = [...ingest, ...list]
  if (q) list = list.filter((n) => String(n.title || "").toLowerCase().includes(q) || String(n.src || "").toLowerCase().includes(q))
  if (src && src !== "all") list = list.filter((n) => String(n.src || "") === src)
  if (tag && tag !== "all") list = list.filter((n) => n.tag === tag)
  if (region && region !== "全球") list = list.filter((n) => n.region === region)

  const start = cursor
  const end = Math.min(start + limit, list.length)
  const items = list.slice(start, end)
  const nextCursor = end
  const hasMore = end < list.length
  res.json({
    items,
    nextCursor,
    hasMore,
    meta: {
      backend: "rss+ingest_real_only",
      rssFetchedAt: rssCache.lastFetchedAt || null,
      rssError: rssCache.lastError,
      sourceType: "real_only",
      ingestedCount: ingest.length,
      rssCount: Array.isArray(rssCache.items) ? rssCache.items.length : 0,
    }
  })
})

app.get("/api/news/latest", (req, res) => {
  const limit = clampInt(req.query.limit, 1, 100, 20)
  if (!rssCache.lastFetchedAt || Date.now() - rssCache.lastFetchedAt > 3 * 60 * 1000) refreshRssNews()
  const base0 = Array.isArray(rssCache.items) ? rssCache.items : []
  const ingest = rssCache.ingested && rssCache.ingested.length ? rssCache.ingested : []
  const base = ingest.length ? [...ingest, ...base0] : base0
  const items = base.slice(0, limit).map((n) => ({
    id: n.id,
    title: n.title,
    src: n.src,
    time: n.time,
    important: n.impact === "极高" || n.impact === "高",
    region: n.region,
    impact: n.impact,
    tag: n.tag,
    link: n.link,
  }))
  res.json({
    items,
    meta: {
      sourceType: "real_only",
      rssFetchedAt: rssCache.lastFetchedAt || null,
      rssError: rssCache.lastError,
    }
  })
})

app.get("/api/data-sources", (_req, res) => {
  const items = buildDataSourceItems()
  res.json({
    items,
    summary: {
      total: items.length,
      liveRegistry: items.filter((item) => item.from === "live_registry").length,
      catalogOnly: items.filter((item) => item.from === "catalog").length,
      configured: items.filter((item) => item.access === "configured").length,
      builtin: items.filter((item) => item.access === "builtin").length,
      withApiPaths: items.filter((item) => Array.isArray(item.apiPaths) && item.apiPaths.length > 0).length,
    },
  })
})

app.get("/api/data-sources/status", async (_req, res) => {
  const ingest = await readNewsIngestStore().catch(() => ({ items: [] }))
  const ingestCount = Array.isArray(ingest?.items) ? ingest.items.length : 0
  const checklist = await readSourceChecklist()
  const checklistRows = checklist.rows
  const checklistDiagnostics = checklistRows.map((row) => {
    const result = validateSourceRow(row)
    return {
      row: row.__row,
      sourceId: row.source_id || null,
      sourceName: row.source_name || null,
      enabled: result.enabled,
      pass: result.pass,
      issues: result.issues,
    }
  })
  const enabledRows = checklistDiagnostics.filter((x) => x.enabled)
  const failedEnabledRows = enabledRows.filter((x) => !x.pass)
  const items = buildDataSourceItems()
  res.json({
    items: {
      coinglass: {
        base: String(process.env.COINGLASS_BASE_URL || "").trim() || null,
        hasKey: Boolean(String(process.env.COINGLASS_API_KEY || "").trim()),
      },
      cmc: {
        base: String(process.env.CMC_BASE_URL || "").trim() || null,
        hasKey: Boolean(String(process.env.CMC_API_KEY || "").trim()),
      },
      openbb: {
        base: String(process.env.OPENBB_BASE_URL || "").trim() || null,
        hasKey: Boolean(String(process.env.OPENBB_API_KEY || "").trim()),
      },
      okxEvents: {
        url: String(process.env.OKX_EVENTS_URL || "").trim() || null,
      },
      newsIngest: {
        count: ingestCount,
      },
      feeds: {
        blockbeats: String(process.env.BLOCKBEATS_FEED_URL || "").trim() || null,
        jin10: String(process.env.JIN10_FEED_URL || "").trim() || null,
        followin: String(process.env.FOLLOWIN_FEED_URL || "").trim() || null,
        feixiaohao: String(process.env.FEIXIAOHAO_FEED_URL || "").trim() || null,
      },
      sourceChecklist: {
        path: checklist.path,
        loaded: checklist.ok,
        total: checklistRows.length,
        enabled: enabledRows.length,
        enabledPass: enabledRows.length - failedEnabledRows.length,
        enabledFailed: failedEnabledRows.length,
      },
    },
    summary: {
      totalCatalogSources: items.length,
      configuredSources: items.filter((item) => item.access === "configured").length,
      builtinSources: items.filter((item) => item.access === "builtin").length,
      catalogOnlySources: items.filter((item) => item.status === "catalog_only").length,
    },
  })
})

app.get("/api/source-onboarding/checklist", async (req, res) => {
  const checklist = await readSourceChecklist()
  const layer = String(req.query.layer || "").trim()
  const enabledQuery = String(req.query.enabled || "all").trim().toLowerCase()
  let rows = checklist.rows.map((row) => {
    const result = validateSourceRow(row)
    return {
      ...row,
      enabled: result.enabled,
      validation: { pass: result.pass, issues: result.issues },
    }
  })

  if (layer) rows = rows.filter((x) => String(x.layer || "") === layer)
  if (enabledQuery === "true" || enabledQuery === "1") rows = rows.filter((x) => x.enabled)
  if (enabledQuery === "false" || enabledQuery === "0") rows = rows.filter((x) => !x.enabled)

  res.json({
    ok: checklist.ok,
    path: checklist.path,
    total: rows.length,
    items: rows,
  })
})

app.get("/api/source-onboarding/manage", async (req, res) => {
  const checklist = await readSourceChecklist()
  const sourceId = String(req.query.source_id || req.query.sourceId || "").trim().toLowerCase()
  const onlyOverridden = String(req.query.only_overridden || "") === "1"
  let items = checklist.rows.map((row) => ({
    row: row.__row,
    sourceId: String(row.source_id || "").trim(),
    sourceName: String(row.source_name || "").trim(),
    layer: String(row.layer || "").trim() || null,
    enabled: parseBoolLoose(row.enabled),
    trustTier: String(row.trust_tier || "").trim().toUpperCase() || null,
    priority: String(row.priority || "").trim().toUpperCase() || null,
    owner: String(row.owner || "").trim() || null,
    notes: String(row.notes || "").trim() || null,
    overrideApplied: Boolean(row.__override),
    override: row.__override || null,
  }))
  if (sourceId) items = items.filter((x) => x.sourceId.toLowerCase() === sourceId)
  if (onlyOverridden) items = items.filter((x) => x.overrideApplied)
  res.json({
    ok: checklist.ok,
    path: checklist.path,
    total: items.length,
    overrides: checklist?.overrides || { count: 0, updatedAt: null, unmatchedSourceIds: [] },
    items,
  })
})

app.post("/api/source-onboarding/manage", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {}
  const sourceId = String(body.sourceId || body.source_id || "").trim().toLowerCase()
  if (!sourceId) {
    res.status(400).json({ error: "source_id_required" })
    return
  }
  const checklist = await readSourceChecklist()
  const exists = checklist.rows.some((row) => String(row.source_id || "").trim().toLowerCase() === sourceId)
  if (!exists) {
    res.status(404).json({ error: "source_not_found", sourceId })
    return
  }

  const stored = await readSourceChecklistOverrides()
  const map = new Map(stored.items.map((x) => [x.sourceId, x]))
  const current = map.get(sourceId) || null
  const patched = patchSourceOverrideRecord(sourceId, current, body)
  if (!patched.ok) {
    res.status(400).json({ error: patched.error })
    return
  }
  if (patched.clear) map.delete(sourceId)
  else map.set(sourceId, patched.next)

  const saved = await writeSourceChecklistOverrides(Array.from(map.values()))
  const refreshedChecklist = await readSourceChecklist()
  const effective = refreshedChecklist.rows.find((row) => String(row.source_id || "").trim().toLowerCase() === sourceId) || null
  const savedOverride = saved.find((x) => x.sourceId === sourceId) || null
  res.json({
    ok: true,
    sourceId,
    cleared: patched.clear,
    override: savedOverride,
    effective: effective ? {
      sourceId: effective.source_id || sourceId,
      sourceName: effective.source_name || null,
      enabled: parseBoolLoose(effective.enabled),
      trustTier: String(effective.trust_tier || "").trim().toUpperCase() || null,
      priority: String(effective.priority || "").trim().toUpperCase() || null,
      owner: String(effective.owner || "").trim() || null,
      notes: String(effective.notes || "").trim() || null,
    } : null,
    summary: {
      overrideCount: saved.length,
      overrideUpdatedAt: Date.now(),
    },
  })
})

app.post("/api/source-onboarding/manage/batch", async (req, res) => {
  const updates = Array.isArray(req.body?.updates) ? req.body.updates : []
  if (!updates.length) {
    res.status(400).json({ error: "updates_required" })
    return
  }
  const limit = clampInt(updates.length, 1, 120, updates.length)
  const checklist = await readSourceChecklist()
  const knownSourceIds = new Set(checklist.rows.map((row) => String(row.source_id || "").trim().toLowerCase()).filter(Boolean))
  const stored = await readSourceChecklistOverrides()
  const map = new Map(stored.items.map((x) => [x.sourceId, x]))

  const applied = []
  const errors = []
  for (let i = 0; i < limit; i++) {
    const item = updates[i]
    const sourceId = String(item?.sourceId || item?.source_id || "").trim().toLowerCase()
    if (!sourceId) {
      errors.push({ index: i, error: "source_id_required" })
      continue
    }
    if (!knownSourceIds.has(sourceId)) {
      errors.push({ index: i, sourceId, error: "source_not_found" })
      continue
    }
    const patched = patchSourceOverrideRecord(sourceId, map.get(sourceId) || null, item)
    if (!patched.ok) {
      errors.push({ index: i, sourceId, error: patched.error })
      continue
    }
    if (patched.clear) map.delete(sourceId)
    else map.set(sourceId, patched.next)
    applied.push({ index: i, sourceId, cleared: patched.clear })
  }

  const saved = await writeSourceChecklistOverrides(Array.from(map.values()))
  res.json({
    ok: true,
    requested: updates.length,
    processed: limit,
    applied: applied.length,
    errors,
    items: applied,
    summary: {
      overrideCount: saved.length,
      errorCount: errors.length,
    },
  })
})

app.get("/api/source-onboarding/diagnostics", async (_req, res) => {
  const checklist = await readSourceChecklist()
  const diagnostics = checklist.rows.map((row) => {
    const result = validateSourceRow(row)
    return {
      row: row.__row,
      sourceId: row.source_id || null,
      sourceName: row.source_name || null,
      layer: row.layer || null,
      priority: row.priority || null,
      trustTier: row.trust_tier || null,
      enabled: result.enabled,
      pass: result.pass,
      issues: result.issues,
    }
  })
  const enabled = diagnostics.filter((x) => x.enabled)
  const failed = enabled.filter((x) => !x.pass)
  const issueCounts = {}
  for (const item of failed) {
    for (const issue of item.issues) {
      issueCounts[issue.code] = (issueCounts[issue.code] || 0) + 1
    }
  }
  res.json({
    ok: checklist.ok,
    path: checklist.path,
    summary: {
      total: diagnostics.length,
      enabled: enabled.length,
      enabledFailed: failed.length,
      enabledPass: enabled.length - failed.length,
      issueCounts,
    },
    failedEnabledSources: failed,
  })
})

app.get("/api/source-onboarding/api-list", async (_req, res) => {
  const checklist = await readSourceChecklist()
  const items = checklist.rows.map((row) => ({
    sourceId: row.source_id || null,
    sourceName: row.source_name || null,
    layer: row.layer || null,
    priority: row.priority || null,
    officialSite: row.official_site || null,
    apiBaseUrl: row.api_base_url || null,
    apiPath: row.api_path || null,
    method: row.method || "GET",
    authType: row.auth_type || "none",
    authHeaderName: row.auth_header_name || null,
    authHeaderPrefix: row.auth_header_prefix || null,
    apiKeyOrToken: row.api_key_or_token || "",
    enabled: parseBoolLoose(row.enabled),
    trustTier: row.trust_tier || null,
    crossVerifyWith: row.cross_verify_with || null,
  }))
  res.json({ ok: checklist.ok, path: checklist.path, total: items.length, items })
})

app.get("/api/source-onboarding/env-template", async (_req, res) => {
  const envPath = path.resolve(__dirname, "./.env.sources.example")
  try {
    const content = await fs.readFile(envPath, "utf8")
    res.type("text/plain").send(content)
  } catch {
    res.status(404).json({ error: "env_template_not_found", path: envPath })
  }
})

app.get("/api/source-onboarding/workload-plan", async (_req, res) => {
  const checklist = await readSourceChecklist()
  const rows = checklist.rows.map((row) => {
    const validated = validateSourceRow(row)
    const authType = String(row.auth_type || "none").trim().toLowerCase()
    const needsKey = ["apikey", "bearer", "oauth", "session"].includes(authType)
    const hasSecret = Boolean(String(row.api_key_or_token || "").trim())
    const enabled = validated.enabled
    const tier = String(row.trust_tier || "T3").trim().toUpperCase()
    const tierScore = trustTierRank(tier)
    const publicNoKey = authType === "none"
    return {
      row: row.__row,
      sourceId: row.source_id || null,
      sourceName: row.source_name || null,
      layer: row.layer || null,
      priority: row.priority || null,
      trustTier: tier,
      enabled,
      publicNoKey,
      needsKey,
      hasSecret,
      pass: validated.pass,
      issues: validated.issues,
    }
  })

  const phase1 = rows
    .filter((x) => x.publicNoKey && x.enabled && x.pass && x.trustTier !== "T3")
    .sort((a, b) => trustTierRank(a.trustTier) - trustTierRank(b.trustTier))
  const phase2 = rows
    .filter((x) => x.publicNoKey && x.trustTier !== "T3" && (!x.enabled || !x.pass))
    .sort((a, b) => trustTierRank(a.trustTier) - trustTierRank(b.trustTier))
  const phase3 = rows
    .filter((x) => x.needsKey && x.trustTier !== "T3")
    .sort((a, b) => {
      const pa = String(a.priority || "P9").replace("P", "")
      const pb = String(b.priority || "P9").replace("P", "")
      return Number(pa) - Number(pb)
    })

  const blocked = rows.filter((x) => x.enabled && !x.pass)
  const keyNeeded = rows.filter((x) => x.needsKey && !x.hasSecret)

  res.json({
    ok: checklist.ok,
    path: checklist.path,
    summary: {
      total: rows.length,
      phase1NoRegistration: phase1.length,
      phase2PublicFixes: phase2.length,
      phase3NeedRegistration: phase3.length,
      enabledBlocked: blocked.length,
      keyMissing: keyNeeded.length,
    },
    phases: {
      phase1_no_registration: phase1,
      phase2_public_but_need_fix: phase2,
      phase3_need_key_registration: phase3,
    },
    blockers: {
      enabledButInvalid: blocked,
      keyMissing: keyNeeded,
    },
  })
})

const SOURCE_EXECUTION_PLAN = [
  {
    priority: "P0",
    sourceId: "fred",
    sourceName: "FRED",
    modules: ["宏观面板", "公共数据Hub"],
    registration: "免费注册Key",
    cost: "免费",
    currentStatus: "已接入（增强中）",
    estimateDays: 0.5,
    owner: "backend",
    acceptance: "public-data summary 连续7天可用率>99%",
  },
  {
    priority: "P0",
    sourceId: "sec",
    sourceName: "SEC EDGAR",
    modules: ["公告/披露", "证据库"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "待接入",
    estimateDays: 1.5,
    owner: "backend",
    acceptance: "可按 ticker/CIK 拉取 10-K/10-Q/8-K",
  },
  {
    priority: "P0",
    sourceId: "ecb",
    sourceName: "ECB Data API",
    modules: ["宏观面板", "公共数据Hub"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "部分覆盖（经其他源）",
    estimateDays: 1.5,
    owner: "backend",
    acceptance: "欧元区核心指标 sourceStatus=real 占比>90%",
  },
  {
    priority: "P0",
    sourceId: "fiscaldata",
    sourceName: "US Treasury FiscalData",
    modules: ["宏观面板", "公共数据Hub"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "待接入",
    estimateDays: 1.5,
    owner: "backend",
    acceptance: "拉取成功率>95%，字段归一化通过",
  },
  {
    priority: "P0",
    sourceId: "fed_rss",
    sourceName: "Federal Reserve RSS/DDP",
    modules: ["事件日历", "新闻流"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "已接（权重待增强）",
    estimateDays: 0.5,
    owner: "backend",
    acceptance: "可独立筛选 Fed 事件流",
  },
  {
    priority: "P0",
    sourceId: "hkex",
    sourceName: "HKEX RSS",
    modules: ["公告流", "新闻流"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "已在清单（主链路待强化）",
    estimateDays: 0.5,
    owner: "backend",
    acceptance: "新闻项包含 source_url 且可追溯",
  },
  {
    priority: "P0",
    sourceId: "binance",
    sourceName: "Binance Market Data",
    modules: ["行情", "K线", "盘口"],
    registration: "公共端点免注册",
    cost: "免费",
    currentStatus: "已接入",
    estimateDays: 0.5,
    owner: "backend",
    acceptance: "5秒轮询稳定，429后自动降级",
  },
  {
    priority: "P0",
    sourceId: "okx",
    sourceName: "OKX Market Data",
    modules: ["行情备份", "事件流补充"],
    registration: "公共端点免注册",
    cost: "免费",
    currentStatus: "部分接入",
    estimateDays: 1.0,
    owner: "backend",
    acceptance: "主行情故障时可自动切换",
  },
  {
    priority: "P1",
    sourceId: "worldbank",
    sourceName: "World Bank API",
    modules: ["公共数据Hub", "宏观对照"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "可用（待深度映射）",
    estimateDays: 1.0,
    owner: "backend",
    acceptance: "指标层级过滤与字段映射完成",
  },
  {
    priority: "P1",
    sourceId: "oecd",
    sourceName: "OECD API",
    modules: ["公共数据Hub", "宏观对照"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "可用（限流待优化）",
    estimateDays: 1.0,
    owner: "backend",
    acceptance: "缓存与限流策略生效，成功率>95%",
  },
  {
    priority: "P1",
    sourceId: "bis",
    sourceName: "BIS SDMX API",
    modules: ["公共数据Hub", "全球金融稳定"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "待接入",
    estimateDays: 1.5,
    owner: "backend",
    acceptance: "SDMX 展平入库并可查询",
  },
  {
    priority: "P1",
    sourceId: "bls",
    sourceName: "BLS API",
    modules: ["宏观面板（就业）"],
    registration: "可免注册/可注册",
    cost: "免费",
    currentStatus: "待接入",
    estimateDays: 1.0,
    owner: "backend",
    acceptance: "就业指标更新时延<24小时",
  },
  {
    priority: "P1",
    sourceId: "eia",
    sourceName: "EIA API",
    modules: ["商品能源", "因子抽取"],
    registration: "免费注册Key",
    cost: "免费",
    currentStatus: "待接入",
    estimateDays: 1.5,
    owner: "backend",
    acceptance: "能源指标可进入 factors/lite",
  },
  {
    priority: "P1",
    sourceId: "pboc_nbs",
    sourceName: "PBOC/NBS 官方源",
    modules: ["中国宏观面板", "公共数据Hub"],
    registration: "免注册",
    cost: "免费",
    currentStatus: "部分接入（placeholder 存在）",
    estimateDays: 2.0,
    owner: "backend",
    acceptance: "中国宏观 placeholder 显著下降",
  },
  {
    priority: "P2",
    sourceId: "cmc",
    sourceName: "CoinMarketCap",
    modules: ["加密市场概览"],
    registration: "需要API Key",
    cost: "免费档/付费档",
    currentStatus: "接口已预留",
    estimateDays: 0.5,
    owner: "backend",
    acceptance: "overview 实时可用且额度告警正常",
  },
  {
    priority: "P2",
    sourceId: "coinglass",
    sourceName: "CoinGlass",
    modules: ["资金费率", "多空比", "爆仓"],
    registration: "需要API Key",
    cost: "商业",
    currentStatus: "接口已预留",
    estimateDays: 0.5,
    owner: "backend",
    acceptance: "summary 连续可用并支持降级",
  },
  {
    priority: "P2",
    sourceId: "openbb",
    sourceName: "OpenBB",
    modules: ["扩展数据代理"],
    registration: "需要部署/鉴权",
    cost: "视部署而定",
    currentStatus: "代理已预留",
    estimateDays: 1.0,
    owner: "backend",
    acceptance: "openbb 代理可稳定透传",
  },
  {
    priority: "P2",
    sourceId: "institutional_terminal",
    sourceName: "Wind/Choice/iFinD",
    modules: ["生产级行情", "生产回测"],
    registration: "商务采购",
    cost: "付费",
    currentStatus: "未接入",
    estimateDays: 3.0,
    owner: "backend",
    acceptance: "生产链路可切换到机构数据源",
  },
]

app.get("/api/source-onboarding/execution-plan", (_req, res) => {
  const byPriority = {}
  let estimateDaysTotal = 0
  for (const item of SOURCE_EXECUTION_PLAN) {
    const key = String(item.priority || "P2")
    byPriority[key] = (byPriority[key] || 0) + 1
    estimateDaysTotal += Number(item.estimateDays || 0)
  }
  res.json({
    generatedAt: new Date().toISOString(),
    items: SOURCE_EXECUTION_PLAN,
    summary: {
      total: SOURCE_EXECUTION_PLAN.length,
      byPriority,
      estimateDaysTotal: Number(estimateDaysTotal.toFixed(1)),
    },
  })
})

const DEVELOPER_LOGIC_MAP = {
  modules: [
    {
      id: "market_engine",
      name: "行情引擎",
      goal: "多源行情统一、低延迟刷新、故障可降级",
      bigFunctions: [
        { name: "资产行情聚合", api: "/api/market/assets", description: "按资产目录聚合 Binance/Stooq/Sina 并输出统一结构。" },
        { name: "K线服务", api: "/api/market/features/kline", description: "按 symbol/timeframe 拉取并缓存 K 线。" },
        { name: "盘口深度", api: "/api/market/features/depth", description: "加密资产盘口聚合与标准化输出。" },
      ],
      smallFunctions: [
        { name: "symbol 解析", description: "不同市场 symbol 映射到上游 provider 规则。", hotPath: true },
        { name: "缓存命中判定", description: "按 timeframe TTL 判定是否走本地 DB。", hotPath: true },
        { name: "数据归一化", description: "把不同源字段统一为 OHLCV + ts。", hotPath: true },
      ],
      algorithms: [
        {
          name: "多源回退算法",
          type: "fallback",
          input: "symbol,timeframe,provider availability",
          output: "best effort price/kline",
          logicFlow: [
            "优先命中本地缓存",
            "命中失败走主源（Binance/Sina/Stooq）",
            "主源失败自动切备源或返回可解释错误",
          ],
          optimizationIdeas: ["引入 provider 质量评分", "失败熔断和半开恢复", "批量查询合并减少上游请求数"],
        },
      ],
    },
    {
      id: "news_engine",
      name: "新闻与舆情引擎",
      goal: "真实新闻聚合、可信度分层、可用于因子抽取",
      bigFunctions: [
        { name: "新闻聚合流", api: "/api/news,/api/news/latest", description: "RSS + ingest 的统一输出和分页。" },
        { name: "舆情流", api: "/api/opinion/stream,/api/opinion/topics", description: "社区/媒体观点归一化与主题聚合。" },
        { name: "新闻分析", api: "/api/news/analyze", description: "规则+LLM 的相关性/方向/层级判断。" },
      ],
      smallFunctions: [
        { name: "标题去重", description: "按 id/title/url 做归并，避免重复事件。", hotPath: true },
        { name: "标签分类", description: "按关键词映射 tag/category/impact。", hotPath: true },
        { name: "来源可信分层", description: "按 T1/T2/T3 控制可进入交易链路的数据。", hotPath: true },
      ],
      algorithms: [
        {
          name: "可信度门禁算法",
          type: "risk_control",
          input: "source,trustTier,strictSource,minTrustTier",
          output: "accepted/rejected events",
          logicFlow: [
            "根据 source 映射 trustTier",
            "严格模式下过滤未验证或低于门槛来源",
            "记录 rejectionStats 供运营/工程调优",
          ],
          optimizationIdeas: ["加入跨源一致性评分", "按主题动态调阈值", "对高价值来源单独限流池"],
        },
      ],
    },
    {
      id: "macro_engine",
      name: "宏观数据引擎",
      goal: "官方优先、缺失可解释、统一宏观面板输出",
      bigFunctions: [
        { name: "宏观总览", api: "/api/public-data/summary", description: "汇总央行资产负债表、CPI、利率、就业、增长数据。" },
        { name: "公共源中台", api: "/api/v1/public-data-hub", description: "按 trust/layer 动态聚合公开源快照。" },
        { name: "源健康诊断", api: "/api/source-onboarding/*", description: "清单校验、扫描、探测、修复模板生成。" },
      ],
      smallFunctions: [
        { name: "SDMX/CSV/JSON 统一解析", description: "统一不同官方源格式到同一 schema。", hotPath: true },
        { name: "availability 标注", description: "每个指标标注 real/fallback/placeholder。", hotPath: true },
        { name: "缓存与超时策略", description: "避免慢源阻塞整体响应。", hotPath: true },
      ],
      algorithms: [
        {
          name: "可用性评分算法",
          type: "quality",
          input: "sourceStatus,availability flags",
          output: "availabilitySummary",
          logicFlow: [
            "统计 total/available/realLike/placeholder",
            "聚合到模块 meta 供前端展示",
            "回写缓存用于系统状态监控",
          ],
          optimizationIdeas: ["按指标重要性加权", "引入时间衰减质量分", "补充异常波动检测"],
        },
      ],
    },
    {
      id: "causal_factor_engine",
      name: "因果与因子引擎",
      goal: "从新闻/研报/事件抽取可交易因子并给出因果解释",
      bigFunctions: [
        { name: "轻量因子抽取", api: "/api/v1/factors/lite", description: "低算力规则提取 factor cards。" },
        { name: "因果验证", api: "/api/causal/verify", description: "基于证据和角色画像输出 conf/verdict。" },
        { name: "因果发现", api: "/api/causal/discover", description: "围绕资产生成候选 cause-effect 链。" },
      ],
      smallFunctions: [
        { name: "事件候选构建", description: "统一 news/report/calendar 到同一事件池。", hotPath: true },
        { name: "因子去重", description: "按 cause+logic+effect 去重保留高置信。", hotPath: true },
        { name: "persona 调节", description: "按用户画像调节置信度与排序。", hotPath: false },
      ],
      algorithms: [
        {
          name: "规则置信度算法",
          type: "scoring",
          input: "text,sourceTier,persona,evidenceMatches",
          output: "confidence,verdict",
          logicFlow: [
            "关键词命中计算基础分",
            "可信源与证据命中加分",
            "按 persona 做保守/激进校正后输出 verdict",
          ],
          optimizationIdeas: ["拆分行业词典", "引入时序一致性分", "做线上A/B比较评分稳定性"],
        },
      ],
    },
    {
      id: "strategy_backtest_engine",
      name: "策略与回测引擎",
      goal: "把策略条件转成可复盘结果，支持历史记录与统计",
      bigFunctions: [
        { name: "策略回测执行", api: "/api/strategy/backtest", description: "基于历史 K 线执行进出场和风险参数模拟。" },
        { name: "回测记录管理", api: "/strategy/backtests*", description: "保存、更新、删除、统计回测结果。" },
        { name: "宏观阶段评估", api: "/api/strategy/macro/evaluate", description: "growth/inflation 打分输出市场阶段。" },
      ],
      smallFunctions: [
        { name: "历史K线补齐", description: "缓存不足时自动拉取并回填 DB。", hotPath: true },
        { name: "交易成本模型", description: "滑点、手续费、止盈止损、跟踪止损。", hotPath: true },
        { name: "结果摘要统计", description: "收益、胜率、回撤、交易次数聚合。", hotPath: false },
      ],
      algorithms: [
        {
          name: "逐K回放算法",
          type: "simulation",
          input: "strategy params + bar series",
          output: "trades + performance summary",
          logicFlow: [
            "按 bar 顺序推进状态机（空仓/持仓）",
            "根据条件组判断入场，按风险参数判断出场",
            "汇总 trades 生成回测报告",
          ],
          optimizationIdeas: ["向量化计算热点指标", "并行回测不同参数组", "缓存预计算指标避免重复遍历"],
        },
      ],
    },
  ],
}

const UI_BACKEND_CALL_MAP = {
  appShell: {
    component: "app/frontend/src/App.tsx",
    elements: [
      {
        id: "boot_asset_pool",
        name: "资产池初始化",
        trigger: "首次启动且本地无 finscope_assets",
        calls: [
          { method: "GET", path: "/api/market/assets", query: ["limit"] },
        ],
      },
      {
        id: "auth_session",
        name: "登录/注册/会话",
        trigger: "登录弹窗与页面启动鉴权",
        calls: [
          { method: "POST", path: "/api/auth/register" },
          { method: "POST", path: "/api/auth/login" },
          { method: "GET", path: "/api/auth/me" },
          { method: "POST", path: "/api/auth/logout" },
        ],
      },
      {
        id: "live_quotes",
        name: "实时行情刷新",
        trigger: "isLive=true 时轮询，Socket 断开后回退轮询",
        calls: [
          { method: "POST", path: "/api/market/quotes" },
        ],
        socket: {
          channel: "socket.io",
          events: ["market_snapshot", "market_update", "symbol_update"],
          env: ["VITE_WS_URL", "VITE_API_TARGET"],
        },
      },
      {
        id: "profile_sync",
        name: "自选资产云同步",
        trigger: "编辑资产后延迟写入；切换 profile 时拉取",
        calls: [
          { method: "GET", path: "/api/profile/assets", query: ["profileId"] },
          { method: "POST", path: "/api/profile/assets" },
        ],
      },
    ],
  },
  tabs: [
    {
      tabId: "market",
      tabName: "行情",
      component: "app/frontend/src/components/MarketTab.tsx",
      elements: [
        {
          id: "market_summary_cards",
          name: "市场总览卡片",
          calls: [{ method: "GET", path: "/api/market/features/summary" }],
        },
        {
          id: "market_kline_panel",
          name: "资产详情K线",
          calls: [{ method: "GET", path: "/api/market/features/kline", query: ["symbol", "limit", "timeframe"] }],
        },
        {
          id: "market_symbol_resolve",
          name: "资产搜索联想",
          calls: [{ method: "GET", path: "/api/market/features/resolve", query: ["q"] }],
        },
      ],
    },
    {
      tabId: "news_indicator_corr",
      tabName: "新闻/指标/关联",
      component: "app/frontend/src/components/AnalysisTab.tsx",
      elements: [
        {
          id: "news_feed",
          name: "新闻流分页与筛选",
          calls: [{ method: "GET", path: "/api/news", query: ["limit", "cursor", "tag", "region", "src", "q"] }],
        },
        {
          id: "news_breaking",
          name: "实时快讯条",
          calls: [{ method: "GET", path: "/api/news/latest", query: ["limit"] }],
        },
        {
          id: "news_ai_analyze",
          name: "单条新闻分析",
          calls: [{ method: "POST", path: "/api/news/analyze" }],
        },
        {
          id: "indicator_engine",
          name: "技术指标与K线加载",
          calls: [
            { method: "GET", path: "/api/market/features/indicators", query: ["symbol", "timeframe"] },
            { method: "GET", path: "/api/market/features/kline", query: ["symbol", "timeframe", "limit"] },
          ],
        },
        {
          id: "causal_discovery",
          name: "因果发现与验证",
          calls: [
            { method: "POST", path: "/api/causal/discover" },
            { method: "POST", path: "/api/causal/verify" },
            { method: "GET", path: "/api/causal/elements", query: ["limit"] },
            { method: "POST", path: "/api/causal/graph" },
          ],
        },
        {
          id: "evidence_library",
          name: "证据库",
          calls: [
            { method: "GET", path: "/api/library/evidence", query: ["limit"] },
            { method: "POST", path: "/api/library/evidence" },
            { method: "GET", path: "/api/library/evidence/:id/file" },
          ],
        },
        {
          id: "verify_workflow",
          name: "验证工作流",
          calls: [
            { method: "POST", path: "/api/verify/run" },
            { method: "POST", path: "/api/verify/report" },
          ],
        },
      ],
    },
    {
      tabId: "sentiment_strategy",
      tabName: "情绪/策略",
      component: "app/frontend/src/components/DashboardTab.tsx",
      elements: [
        {
          id: "sentiment_overview",
          name: "情绪总览与行为面板",
          calls: [{ method: "GET", path: "/api/opinion/summary" }],
        },
        {
          id: "coinglass_panel",
          name: "资金费率与多空比",
          calls: [{ method: "GET", path: "/api/coinglass/summary" }],
        },
        {
          id: "opinion_stream_topic",
          name: "舆情流与主题聚合",
          calls: [
            { method: "GET", path: "/api/opinion/stream", query: ["limit", "category", "platform", "asset"] },
            { method: "GET", path: "/api/opinion/topics", query: ["limit", "category", "asset"] },
          ],
        },
        {
          id: "event_calendar_bridge",
          name: "事件桥接（OKX）",
          calls: [{ method: "GET", path: "/api/okx/future-events", query: ["limit", "refresh"] }],
        },
        {
          id: "report_feed",
          name: "研报检索",
          calls: [{ method: "GET", path: "/api/reports", query: ["limit", "asset", "q"] }],
        },
        {
          id: "strategy_macro_eval",
          name: "宏观阶段评估",
          calls: [{ method: "POST", path: "/api/strategy/macro/evaluate" }],
        },
        {
          id: "strategy_backtest",
          name: "单策略回测与A/B",
          calls: [
            { method: "POST", path: "/api/strategy/backtest" },
            { method: "POST", path: "/api/strategy/backtest/ab" },
          ],
        },
        {
          id: "strategy_backtest_history",
          name: "回测记录管理",
          calls: [
            { method: "GET", path: "/strategy/backtests", query: ["tag"] },
            { method: "GET", path: "/strategy/backtests/stats", query: ["tag"] },
            { method: "PATCH", path: "/strategy/backtests/:id" },
            { method: "DELETE", path: "/strategy/backtests/:id" },
          ],
          note: "该组件当前走 /strategy 前缀，后端同时支持 /api/strategy 挂载。",
        },
      ],
    },
    {
      tabId: "macro",
      tabName: "宏观",
      component: "app/frontend/src/components/MacroTab.tsx",
      elements: [
        {
          id: "macro_summary",
          name: "宏观总览",
          calls: [{ method: "GET", path: "/api/public-data/summary" }],
        },
        {
          id: "macro_calendar",
          name: "宏观日历",
          calls: [{ method: "GET", path: "/api/opinion/calendar" }],
        },
        {
          id: "macro_reports_announcements",
          name: "研报与公告",
          calls: [
            { method: "GET", path: "/api/opinion/reports", query: ["limit", "q", "asset"] },
            { method: "GET", path: "/api/opinion/announcements", query: ["limit", "q", "asset"] },
          ],
        },
        {
          id: "macro_future_events",
          name: "未来事件（OKX）",
          calls: [{ method: "GET", path: "/api/okx/future-events", query: ["limit"] }],
        },
      ],
    },
    {
      tabId: "publichub",
      tabName: "公共数据中台",
      component: "app/frontend/src/components/PublicHubTab.tsx",
      elements: [
        {
          id: "public_data_hub",
          name: "统一公开源面板",
          calls: [{ method: "GET", path: "/api/v1/public-data-hub", query: ["limit", "min_trust_tier", "layer", "include_t3", "refresh"] }],
        },
        {
          id: "source_onboarding",
          name: "接入计划/扫描/修复模板",
          calls: [
            { method: "GET", path: "/api/source-onboarding/workload-plan" },
            { method: "GET", path: "/api/source-onboarding/public-scan", query: ["limit", "timeout_ms"] },
            { method: "GET", path: "/api/source-onboarding/fix-template", query: ["limit"] },
          ],
        },
        {
          id: "lite_factors",
          name: "轻量因子抽取",
          calls: [{ method: "GET", path: "/api/v1/factors/lite", query: ["asset", "limit", "min_confidence", "min_trust_tier"] }],
        },
      ],
    },
    {
      tabId: "analysis_engine",
      tabName: "分析引擎",
      component: "app/frontend/src/components/AnalysisEngineTab.tsx",
      elements: [
        {
          id: "method_and_sandbox",
          name: "方法库与沙盘场景",
          calls: [
            { method: "GET", path: "/api/causal/methods" },
            { method: "GET", path: "/api/opinion/sandbox" },
          ],
        },
        {
          id: "causal_analysis",
          name: "因果分析执行",
          calls: [{ method: "POST", path: "/api/causal/analyze" }],
        },
      ],
    },
    {
      tabId: "developer",
      tabName: "开发者数据台",
      component: "app/frontend/src/components/DataSourcesTab.tsx",
      elements: [
        {
          id: "source_registry",
          name: "数据源目录与状态",
          calls: [
            { method: "GET", path: "/api/data-sources" },
            { method: "GET", path: "/api/data-sources/status" },
            { method: "GET", path: "/api/source-onboarding/execution-plan" },
          ],
        },
        {
          id: "cmc_overview",
          name: "CMC 总览补充",
          calls: [{ method: "GET", path: "/api/cmc/overview" }],
        },
        {
          id: "flash_stream",
          name: "快讯流",
          calls: [{ method: "GET", path: "/api/news", query: ["limit", "refresh"] }],
        },
        {
          id: "logic_map",
          name: "功能算法地图",
          calls: [{ method: "GET", path: "/api/developer/logic-map" }],
        },
      ],
    },
  ],
  legacyComponents: [
    {
      component: "app/frontend/src/components/CausalTab.tsx",
      calls: [
        { method: "GET", path: "/api/causal/methods" },
        { method: "POST", path: "/api/causal/analyze" },
      ],
    },
    {
      component: "app/frontend/src/components/SandboxTab.tsx",
      calls: [{ method: "GET", path: "/api/opinion/sandbox" }],
    },
    {
      component: "app/frontend/src/components/PublicDataTab.tsx",
      calls: [{ method: "GET", path: "/api/public-data/summary" }],
    },
  ],
}

app.get("/api/developer/logic-map", (_req, res) => {
  const summary = {
    moduleCount: DEVELOPER_LOGIC_MAP.modules.length,
    bigFunctionCount: DEVELOPER_LOGIC_MAP.modules.reduce((sum, m) => sum + (Array.isArray(m.bigFunctions) ? m.bigFunctions.length : 0), 0),
    smallFunctionCount: DEVELOPER_LOGIC_MAP.modules.reduce((sum, m) => sum + (Array.isArray(m.smallFunctions) ? m.smallFunctions.length : 0), 0),
    algorithmCount: DEVELOPER_LOGIC_MAP.modules.reduce((sum, m) => sum + (Array.isArray(m.algorithms) ? m.algorithms.length : 0), 0),
  }
  res.json({
    generatedAt: new Date().toISOString(),
    summary,
    ...DEVELOPER_LOGIC_MAP,
  })
})

app.get("/api/developer/ui-backend-map", (_req, res) => {
  const uniqueCalls = new Set()
  const registerCalls = (arr) => {
    if (!Array.isArray(arr)) return
    for (const c of arr) {
      const method = String(c?.method || "GET").toUpperCase()
      const path = String(c?.path || "")
      if (!path) continue
      uniqueCalls.add(`${method} ${path}`)
    }
  }

  const tabCount = Array.isArray(UI_BACKEND_CALL_MAP.tabs) ? UI_BACKEND_CALL_MAP.tabs.length : 0
  let elementCount = 0
  let componentCount = 0
  const tabs = Array.isArray(UI_BACKEND_CALL_MAP.tabs) ? UI_BACKEND_CALL_MAP.tabs : []
  const appShellElements = Array.isArray(UI_BACKEND_CALL_MAP.appShell?.elements) ? UI_BACKEND_CALL_MAP.appShell.elements : []

  registerCalls(UI_BACKEND_CALL_MAP.appShell?.calls)
  for (const el of appShellElements) {
    elementCount += 1
    registerCalls(el?.calls)
  }

  for (const tab of tabs) {
    componentCount += 1
    const elements = Array.isArray(tab?.elements) ? tab.elements : []
    elementCount += elements.length
    for (const el of elements) registerCalls(el?.calls)
  }

  const legacy = Array.isArray(UI_BACKEND_CALL_MAP.legacyComponents) ? UI_BACKEND_CALL_MAP.legacyComponents : []
  componentCount += legacy.length + (UI_BACKEND_CALL_MAP.appShell ? 1 : 0)
  for (const item of legacy) registerCalls(item?.calls)

  res.json({
    generatedAt: new Date().toISOString(),
    summary: {
      tabCount,
      componentCount,
      elementCount,
      apiCallCount: uniqueCalls.size,
      includesSocket: true,
    },
    ...UI_BACKEND_CALL_MAP,
  })
})

app.get("/api/source-onboarding/public-scan", async (req, res) => {
  const checklist = await readSourceChecklist()
  const limit = clampInt(req.query.limit, 1, 80, 20)
  const timeoutMs = clampInt(req.query.timeout_ms, 1000, 20000, 6000)
  const concurrency = clampInt(req.query.concurrency, 1, 12, 6)
  const refresh = String(req.query.refresh || req.query.force || "") === "1"
  const rows = checklist.rows
    .map((row) => ({
      sourceId: String(row.source_id || "").trim(),
      sourceName: String(row.source_name || "").trim(),
      apiBaseUrl: String(row.api_base_url || "").trim(),
      apiPath: String(row.api_path || "").trim(),
      method: String(row.method || "GET").trim().toUpperCase(),
      enabled: parseBoolLoose(row.enabled),
      authType: String(row.auth_type || "none").trim().toLowerCase(),
      trustTier: String(row.trust_tier || "T3").trim().toUpperCase(),
    }))
    .filter((x) => x.enabled && x.authType === "none" && x.trustTier !== "T3" && x.apiBaseUrl)
    .slice(0, limit)

  async function scanOne(row) {
    const url = new URL(row.apiPath || "", row.apiBaseUrl).toString()
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    const startedAt = Date.now()
    try {
      const r = await fetch(url, {
        method: row.method === "POST" ? "GET" : row.method,
        signal: ctrl.signal,
        headers: { "user-agent": "FinScopeBackend/0.1", accept: "application/json,text/plain,*/*" },
      })
      return {
        sourceId: row.sourceId,
        sourceName: row.sourceName,
        ok: r.ok,
        status: r.status,
        latencyMs: Date.now() - startedAt,
        url,
      }
    } catch (e) {
      return {
        sourceId: row.sourceId,
        sourceName: row.sourceName,
        ok: false,
        status: 0,
        latencyMs: Date.now() - startedAt,
        url,
        error: e?.name === "AbortError" ? "timeout" : "network_error",
      }
    } finally {
      clearTimeout(timer)
    }
  }

  const sigHead = rows[0]?.sourceId || ""
  const sigTail = rows.length ? rows[rows.length - 1]?.sourceId || "" : ""
  const cacheKey = `source_onboarding_public_scan:${limit}:${timeoutMs}:${concurrency}:${rows.length}:${sigHead}:${sigTail}`
  if (refresh) invalidateCacheKey(cacheKey)

  const payload = await cachedAsync(
    cacheKey,
    { ttlMs: 120000, ttlOnEmptyMs: 3000, cacheEmpty: false, maxEntries: 256 },
    async () => {
      const results = new Array(rows.length)
      let cursor = 0
      const workers = Array.from({ length: Math.min(concurrency, rows.length || 0) }, async () => {
        while (true) {
          const idx = cursor++
          if (idx >= rows.length) break
          results[idx] = await scanOne(rows[idx])
        }
      })
      if (workers.length) await Promise.all(workers)

      const okCount = results.filter((x) => x.ok).length
      return {
        ok: checklist.ok,
        scanned: results.length,
        timeoutMs,
        concurrency,
        refreshedAt: Date.now(),
        summary: {
          up: okCount,
          down: results.length - okCount,
          successRate: results.length ? Number((okCount / results.length).toFixed(4)) : 0,
        },
        items: results,
      }
    },
  )
  res.json(payload)
})

app.get("/api/source-onboarding/fix-template", async (req, res) => {
  const checklist = await readSourceChecklist()
  const limit = clampInt(req.query.limit, 1, 200, 80)
  const rows = checklist.rows.slice(0, limit)

  const enabledInvalid = []
  const needsKeyMissing = []
  const csvPatchRows = []
  const envSuggestions = []

  for (const row of rows) {
    const validated = validateSourceRow(row)
    const sourceId = String(row.source_id || "").trim()
    const sourceName = String(row.source_name || "").trim()
    const authType = String(row.auth_type || "none").trim().toLowerCase()
    const needsKey = ["apikey", "bearer", "oauth", "session"].includes(authType)
    const hasSecret = Boolean(String(row.api_key_or_token || "").trim())

    if (validated.enabled && !validated.pass) {
      enabledInvalid.push({
        row: row.__row,
        sourceId,
        sourceName,
        issues: validated.issues,
      })
      const patched = {
        source_id: sourceId,
        source_name: sourceName,
        layer: String(row.layer || "中面").trim(),
        priority: String(row.priority || "P1").trim(),
        api_base_url: String(row.api_base_url || "").trim(),
        api_path: String(row.api_path || "/").trim() || "/",
        method: String(row.method || "GET").trim().toUpperCase() || "GET",
        auth_type: authType || "none",
        trust_tier: ["T1", "T2", "T3"].includes(String(row.trust_tier || "").trim().toUpperCase()) ? String(row.trust_tier || "").trim().toUpperCase() : "T2",
        cross_verify_with: String(row.cross_verify_with || "official_reference").trim() || "official_reference",
        enabled: "true",
      }
      csvPatchRows.push(patched)
    }

    if (needsKey && !hasSecret) {
      const base = envVarKeyBase(sourceId || sourceName)
      const keyVar = `${base}_API_KEY`
      const tokenVar = `${base}_TOKEN`
      const baseVar = `${base}_BASE_URL`
      const baseUrl = String(row.api_base_url || "").trim()
      needsKeyMissing.push({
        row: row.__row,
        sourceId,
        sourceName,
        authType,
        suggestedEnv: [baseVar, keyVar, tokenVar],
      })
      envSuggestions.push(`${baseVar}=${baseUrl}`)
      if (authType === "apikey") envSuggestions.push(`${keyVar}=`)
      else envSuggestions.push(`${tokenVar}=`)
    }
  }

  const envUnique = Array.from(new Set(envSuggestions))
  const csvHeader = "source_id,source_name,layer,priority,api_base_url,api_path,method,auth_type,trust_tier,cross_verify_with,enabled"
  const csvLines = [csvHeader, ...csvPatchRows.map((x) =>
    [x.source_id, x.source_name, x.layer, x.priority, x.api_base_url, x.api_path, x.method, x.auth_type, x.trust_tier, x.cross_verify_with, x.enabled]
      .map((v) => `"${String(v || "").replace(/"/g, '""')}"`)
      .join(",")
  )]

  res.json({
    ok: checklist.ok,
    path: checklist.path,
    summary: {
      enabledInvalid: enabledInvalid.length,
      needsKeyMissing: needsKeyMissing.length,
      csvPatchRows: csvPatchRows.length,
      envSuggestionLines: envUnique.length,
    },
    items: {
      enabledInvalid,
      needsKeyMissing,
    },
    templates: {
      csvPatch: csvLines.join("\n"),
      envAppend: envUnique.join("\n"),
    },
  })
})

app.get("/api/v1/public-data-hub", async (req, res) => {
  const checklist = await readSourceChecklist()
  const limit = clampInt(req.query.limit, 1, 120, 24)
  const timeoutMs = clampInt(req.query.timeout_ms, 800, 12000, 2500)
  const cacheTtlMs = clampInt(req.query.cache_ttl_ms, 1000, 600000, 300000)
  const concurrency = clampInt(req.query.concurrency, 1, 12, 5)
  const forceRefresh = String(req.query.refresh || "") === "1"
  const layer = String(req.query.layer || "").trim()
  const minTrustTier = String(req.query.min_trust_tier || "T2").trim().toUpperCase()
  const includeT3 = String(req.query.include_t3 || "") === "1"
  const minTierRank = trustTierRank(minTrustTier)
  const cacheKey = JSON.stringify({ limit, timeoutMs, layer, minTrustTier, includeT3 })

  if (!forceRefresh && publicHubCache.data && publicHubCache.key === cacheKey && Date.now() - publicHubCache.generatedAt < cacheTtlMs) {
    res.json({
      ...publicHubCache.data,
      meta: {
        ...(publicHubCache.data.meta || {}),
        cache: "hit",
        generatedAt: new Date(publicHubCache.generatedAt).toISOString(),
        lastError: publicHubCache.lastError,
      },
    })
    return
  }

  const rows = checklist.rows
    .map((row) => ({
      sourceId: String(row.source_id || "").trim(),
      sourceName: String(row.source_name || "").trim(),
      layer: String(row.layer || "").trim(),
      priority: String(row.priority || "P9").trim(),
      trustTier: String(row.trust_tier || "T3").trim().toUpperCase(),
      enabled: parseBoolLoose(row.enabled),
      authType: String(row.auth_type || "none").trim().toLowerCase(),
      apiBaseUrl: String(row.api_base_url || "").trim(),
      apiPath: String(row.api_path || "").trim(),
      method: String(row.method || "GET").trim().toUpperCase(),
      officialSite: String(row.official_site || "").trim(),
      dataset: String(row.symbol_or_dataset || "").trim(),
      fieldsNeeded: String(row.fields_needed || "").trim(),
      notes: String(row.notes || "").trim(),
    }))
    .filter((x) => x.enabled && x.authType === "none" && x.apiBaseUrl)
    .filter((x) => includeT3 ? true : x.trustTier !== "T3")
    .filter((x) => trustTierRank(x.trustTier) <= minTierRank)
    .filter((x) => layer ? x.layer === layer : true)
    .sort((a, b) => {
      const ta = trustTierRank(a.trustTier)
      const tb = trustTierRank(b.trustTier)
      if (ta !== tb) return ta - tb
      const pa = Number(String(a.priority || "P9").replace("P", "")) || 9
      const pb = Number(String(b.priority || "P9").replace("P", "")) || 9
      return pa - pb
    })
    .slice(0, limit)

  const startedAt = Date.now()
  const items = new Array(rows.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(concurrency, rows.length || 0) }, async () => {
    while (true) {
      const idx = cursor++
      if (idx >= rows.length) break
      const row = rows[idx]
      let url = null
      try {
        url = new URL(row.apiPath || "", row.apiBaseUrl).toString()
      } catch {
        items[idx] = {
          sourceId: row.sourceId,
          sourceName: row.sourceName,
          layer: row.layer,
          trustTier: row.trustTier,
          priority: row.priority,
          status: "error",
          ok: false,
          error: "invalid_url",
          api: { baseUrl: row.apiBaseUrl, path: row.apiPath, method: row.method },
        }
        continue
      }
      const snap = await fetchPublicSourceSnapshot({
        url,
        method: row.method === "POST" ? "GET" : row.method,
        timeoutMs,
        sourceName: row.sourceName || row.sourceId || "source",
      })
      items[idx] = {
        sourceId: row.sourceId,
        sourceName: row.sourceName,
        layer: row.layer,
        trustTier: row.trustTier,
        priority: row.priority,
        status: snap.ok ? "up" : "down",
        ok: snap.ok,
        error: snap.error || null,
        latencyMs: snap.latencyMs,
        dataType: snap.dataType,
        records: snap.records,
        contentType: snap.contentType,
        sample: snap.sample,
        api: {
          baseUrl: row.apiBaseUrl,
          path: row.apiPath,
          method: row.method,
          officialSite: row.officialSite || null,
          dataset: row.dataset || null,
          fieldsNeeded: row.fieldsNeeded || null,
          notes: row.notes || null,
        },
      }
    }
  })
  if (workers.length) await Promise.all(workers)
  const up = items.filter((x) => x.ok).length
  const totalRecords = items.reduce((s, x) => s + (Number.isFinite(Number(x.records)) ? Number(x.records) : 0), 0)
  const payload = {
    ok: true,
    data: { items },
    meta: {
      cache: "miss",
      fetchedAt: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      requested: {
        limit,
        timeoutMs,
        concurrency,
        layer: layer || null,
        minTrustTier,
        includeT3,
      },
      summary: {
        total: items.length,
        up,
        down: items.length - up,
        successRate: items.length ? Number((up / items.length).toFixed(4)) : 0,
        totalRecords,
      },
    },
  }
  publicHubCache.key = cacheKey
  publicHubCache.generatedAt = Date.now()
  publicHubCache.data = payload
  publicHubCache.lastError = null
  res.json(payload)
})

app.post("/api/source-onboarding/probe", async (req, res) => {
  const checklist = await readSourceChecklist()
  const sourceId = String(req.body?.sourceId || "").trim().toLowerCase()
  const directUrl = String(req.body?.url || "").trim()
  const timeoutMs = clampInt(req.body?.timeoutMs, 1000, 20000, 8000)

  let row = null
  if (sourceId) {
    row = checklist.rows.find((x) => String(x.source_id || "").trim().toLowerCase() === sourceId) || null
  }
  const base = row ? String(row.api_base_url || "").trim() : ""
  const apiPath = row ? String(row.api_path || "").trim() : ""
  const method = String(req.body?.method || row?.method || "GET").trim().toUpperCase()
  const authType = String(req.body?.authType || row?.auth_type || "none").trim().toLowerCase()
  const authHeaderName = String(req.body?.authHeaderName || row?.auth_header_name || "Authorization").trim()
  const authHeaderPrefix = String(req.body?.authHeaderPrefix || row?.auth_header_prefix || "").trim()
  const secret = String(req.body?.apiKeyOrToken || row?.api_key_or_token || "").trim()
  const probeUrl = directUrl || (base ? new URL(apiPath || "", base).toString() : "")

  if (!probeUrl) {
    res.status(400).json({ error: "probe_url_required", hint: "请提供 url 或 sourceId(且清单内需有 api_base_url/api_path)" })
    return
  }

  const headers = { "user-agent": "FinScopeBackend/0.1", accept: "application/json,text/plain,*/*" }
  if (authType === "bearer" && secret) headers[authHeaderName || "Authorization"] = `${authHeaderPrefix || "Bearer"} ${secret}`.trim()
  if (authType === "apikey" && secret) headers[authHeaderName || "x-api-key"] = secret
  if (authType === "oauth" && secret) headers[authHeaderName || "Authorization"] = `${authHeaderPrefix || "Bearer"} ${secret}`.trim()
  if (authType === "session" && secret) headers[authHeaderName || "cookie"] = secret

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const startedAt = Date.now()
  try {
    const r = await fetch(probeUrl, { method, headers, signal: ctrl.signal })
    const latencyMs = Date.now() - startedAt
    const contentType = String(r.headers.get("content-type") || "")
    let snippet = ""
    try {
      const text = await r.text()
      snippet = text.slice(0, 200)
    } catch {}
    res.json({
      ok: r.ok,
      status: r.status,
      statusText: r.statusText,
      latencyMs,
      contentType,
      url: probeUrl,
      method,
      sourceId: row?.source_id || sourceId || null,
      authType,
      hint: r.ok ? "连通成功，可继续做字段映射" : "连通失败，请检查鉴权、URL、反爬策略或IP白名单",
      bodySnippet: snippet,
    })
  } catch (e) {
    res.status(502).json({
      ok: false,
      error: "probe_failed",
      reason: e?.name === "AbortError" ? "timeout" : "network_or_tls_error",
      url: probeUrl,
      method,
      authType,
      timeoutMs,
      hint: "检查网络连通、域名解析、证书、源站防火墙、代理策略",
    })
  } finally {
    clearTimeout(timer)
  }
})

const INFO_SOURCES = [
  { id: "eastmoney", name: "东方财富", type: "投研平台", access: "免费+付费", url: "https://www.eastmoney.com", coverage: ["宏观", "A股", "指数", "资金", "财报", "K线"], highlights: ["资讯与数据整理完善", "覆盖广", "更新快"], dataTypes: ["全球指数", "三市成交额/全A成交", "商业财报", "公告", "K线/分时"] },
  { id: "ths", name: "同花顺", type: "行情交易工具", access: "免费+付费", url: "https://www.10jqka.com.cn", coverage: ["A股", "指数", "技术分析"], highlights: ["指标自定义", "交易工具丰富"], dataTypes: ["量能", "K线形态", "技术指标"] },
  { id: "kaipanla", name: "开盘啦", type: "短线情绪/游资", access: "付费为主", url: "https://www.kaipanla.com", coverage: ["A股", "题材", "游资"], highlights: ["龙虎榜席位", "题材热度"], dataTypes: ["游资动向", "题材热度排名", "龙虎榜"] },
  { id: "pboc", name: "中国人民银行", type: "官方机构", access: "免费", url: "https://www.pbc.gov.cn", coverage: ["货币政策", "金融统计"], highlights: ["权威", "一手数据"], dataTypes: ["货币政策报告", "金融统计数据"] },
  { id: "nbs", name: "国家统计局", type: "官方机构", access: "免费", url: "https://www.stats.gov.cn", coverage: ["宏观经济"], highlights: ["权威", "体系化发布"], dataTypes: ["CPI", "PPI", "PMI", "GDP"] },
  { id: "csrc", name: "证监会/交易所官网", type: "官方机构", access: "免费", url: "https://www.csrc.gov.cn", coverage: ["监管政策", "公告"], highlights: ["监管与公告权威来源"], dataTypes: ["监管政策", "上市公司公告"] },
  { id: "cninfo", name: "巨潮资讯网", type: "公告平台", access: "免费", url: "http://www.cninfo.com.cn", coverage: ["A股公告"], highlights: ["公告最全"], dataTypes: ["上市公司公告"] },
  { id: "chinamoney", name: "中国货币网", type: "官方平台", access: "免费", url: "https://www.chinamoney.com.cn", coverage: ["债券", "利率"], highlights: ["货币市场与债券数据"], dataTypes: ["SHIBOR", "债券市场数据"] },
  { id: "wallstreetcn", name: "华尔街见闻", type: "资讯平台", access: "免费+付费", url: "https://wallstreetcn.com", coverage: ["宏观", "市场"], highlights: ["实时快讯+深度分析"], dataTypes: ["快讯", "深度文章"] },
  { id: "jin10", name: "金十数据", type: "数据日历/快讯", access: "免费+付费", url: "https://www.jin10.com", coverage: ["宏观", "商品", "外汇"], highlights: ["经济日历", "图解财经"], dataTypes: ["经济日历", "实时快讯"] },
  { id: "cls", name: "财联社", type: "快讯平台", access: "免费+付费", url: "https://www.cls.cn", coverage: ["宏观", "市场"], highlights: ["电报式快讯"], dataTypes: ["快讯", "公告解读"] },
  { id: "fed", name: "美联储/FOMC", type: "官方机构", access: "免费", url: "https://www.federalreserve.gov", coverage: ["美国货币政策", "经济预测"], highlights: ["权威", "政策预期锚"], dataTypes: ["FOMC声明/纪要", "SEP经济预测"] },
  { id: "imf", name: "IMF", type: "国际组织", access: "免费", url: "https://www.imf.org", coverage: ["全球宏观"], highlights: ["全球经济展望"], dataTypes: ["WEO", "国别报告"] },
  { id: "worldbank", name: "世界银行", type: "国际组织", access: "免费", url: "https://www.worldbank.org", coverage: ["全球宏观"], highlights: ["发展与宏观数据"], dataTypes: ["全球经济展望", "国别数据"] },
  { id: "bis", name: "BIS（国际清算银行）", type: "国际组织", access: "免费", url: "https://www.bis.org", coverage: ["全球金融体系"], highlights: ["金融体系研究"], dataTypes: ["季度报告", "全球金融体系报告"] },
  { id: "oecd", name: "OECD", type: "国际组织", access: "免费", url: "https://www.oecd.org", coverage: ["宏观预测"], highlights: ["领先指标"], dataTypes: ["领先指标", "经济预测"] },
  { id: "ft", name: "Financial Times", type: "国际媒体", access: "部分免费", url: "https://www.ft.com", coverage: ["全球"], highlights: ["国际视角"], dataTypes: ["宏观与市场报道"] },
  { id: "wsj", name: "WSJ Markets", type: "国际媒体", access: "部分付费", url: "https://www.wsj.com/news/markets", coverage: ["美国"], highlights: ["美股深度"], dataTypes: ["市场深度报道"] },
  { id: "investing", name: "Investing.com", type: "数据工具", access: "免费+付费", url: "https://www.investing.com", coverage: ["多市场"], highlights: ["多市场数据工具"], dataTypes: ["报价", "新闻", "日历"] },
  { id: "tradingeconomics", name: "Trading Economics", type: "宏观数据", access: "免费+付费", url: "https://tradingeconomics.com", coverage: ["多国宏观"], highlights: ["宏观数据可视化"], dataTypes: ["宏观时间序列", "经济日历"] },
  { id: "hkexdisclosure", name: "港交所披露易", type: "资金流向工具", access: "免费", url: "https://www1.hkexnews.hk", coverage: ["港股/北向"], highlights: ["持股披露"], dataTypes: ["北向资金持股明细"] },
  { id: "wind", name: "Wind", type: "金融终端", access: "付费", url: "https://www.wind.com.cn", coverage: ["全市场"], highlights: ["数据库最全"], dataTypes: ["全量金融数据库"] },
  { id: "bloomberg", name: "Bloomberg", type: "金融终端", access: "付费", url: "https://www.bloomberg.com/professional/", coverage: ["全市场"], highlights: ["机构标配"], dataTypes: ["全量金融数据库"] },
  { id: "refinitiv", name: "Refinitiv Eikon", type: "金融终端", access: "付费", url: "https://www.refinitiv.com/en/products/eikon-trading-software", coverage: ["全市场"], highlights: ["机构标配"], dataTypes: ["全量金融数据库"] },
  { id: "joinquant", name: "JoinQuant", type: "量化平台", access: "免费+付费", url: "https://www.joinquant.com", coverage: ["量化"], highlights: ["回测/因子研究"], dataTypes: ["策略回测", "因子研究"] },
  { id: "ricequant", name: "RiceQuant", type: "量化平台", access: "免费+付费", url: "https://www.ricequant.com", coverage: ["量化"], highlights: ["回测/研究"], dataTypes: ["策略回测", "因子研究"] },
  { id: "uqer", name: "Uqer", type: "量化平台", access: "免费+付费", url: "https://uqer.io", coverage: ["量化"], highlights: ["数据/回测"], dataTypes: ["策略回测", "因子研究"] },
  { id: "kantar", name: "凯度消费指数", type: "另类数据", access: "付费", url: "https://www.kantar.com", coverage: ["消费"], highlights: ["非传统视角"], dataTypes: ["消费洞察"] },
  { id: "tianyancha", name: "天眼查", type: "另类数据", access: "免费+付费", url: "https://www.tianyancha.com", coverage: ["企业"], highlights: ["企业关系/风险"], dataTypes: ["企业数据"] },
  { id: "huibo", name: "慧博投研资讯", type: "研报平台", access: "免费+付费", url: "https://www.hibor.com.cn", coverage: ["研报"], highlights: ["研报聚合"], dataTypes: ["深度研报"] },
  { id: "reportedge", name: "ReportEdge", type: "研报平台", access: "付费", url: "https://www.reportedge.com", coverage: ["研报"], highlights: ["研报聚合"], dataTypes: ["深度研报"] },
]

const INFO_GLOSSARY = [
  { term: "量能", type: "指标", summary: "成交量（股数）或成交额（金额），衡量市场活跃度与资金参与度。", usage: ["放量上涨通常更能确认趋势", "缩量反弹/缩量下跌常提示动能不足", "价值投资更关注长期量价结构而非日内噪声"], related: ["成交量", "成交额", "量价配合"] },
  { term: "三市成交额", type: "指标", summary: "常指沪市、深市、创业板（有时也包含全A）当日成交额总和，用于评估流动性。", usage: [">1.5万亿通常代表市场活跃", "<1万亿可能偏低迷，需结合政策与风险偏好"], related: ["流动性", "成交额", "市场情绪"] },
  { term: "全球指数", type: "指标", summary: "道琼斯、纳斯达克、标普500、恒生、日经等指数，用于观察全球风险偏好与宏观联动。", usage: ["美股大跌常影响A股风险偏好", "配合美元与利率观察宏观风险"], related: ["风险偏好", "联动", "宏观"] },
  { term: "黄金坑", type: "概念", summary: "因恐慌性抛售导致的阶段性深跌区域，后续可能出现均值回归式反弹。", usage: ["放量下跌后缩量企稳常被视作信号之一", "需结合基本面与风险事件是否实质改变"], related: ["恐慌", "放量", "锤头线"] },
  { term: "游资", type: "角色", summary: "偏短线的活跃资金（私募/大户等），追逐题材与高弹性标的，可能放大波动。", usage: ["用于理解题材轮动与短线情绪", "价值投资通常避免缺乏基本面支撑的游资炒作"], related: ["龙虎榜", "题材热度", "情绪周期"] },
  { term: "大面", type: "术语", summary: "宏观层面：主要指数整体涨跌与市场普涨/普跌状态。", usage: ["大面红：普涨且量能配合", "大面绿：普跌且风险偏好走弱"], related: ["指数", "成交额", "情绪"] },
  { term: "中面", type: "术语", summary: "中观层面：行业板块/二线指数的涨跌与轮动强弱。", usage: ["观察板块轮动与题材强度", "结合均线/量能判断持续性"], related: ["板块", "轮动", "均线"] },
  { term: "小面", type: "术语", summary: "微观层面：个股或小盘标的的日内/短期波动。", usage: ["易受消息与短炒影响", "需谨慎区分噪声与趋势"], related: ["个股", "短线", "波动"] },
]

app.get("/api/info/sources", (_req, res) => {
  res.json({ items: INFO_SOURCES })
})

app.get("/api/info/glossary", (_req, res) => {
  res.json({ items: INFO_GLOSSARY })
})

app.get("/api/market/catalog", (_req, res) => {
  res.json({
    items: MARKET_CATALOG.map((x) => ({
      id: x.id,
      name: x.name,
      category: x.category,
      sourceName: x.sourceName,
      sourceUrl: x.sourceUrl,
    })),
  })
})

function humanizeCny(n) {
  if (n === null || n === undefined) return null
  const x = Number(n)
  if (!Number.isFinite(x)) return null
  const abs = Math.abs(x)
  if (abs >= 1e12) return { value: +(x / 1e12).toFixed(2), unit: "万亿" }
  if (abs >= 1e8) return { value: +(x / 1e8).toFixed(2), unit: "亿" }
  if (abs >= 1e4) return { value: +(x / 1e4).toFixed(2), unit: "万" }
  return { value: +x.toFixed(0), unit: "元" }
}

async function fetchEastmoneySnapshot(secid) {
  const u = new URL("https://push2.eastmoney.com/api/qt/stock/get")
  u.searchParams.set("secid", String(secid))
  u.searchParams.set("fields", "f58,f43,f170,f48,f6,f47")
  const data = await fetchJsonWithTimeout(u.toString(), 9000, { accept: "application/json", "user-agent": "FinScopeBackend/0.1" })
  const d = data && typeof data === "object" ? data.data : null
  if (!d || typeof d !== "object") return null
  const name = String(d.f58 || "").trim()
  const rawPrice = toNum(d.f43)
  const rawChangePct = toNum(d.f170)
  const price = rawPrice === null ? null : rawPrice / 100
  const changePct = rawChangePct === null ? null : rawChangePct / 100
  const amount = toNum(d.f48 ?? d.f6)
  const volume = toNum(d.f47)
  return { secid: String(secid), name, price, changePct, amount, volume }
}

async function fetchAshareTurnoverProxy() {
  const targets = [
    { key: "sh", label: "沪市(上证指数代理)", secid: "1.000001" },
    { key: "sz", label: "深市(深证成指代理)", secid: "0.399001" },
    { key: "cyb", label: "创业板(创业板指代理)", secid: "0.399006" },
  ]
  const settled = await Promise.allSettled(targets.map((t) => fetchEastmoneySnapshot(t.secid)))
  const items = []
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i]
    const r = settled[i]
    if (r.status !== "fulfilled" || !r.value) continue
    items.push({
      key: t.key,
      label: t.label,
      secid: t.secid,
      name: r.value.name || t.label,
      price: r.value.price,
      changePct: r.value.changePct,
      amountCny: r.value.amount,
      amountHuman: humanizeCny(r.value.amount),
      volume: r.value.volume,
      ts: Date.now(),
    })
  }
  const hasAny = items.some((x) => Number.isFinite(x.amountCny))
  const total = items.reduce((s, x) => s + (Number.isFinite(x.amountCny) ? x.amountCny : 0), 0)
  return { mode: "eastmoney_index_proxy", items, totalAmountCny: hasAny ? total : null, totalAmountHuman: hasAny ? humanizeCny(total) : null }
}

function refreshMarketQuotesWithSoftTimeout(list, timeoutMs) {
  const safeTimeoutMs = clampInt(timeoutMs, 600, 10000, 1800)
  return Promise.race([
    refreshMarketQuotes(list).then(() => true).catch(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), safeTimeoutMs)),
  ])
}

async function ensureMarketCacheFresh(list, options = {}) {
  if (!Array.isArray(list) || list.length === 0) return
  const refresh = options.refresh === true
  const ttlMs = clampInt(options.ttlMs, 1000, 120000, 5000)
  const timeoutMs = clampInt(options.timeoutMs, 600, 10000, 1800)
  const allowBackground = options.allowBackground !== false
  const timeoutErrorTag = String(options.timeoutErrorTag || "").trim()

  const hasAnyCached = list.some((e) => marketCache.byId.has(e.id))
  const hasFreshCached = hasAnyCached && marketCache.lastFetchedAt && Date.now() - marketCache.lastFetchedAt <= ttlMs
  const shouldRefresh = refresh || !hasFreshCached
  if (!shouldRefresh) return

  // Cold start / forced refresh keeps strong behavior.
  if (refresh || !allowBackground || !hasAnyCached) {
    const refreshed = await refreshMarketQuotesWithSoftTimeout(list, timeoutMs)
    if (!refreshed && timeoutErrorTag && !marketCache.lastError) {
      marketCache.lastError = timeoutErrorTag
    }
    return
  }

  void refreshMarketQuotesWithSoftTimeout(list, timeoutMs).then((refreshed) => {
    if (!refreshed && timeoutErrorTag && !marketCache.lastError) {
      marketCache.lastError = timeoutErrorTag
    }
  })
}

app.get("/api/market/activity", async (req, res) => {
  const refresh = String(req.query.refresh || "") === "1"
  const ttlMs = 45_000
  const refreshSoftTimeoutMs = clampInt(req.query.refresh_timeout_ms, 1200, 10000, 4500)
  const globalNames = ["道琼斯", "纳斯达克", "标普500", "恒生指数", "日经225", "德国DAX", "富时100", "沪深300", "上证综指", "创业板指", "美元指数"]
  const entries = globalNames.map((n) => marketIndexByName.get(n)).filter(Boolean)
  const uniq = new Map(entries.map((e) => [e.id, e]))
  const list = Array.from(uniq.values())
  await ensureMarketCacheFresh(list, {
    refresh,
    ttlMs,
    timeoutMs: refreshSoftTimeoutMs,
    allowBackground: true,
    timeoutErrorTag: "market_activity_refresh_timeout",
  })
  const globalIndices = list
    .map((e) => marketCache.byId.get(e.id))
    .filter(Boolean)
    .map((it) => ({
      id: it.id,
      name: it.name,
      provider: it.provider,
      symbol: it.symbol,
      price: it.price,
      changePct: it.change,
      volume: it.volume ?? null,
      ts: it.ts,
      sourceName: it.sourceName,
      sourceUrl: it.sourceUrl,
    }))
  let aShareTurnover = null
  let aShareTurnoverError = null
  try {
    const turnoverCacheKey = "market_activity_ashare_turnover_proxy"
    if (refresh) invalidateCacheKey(turnoverCacheKey)
    aShareTurnover = await cachedAsync(
      turnoverCacheKey,
      { ttlMs: 45_000, ttlOnEmptyMs: 5_000, cacheEmpty: false, maxEntries: 64 },
      () => fetchAshareTurnoverProxy(),
    )
  } catch {
    aShareTurnoverError = "eastmoney_fetch_failed"
  }
  res.json({
    ts: Date.now(),
    globalIndices,
    volumeNote: "量能字段来自上游 provider 的成交量/成交额口径（binance=quoteVolume，stooq=日线volume）",
    aShareTurnover: aShareTurnover
      ? {
          ...aShareTurnover,
          note: "三市成交额为指数成交额代理口径，需用于趋势参考而非精确统计。建议对接东方财富/交易所的权威统计口径以替换代理。",
          source: { id: "eastmoney", name: "东方财富 push2", url: "https://push2.eastmoney.com" },
        }
      : null,
    aShareTurnoverError,
    meta: { cachedAt: marketCache.lastFetchedAt || null, marketError: marketCache.lastError },
  })
})

app.post("/api/market/quotes", async (req, res) => {
  const names = Array.isArray(req.body?.names) ? req.body.names.map((x) => String(x)).filter(Boolean).slice(0, 200) : []
  const entries = names.map((n) => marketIndexByName.get(n)).filter(Boolean)
  const uniq = new Map(entries.map((e) => [e.id, e]))
  const list = Array.from(uniq.values())

  if (list.length === 0) {
    res.json({ items: [], meta: { cachedAt: marketCache.lastFetchedAt || null, error: "no_match" } })
    return
  }

  const ttlMs = 5000
  await ensureMarketCacheFresh(list, {
    refresh: false,
    ttlMs,
    timeoutMs: 1800,
    allowBackground: true,
    timeoutErrorTag: "market_quotes_refresh_timeout",
  })

  const items = list.map((e) => {
    const it = marketCache.byId.get(e.id)
    if (!it) return null
    return {
      id: it.id,
      name: it.name,
      category: it.category,
      provider: it.provider,
      symbol: it.symbol,
      price: it.price,
      change: it.change,
      prevPrice: it.prevPrice,
      volume: it.volume,
      high24h: it.high24h,
      low24h: it.low24h,
      weekChange: it.weekChange ?? null,
      monthChange: it.monthChange ?? null,
      yearChange: it.yearChange ?? null,
      sourceName: it.sourceName,
      sourceUrl: it.sourceUrl,
      ts: it.ts,
    }
  }).filter(Boolean)

  res.json({ items, meta: { cachedAt: marketCache.lastFetchedAt || null, error: marketCache.lastError, count: items.length, cacheSize: marketCache.byId.size, refreshing: marketCache.isRefreshing } })
})

app.get("/api/market/assets", async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 500, 200)
  const refresh = String(req.query.refresh || "") === "1"
  const category = String(req.query.category || "").trim()
  const q = String(req.query.q || "").trim().toLowerCase()
  const names = String(req.query.names || "").trim()
  const nameSet = names
    ? new Set(names.split(",").map((x) => String(x).trim()).filter(Boolean).slice(0, 200))
    : null

  let list = MARKET_CATALOG.slice()
  if (category && category !== "全部") list = list.filter((x) => x.category === category)
  if (nameSet) list = list.filter((x) => nameSet.has(x.name))
  if (q) list = list.filter((x) => x.name.toLowerCase().includes(q) || x.category.toLowerCase().includes(q))
  if (limit) list = list.slice(0, limit)

  if (list.length === 0) {
    res.json({ items: [], meta: { cachedAt: marketCache.lastFetchedAt || null, error: "no_match" } })
    return
  }

  const ttlMs = 5000
  await ensureMarketCacheFresh(list, {
    refresh,
    ttlMs,
    timeoutMs: 1800,
    allowBackground: true,
    timeoutErrorTag: "market_assets_refresh_timeout",
  })

  const items = list.map((e) => {
    const it = marketCache.byId.get(e.id)
    if (!it) return null
    return {
      id: it.id,
      name: it.name,
      category: it.category,
      provider: it.provider,
      symbol: it.symbol,
      price: it.price,
      change: it.change,
      prevPrice: it.prevPrice,
      volume: it.volume,
      high24h: it.high24h,
      low24h: it.low24h,
      weekChange: it.weekChange ?? null,
      monthChange: it.monthChange ?? null,
      yearChange: it.yearChange ?? null,
      sourceName: it.sourceName,
      sourceUrl: it.sourceUrl,
      ts: it.ts,
    }
  }).filter(Boolean)

  res.json({
    items,
    meta: {
      cachedAt: marketCache.lastFetchedAt || null,
      error: marketCache.lastError,
      count: items.length,
      cacheSize: marketCache.byId.size,
      refreshing: marketCache.isRefreshing,
    },
  })
})

const OKX_FUTURE_EVENTS = []

app.get("/api/okx/future-events", async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 200, 50)
  const refresh = String(req.query.refresh || "") === "1"
  if (refresh) await refreshCalendar()

  if (calendarCache.items.length > 0) {
    res.json({ items: calendarCache.items.slice(0, limit), meta: { backend: "rss_calendar", cachedAt: calendarCache.lastFetchedAt } })
    return
  }

  const url = String(process.env.OKX_EVENTS_URL || "").trim()
  if (url) {
    try {
      if (refresh || !globalThis.__okxEventsCache || Date.now() - globalThis.__okxEventsCache.at > 30 * 1000) {
        const data = await fetchJsonWithTimeout(url, 9000, { accept: "application/json" })
        const items = Array.isArray(data?.items) ? data.items : (Array.isArray(data) ? data : [])
        globalThis.__okxEventsCache = { items, at: Date.now() }
      }
      const cached = globalThis.__okxEventsCache
      res.json({ items: (Array.isArray(cached.items) ? cached.items : []).slice(0, limit), meta: { backend: "OKX_EVENTS_URL", cachedAt: cached.at } })
      return
    } catch {
      res.json({ items: OKX_FUTURE_EVENTS.slice(0, limit), meta: { backend: "fallback", error: "okx_fetch_failed" } })
      return
    }
  }
  res.json({ items: OKX_FUTURE_EVENTS.slice(0, limit), meta: { backend: "fallback" } })
})

function opinionCategoryFromAsset(asset) {
  if (!asset) return null
  const m = marketIndexByName.get(String(asset))
  if (m && m.category) return m.category
  return null
}

function opinionCategoryFromText(text) {
  const t = String(text || "")
  if (/(BTC|ETH|SOL|加密|链上|交易所|期权|合约|资金费率|爆仓)/i.test(t)) return "加密货币"
  if (/(CPI|PPI|FOMC|非农|GDP|PMI|通胀|美联储|降息|加息)/i.test(t)) return "宏观"
  if (/(黄金|白银|原油|天然气|库存|OPEC|EIA)/i.test(t)) return "大宗商品"
  if (/(美元|欧元|日元|汇率|DXY|USDCNY|USDJPY|EURUSD)/i.test(t)) return "外汇"
  if (/(纳斯达克|标普|道琼斯|恒生|上证|沪深300|指数)/i.test(t)) return "指数"
  return "其他"
}

function normalizeOpinionItems(input) {
  const arr = Array.isArray(input) ? input : []
  const items = []
  for (const raw of arr.slice(0, 200)) {
    if (!raw || typeof raw !== "object") continue
    const platform = String(raw.platform || "").trim() || "未知平台"
    const asset = String(raw.asset || "").trim()
    const content = String(raw.content || "").trim()
    if (!content) continue
    const stance = String(raw.stance || "").trim() || "中性"
    const heat = Number(raw.heat)
    const timestamp = Number(raw.timestamp)
    const category = String(raw.category || "").trim() || opinionCategoryFromAsset(asset) || opinionCategoryFromText(content)
    items.push({
      id: String(raw.id || `op_${Date.now()}_${Math.random().toString(16).slice(2)}`).slice(0, 80),
      platform: platform.slice(0, 20),
      asset: asset.slice(0, 40),
      content: content.slice(0, 240),
      stance: stance.slice(0, 6),
      heat: Number.isFinite(heat) ? Math.max(0, Math.min(100, Math.round(heat))) : 60,
      timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
      category: category.slice(0, 12),
    })
  }
  return items
}

function extractTokens(text) {
  const t = String(text || "").toLowerCase()
  const raw = t.match(/[a-z0-9_]{2,}|[\u4e00-\u9fa5]{2,}/g) || []
  const stop = new Set(["一个", "什么", "不是", "可以", "已经", "出现", "目前", "市场", "影响", "因为", "所以", "导致", "可能", "预计", "这次", "今天", "明天", "我们", "他们", "这个", "那个", "进行", "发布", "数据", "观点"])
  return raw.filter((w) => w.length >= 2 && !stop.has(w)).slice(0, 40)
}

function buildOpinionTopics(items, limit) {
  const map = new Map()
  for (const it of items) {
    const toks = extractTokens(it.content).concat(extractTokens(it.asset))
    for (const w of toks) {
      const cur = map.get(w) || { topic: w, heat: 0, count: 0 }
      cur.heat += it.heat
      cur.count += 1
      map.set(w, cur)
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.heat - a.heat)
    .slice(0, limit)
    .map((x) => ({ topic: x.topic, heat: Math.round(x.heat / Math.max(1, x.count)) }))
}

async function readOpinionStore() {
  const storeUrl = new URL("./.finscope_data/opinion.json", import.meta.url)
  return await readJson(storeUrl, { items: [] })
}

async function writeOpinionStore(items) {
  const storeUrl = new URL("./.finscope_data/opinion.json", import.meta.url)
  await writeJson(storeUrl, { items })
}

function generateOpinionSeed(count) {
  return []
}

function stanceFromText(text) {
  const t = String(text || "")
  if (/(bullish|buy|long|breakout|moon|uptrend|看多|做多|买入|突破|拉升|上涨)/i.test(t)) return "看多"
  if (/(bearish|sell|short|dump|downtrend|rug|看空|做空|卖出|下跌|回撤|砸盘)/i.test(t)) return "看空"
  if (/(panic|fear|crash|爆仓|恐慌|暴跌)/i.test(t)) return "恐慌"
  if (/(greed|fomo|暴涨|贪婪)/i.test(t)) return "贪婪"
  return "中性"
}

function inferAssetFromText(text) {
  const t = String(text || "")
  const map = [
    ["BTC", /(BTC|比特币)/i],
    ["ETH", /(ETH|以太坊)/i],
    ["SOL", /(SOL)/i],
    ["XRP", /(XRP|瑞波)/i],
    ["DOGE", /(DOGE)/i],
    ["BNB", /(BNB)/i],
    ["黄金", /(黄金|XAU)/i],
    ["白银", /(白银|XAG)/i],
    ["美原油", /(原油|WTI|CL\b)/i],
    ["布伦特原油", /(布伦特|BRENT)/i],
    ["美元指数", /(DXY|美元指数)/i],
    ["欧元美元", /(EURUSD|欧元美元)/i],
    ["美元日元", /(USDJPY|美元日元)/i],
    ["纳斯达克", /(NASDAQ|纳斯达克)/i],
    ["标普500", /(S&P|SPX|标普500)/i],
    ["道琼斯", /(DJI|道琼斯)/i],
  ]
  for (const [a, re] of map) {
    if (re.test(t)) return a
  }
  return ""
}

const VERIFY_SUPPORTED_INDICATORS = [
  "RSI超买(>70)",
  "RSI超卖(<30)",
  "RSI偏多(50-70)",
  "均线金叉(5/20)",
  "均线金叉(10/60)",
  "MA多头排列",
  "MA空头排列",
  "MACD金叉",
  "MACD死叉",
  "KDJ金叉",
  "KDJ死叉",
  "放量上涨",
  "缩量下跌",
  "成交量突破20日均量",
  "布林带上轨突破",
  "布林带下轨支撑",
  "布林带收窄",
  "ATR波动率扩大",
  "OBV能量潮上升",
  "威廉指标超卖",
]

const VERIFY_INDICATOR_DIR = new Map([
  ["RSI超买(>70)", -1],
  ["RSI超卖(<30)", 1],
  ["RSI偏多(50-70)", 1],
  ["均线金叉(5/20)", 1],
  ["均线金叉(10/60)", 1],
  ["MA多头排列", 1],
  ["MA空头排列", -1],
  ["MACD金叉", 1],
  ["MACD死叉", -1],
  ["KDJ金叉", 1],
  ["KDJ死叉", -1],
  ["放量上涨", 1],
  ["缩量下跌", -1],
  ["成交量突破20日均量", 1],
  ["布林带上轨突破", 1],
  ["布林带下轨支撑", 1],
  ["布林带收窄", 0],
  ["ATR波动率扩大", 0],
  ["OBV能量潮上升", 1],
  ["威廉指标超卖", 1],
])

function parseTimeMs(v) {
  if (v === null || v === undefined) return null
  if (typeof v === "number" && Number.isFinite(v)) return v > 2e12 ? v : v > 2e9 ? v * 1000 : null
  const s = String(v).trim()
  if (!s) return null
  const n = Number(s)
  if (Number.isFinite(n)) return parseTimeMs(n)
  const t = Date.parse(s)
  return Number.isFinite(t) ? t : null
}

function detectIndicatorFromText(text) {
  const t = String(text || "").trim()
  if (!t) return ""
  for (const k of VERIFY_SUPPORTED_INDICATORS) {
    if (t.includes(k)) return k
  }
  return ""
}

function containsLogicConflict(text) {
  const t = String(text || "")
  const up = /(bullish|buy|long|breakout|moon|uptrend|看多|做多|买入|突破|拉升|上涨)/i.test(t)
  const down = /(bearish|sell|short|dump|downtrend|rug|看空|做空|卖出|下跌|回撤|砸盘)/i.test(t)
  return up && down
}

function verifyReasonMessage(reason, extra) {
  switch (reason) {
    case "text_too_short":
      return "文本过短，无法提取可验证观点。"
    case "logic_conflict":
      return "同一条内容同时包含明显看多和看空表达，方向冲突。"
    case "asset_not_supported":
      return `识别到资产“${extra || ""}”，但当前市场目录不支持该标的。`
    case "indicator_not_supported":
      return `指标“${extra || ""}”不在当前可回测指标清单中。`
    case "asset_missing_for_indicator":
      return "识别到技术指标，但没有找到对应资产。"
    case "asset_missing":
      return "没有识别到可回测资产。"
    case "timestamp_missing":
      return "事件类观点缺少可解析时间，无法对齐历史K线。"
    case "direction_unknown":
      return "未识别出明确方向，无法判断看多或看空。"
    case "history_unavailable":
      return `历史数据不可用：${extra || "无法拉取足够K线。"}` 
    default:
      return reason ? `未通过校验：${reason}` : "未通过校验。"
  }
}

function buildVerifyAcceptanceExplanation(item) {
  if (!item || typeof item !== "object") return []
  if (item.kind === "indicator") {
    return [
      `识别为技术指标观点：${item.indicator}`,
      `匹配资产：${item.asset}`,
      `数据源：${item.provider}:${item.symbol}`,
    ]
  }
  return [
    `识别为事件驱动观点，方向：${item.stance || (item.direction > 0 ? "看多" : "看空")}`,
    `匹配资产：${item.asset}`,
    "已解析事件时间，可用于历史对齐回测。",
  ]
}

function buildVerifyResultExplanation(item) {
  const lines = []
  if (!item || typeof item !== "object") return lines
  if (item.kind === "indicator") {
    if (Number.isFinite(item.occurrences)) lines.push(`历史样本命中${item.occurrences}次。`)
    if (Number.isFinite(item.sample)) lines.push(`统计样本数${item.sample}。`)
    if (item.winRate !== null && item.winRate !== undefined) lines.push(`方向胜率${item.winRate}%。`)
    if (item.avgAbsReturn !== null && item.avgAbsReturn !== undefined) lines.push(`平均绝对波动${item.avgAbsReturn}%。`)
  } else if (item.kind === "event") {
    if (item.entryTime) lines.push(`入场时间${item.entryTime}。`)
    if (item.entryPrice !== null && item.entryPrice !== undefined) lines.push(`入场价格${item.entryPrice}。`)
    const first = Array.isArray(item.horizons) ? item.horizons[0] : null
    if (first) lines.push(`首个观察窗口${first.bars}日收益${first.returnPct}%${first.hit ? "，方向一致。" : "，方向不一致。"}`)
  }
  if (item.analysis) lines.push(item.analysis)
  return lines
}

function summarizeVerifyResults(results, skipped, errors, horizons) {
  const byProvider = new Map()
  const byKind = new Map()
  const byIndicator = new Map()
  const byStance = new Map()
  const horizonStats = new Map()

  for (const h of horizons || []) {
    if (!Number.isFinite(h)) continue
    horizonStats.set(Number(h), { bars: Number(h), sample: 0, hitCount: 0, avgReturnSum: 0, avgReturnCount: 0 })
  }

  for (const item of Array.isArray(results) ? results : []) {
    const provider = String(item?.provider || "unknown")
    const kind = String(item?.kind || "unknown")
    const indicator = String(item?.indicator || "").trim()
    const stance = item?.kind === "event" ? String(item?.stance || "未知") : item?.direction === 1 ? "看多指标" : item?.direction === -1 ? "看空指标" : "中性指标"

    byProvider.set(provider, (byProvider.get(provider) || 0) + 1)
    byKind.set(kind, (byKind.get(kind) || 0) + 1)
    if (indicator) byIndicator.set(indicator, (byIndicator.get(indicator) || 0) + 1)
    byStance.set(stance, (byStance.get(stance) || 0) + 1)

    const itemHorizons = Array.isArray(item?.horizons) ? item.horizons : []
    for (const row of itemHorizons) {
      const bars = Number(row?.bars)
      if (!Number.isFinite(bars) || !horizonStats.has(bars)) continue
      const stat = horizonStats.get(bars)
      if (kind === "indicator") {
        const sample = Number(row?.sample)
        if (Number.isFinite(sample) && sample > 0) {
          stat.sample += sample
          if (Number.isFinite(row?.winRate)) stat.hitCount += Math.round((Number(row.winRate) / 100) * sample)
          if (Number.isFinite(row?.avgReturn)) {
            stat.avgReturnSum += Number(row.avgReturn) * sample
            stat.avgReturnCount += sample
          }
        }
      } else if (kind === "event") {
        const ret = Number(row?.returnPct)
        stat.sample += 1
        if (row?.hit === true) stat.hitCount += 1
        if (Number.isFinite(ret)) {
          stat.avgReturnSum += ret
          stat.avgReturnCount += 1
        }
      }
    }
  }

  return {
    byProvider: Array.from(byProvider.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    byKind: Array.from(byKind.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    byIndicator: Array.from(byIndicator.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 12),
    byStance: Array.from(byStance.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    horizons: Array.from(horizonStats.values()).map((x) => ({
      bars: x.bars,
      sample: x.sample,
      hitRate: x.sample > 0 ? +((x.hitCount / x.sample) * 100).toFixed(2) : null,
      avgReturn: x.avgReturnCount > 0 ? +(x.avgReturnSum / x.avgReturnCount).toFixed(3) : null,
    })),
    skippedCount: Array.isArray(skipped) ? skipped.length : 0,
    errorCount: Array.isArray(errors) ? errors.length : 0,
  }
}

function normalizeVerifyItems(raw) {
  const arr = Array.isArray(raw) ? raw : []
  const accepted = []
  const rejected = []
  for (let i = 0; i < Math.min(arr.length, 400); i++) {
    const x = arr[i]
    const id = (x && typeof x === "object" && x.id) ? String(x.id).slice(0, 80) : `it_${Date.now()}_${i}_${randomBytes(4).toString("hex")}`
    const text = (typeof x === "string" ? x : (x && typeof x === "object" ? String(x.text || x.content || x.title || "").trim() : "")).slice(0, 2000)
    const kindRaw = x && typeof x === "object" ? String(x.kind || x.type || "").trim().toLowerCase() : ""
    if (!text || text.length < 6) {
      rejected.push({ id, text, reason: "text_too_short", explanation: verifyReasonMessage("text_too_short") })
      continue
    }
    if (containsLogicConflict(text)) {
      rejected.push({ id, text, reason: "logic_conflict", explanation: verifyReasonMessage("logic_conflict") })
      continue
    }
    const indicator = (x && typeof x === "object" && typeof x.indicator === "string" ? String(x.indicator).trim() : "") || detectIndicatorFromText(text)
    const isIndicator = kindRaw === "indicator" || Boolean(indicator)
    const assetRaw = x && typeof x === "object" ? String(x.asset || x.symbol || "").trim() : ""
    const asset = (assetRaw || inferAssetFromText(text)).trim()
    const entry = asset ? marketIndexByName.get(asset) : null
    if (!entry && asset) {
      rejected.push({ id, text, reason: "asset_not_supported", explanation: verifyReasonMessage("asset_not_supported", asset), asset })
      continue
    }
    if (isIndicator) {
      const name = indicator || ""
      if (!name || !VERIFY_INDICATOR_DIR.has(name)) {
        rejected.push({ id, text, reason: "indicator_not_supported", explanation: verifyReasonMessage("indicator_not_supported", name), indicator: name })
        continue
      }
      if (!entry) {
        rejected.push({ id, text, reason: "asset_missing_for_indicator", explanation: verifyReasonMessage("asset_missing_for_indicator") })
        continue
      }
      const item = {
        id,
        kind: "indicator",
        text,
        asset,
        provider: entry.provider,
        symbol: entry.symbol,
        timeframe: "1d",
        indicator: name,
      }
      accepted.push({ ...item, explanation: buildVerifyAcceptanceExplanation(item) })
      continue
    }
    const ts = parseTimeMs(x && typeof x === "object" ? (x.timestamp ?? x.ts ?? x.time) : null)
    const stance = stanceFromText(text)
    const dir = stance === "看多" ? 1 : stance === "看空" ? -1 : 0
    if (!entry) {
      rejected.push({ id, text, reason: "asset_missing", explanation: verifyReasonMessage("asset_missing") })
      continue
    }
    if (!ts) {
      rejected.push({ id, text, reason: "timestamp_missing", explanation: verifyReasonMessage("timestamp_missing") })
      continue
    }
    if (!dir) {
      rejected.push({ id, text, reason: "direction_unknown", explanation: verifyReasonMessage("direction_unknown") })
      continue
    }
    const item = {
      id,
      kind: "event",
      text,
      asset,
      provider: entry.provider,
      symbol: entry.symbol,
      timeframe: "1d",
      ts,
      direction: dir,
      stance,
    }
    accepted.push({ ...item, explanation: buildVerifyAcceptanceExplanation(item) })
  }
  return { accepted, rejected }
}

async function ensureKlines(symbol, provider, limit = 800) {
  const timeframe = "1d"
  const cntRow = db.prepare("SELECT COUNT(1) AS c FROM klines WHERE symbol = ? AND timeframe = ?").get(symbol, timeframe)
  const cnt = cntRow && Number(cntRow.c) ? Number(cntRow.c) : 0
  if (cnt >= Math.min(200, limit)) return
  if (provider === "binance") {
    const u = new URL("https://api.binance.com/api/v3/klines")
    u.searchParams.set("symbol", symbol)
    u.searchParams.set("interval", "1d")
    u.searchParams.set("limit", String(Math.min(1000, Math.max(200, limit))))
    const raw = await fetchJsonWithTimeout(u.toString(), 15000, { accept: "application/json" })
    const rows = Array.isArray(raw) ? raw : []
    const stmt = db.prepare("INSERT OR IGNORE INTO klines (symbol, timeframe, open, high, low, close, volume, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    const insertMany = db.transaction((bars) => {
      for (const b of bars) stmt.run(symbol, timeframe, b.open, b.high, b.low, b.close, b.volume, b.timestamp)
    })
    const bars = []
    for (const r of rows) {
      if (!Array.isArray(r) || r.length < 6) continue
      const openTime = Number(r[0])
      const o = Number(r[1])
      const h = Number(r[2])
      const l = Number(r[3])
      const c = Number(r[4])
      const v = Number(r[5])
      if (!Number.isFinite(openTime) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || !Number.isFinite(v)) continue
      bars.push({ timestamp: new Date(openTime).toISOString(), open: o, high: h, low: l, close: c, volume: v })
    }
    if (bars.length) insertMany(bars)
  } else if (provider === "sina") {
    const rawSym = String(symbol || "").replace(/\.(ss|sz|cn)$/i, "")
    if (!/^\d{6}$/.test(rawSym)) return
    const sinaBars = await fetchSinaKline(rawSym, 240, Math.min(1000, Math.max(200, limit)))
    if (!Array.isArray(sinaBars) || sinaBars.length === 0) return
    const stmt = db.prepare("INSERT OR IGNORE INTO klines (symbol, timeframe, open, high, low, close, volume, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    const insertMany = db.transaction((bars) => {
      for (const b of bars) stmt.run(symbol, timeframe, b.open, b.high, b.low, b.close, b.volume, b.timestamp)
    })
    const bars = sinaBars
      .map((b) => ({
        timestamp: String(b?.timestamp || "").trim(),
        open: Number(b?.open),
        high: Number(b?.high),
        low: Number(b?.low),
        close: Number(b?.close),
        volume: Number(b?.volume),
      }))
      .filter((b) => b.timestamp && [b.open, b.high, b.low, b.close].every(Number.isFinite) && Number.isFinite(b.volume))
    if (bars.length) insertMany(bars)
  } else if (provider === "stooq") {
    const u = new URL("https://stooq.com/q/d/l/")
    u.searchParams.set("s", symbol)
    u.searchParams.set("i", "d")
    const csv = await fetchWithTimeout(u.toString(), 15000)
    const lines = String(csv || "").trim().split("\n").filter(Boolean)
    if (lines.length < 3) return
    const head = lines[0].toLowerCase()
    const hasVol = head.includes("vol")
    const body = lines.slice(1).slice(-Math.max(300, limit))
    const stmt = db.prepare("INSERT OR IGNORE INTO klines (symbol, timeframe, open, high, low, close, volume, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    const insertMany = db.transaction((bars) => {
      for (const b of bars) stmt.run(symbol, timeframe, b.open, b.high, b.low, b.close, b.volume, b.timestamp)
    })
    const bars = []
    for (const ln of body) {
      const parts = ln.split(",").map((x) => x.trim())
      if (parts.length < 5) continue
      const ts = Date.parse(parts[0])
      const o = Number(parts[1])
      const h = Number(parts[2])
      const l = Number(parts[3])
      const c = Number(parts[4])
      const v = hasVol && parts[5] !== undefined ? Number(parts[5]) : 0
      if (!Number.isFinite(ts) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || !Number.isFinite(v)) continue
      bars.push({ timestamp: new Date(ts).toISOString(), open: o, high: h, low: l, close: c, volume: v })
    }
    if (bars.length) insertMany(bars)
  }
}

function readBars(symbol, limit = 800) {
  const timeframe = "1d"
  const rows = db
    .prepare("SELECT timestamp, open, high, low, close, volume FROM klines WHERE symbol = ? AND timeframe = ? ORDER BY timestamp DESC LIMIT ?")
    .all(symbol, timeframe, Math.min(2000, Math.max(200, limit)))
    .reverse()
  return rows.map((r) => ({
    time: String(r.timestamp),
    ts: Date.parse(String(r.timestamp)),
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.close),
    volume: Number(r.volume),
  })).filter((b) => Number.isFinite(b.ts) && Number.isFinite(b.open) && Number.isFinite(b.high) && Number.isFinite(b.low) && Number.isFinite(b.close))
}

function smaAt(sumArr, i, period) {
  const start = i - period + 1
  if (start < 0) return null
  const sum = sumArr[i] - (start > 0 ? sumArr[start - 1] : 0)
  return sum / period
}

function stdAt(values, i, period) {
  const start = i - period + 1
  if (start < 0) return null
  let mean = 0
  for (let k = start; k <= i; k++) mean += values[k]
  mean /= period
  let v = 0
  for (let k = start; k <= i; k++) {
    const d = values[k] - mean
    v += d * d
  }
  return Math.sqrt(v / period)
}

function emaSeries(values, period) {
  const out = new Array(values.length).fill(null)
  const k = 2 / (period + 1)
  let prev = null
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (!Number.isFinite(v)) continue
    if (prev === null) {
      let sum = 0
      let cnt = 0
      for (let j = Math.max(0, i - period + 1); j <= i; j++) {
        const vv = values[j]
        if (Number.isFinite(vv)) { sum += vv; cnt++ }
      }
      if (!cnt) continue
      prev = sum / cnt
      out[i] = prev
      continue
    }
    prev = v * k + prev * (1 - k)
    out[i] = prev
  }
  return out
}

function rsiSeries(values, period) {
  const out = new Array(values.length).fill(null)
  let gain = 0
  let loss = 0
  for (let i = 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1]
    if (!Number.isFinite(diff)) continue
    const g = Math.max(0, diff)
    const l = Math.max(0, -diff)
    if (i <= period) {
      gain += g
      loss += l
      if (i === period) {
        const rs = loss === 0 ? 100 : gain / loss
        out[i] = 100 - 100 / (1 + rs)
      }
      continue
    }
    gain = (gain * (period - 1) + g) / period
    loss = (loss * (period - 1) + l) / period
    const rs = loss === 0 ? 100 : gain / loss
    out[i] = 100 - 100 / (1 + rs)
  }
  return out
}

function atrSeries(bars, period) {
  const out = new Array(bars.length).fill(null)
  const tr = new Array(bars.length).fill(null)
  for (let i = 0; i < bars.length; i++) {
    const cur = bars[i]
    if (i === 0) {
      tr[i] = cur.high - cur.low
      continue
    }
    const prev = bars[i - 1]
    const a = cur.high - cur.low
    const b = Math.abs(cur.high - prev.close)
    const c = Math.abs(cur.low - prev.close)
    tr[i] = Math.max(a, b, c)
  }
  let prev = null
  for (let i = 0; i < tr.length; i++) {
    const v = tr[i]
    if (!Number.isFinite(v)) continue
    if (i < period) continue
    if (prev === null) {
      let sum = 0
      let cnt = 0
      for (let j = i - period + 1; j <= i; j++) {
        const tv = tr[j]
        if (Number.isFinite(tv)) { sum += tv; cnt++ }
      }
      if (!cnt) continue
      prev = sum / cnt
      out[i] = prev
      continue
    }
    prev = (prev * (period - 1) + v) / period
    out[i] = prev
  }
  return out
}

function obvSeries(bars) {
  const out = new Array(bars.length).fill(null)
  let cur = 0
  out[0] = 0
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1]
    const b = bars[i]
    if (b.close > prev.close) cur += b.volume
    else if (b.close < prev.close) cur -= b.volume
    out[i] = cur
  }
  return out
}

function kdjSeries(bars, period = 9) {
  const k = new Array(bars.length).fill(null)
  const d = new Array(bars.length).fill(null)
  const j = new Array(bars.length).fill(null)
  let prevK = 50
  let prevD = 50
  for (let i = 0; i < bars.length; i++) {
    const start = i - period + 1
    if (start < 0) continue
    let hh = -Infinity
    let ll = Infinity
    for (let t = start; t <= i; t++) {
      const h = bars[t].high
      const l = bars[t].low
      if (h > hh) hh = h
      if (l < ll) ll = l
    }
    const c = bars[i].close
    if (!Number.isFinite(hh) || !Number.isFinite(ll) || !Number.isFinite(c) || hh === ll) continue
    const rsv = ((c - ll) / (hh - ll)) * 100
    const curK = (2 / 3) * prevK + (1 / 3) * rsv
    const curD = (2 / 3) * prevD + (1 / 3) * curK
    const curJ = 3 * curK - 2 * curD
    prevK = curK
    prevD = curD
    k[i] = curK
    d[i] = curD
    j[i] = curJ
  }
  return { k, d, j }
}

function williamsRAt(bars, i, period = 14) {
  const start = i - period + 1
  if (start < 0) return null
  let hh = -Infinity
  let ll = Infinity
  for (let t = start; t <= i; t++) {
    const h = bars[t].high
    const l = bars[t].low
    if (h > hh) hh = h
    if (l < ll) ll = l
  }
  const c = bars[i].close
  if (!Number.isFinite(hh) || !Number.isFinite(ll) || !Number.isFinite(c) || hh === ll) return null
  return ((hh - c) / (hh - ll)) * -100
}

function evalIndicatorSignal(indicatorName, series, i) {
  const nm = String(indicatorName || "").trim()
  if (!nm) return null
  const { bars, closes, volumes, closeSum, volSum, macd, signal, rsi14, atr14, obv, kdj } = series
  if (nm === "RSI超买(>70)") return rsi14[i] !== null ? rsi14[i] > 70 : null
  if (nm === "RSI超卖(<30)") return rsi14[i] !== null ? rsi14[i] < 30 : null
  if (nm === "RSI偏多(50-70)") return rsi14[i] !== null ? (rsi14[i] >= 50 && rsi14[i] <= 70) : null
  if (nm === "均线金叉(5/20)") {
    const a0 = smaAt(closeSum, i - 1, 5)
    const b0 = smaAt(closeSum, i - 1, 20)
    const a1 = smaAt(closeSum, i, 5)
    const b1 = smaAt(closeSum, i, 20)
    if (a0 === null || b0 === null || a1 === null || b1 === null) return null
    return a0 <= b0 && a1 > b1
  }
  if (nm === "均线金叉(10/60)") {
    const a0 = smaAt(closeSum, i - 1, 10)
    const b0 = smaAt(closeSum, i - 1, 60)
    const a1 = smaAt(closeSum, i, 10)
    const b1 = smaAt(closeSum, i, 60)
    if (a0 === null || b0 === null || a1 === null || b1 === null) return null
    return a0 <= b0 && a1 > b1
  }
  if (nm === "MA多头排列") {
    const m5 = smaAt(closeSum, i, 5)
    const m20 = smaAt(closeSum, i, 20)
    const m60 = smaAt(closeSum, i, 60)
    if (m5 === null || m20 === null || m60 === null) return null
    return m5 > m20 && m20 > m60
  }
  if (nm === "MA空头排列") {
    const m5 = smaAt(closeSum, i, 5)
    const m20 = smaAt(closeSum, i, 20)
    const m60 = smaAt(closeSum, i, 60)
    if (m5 === null || m20 === null || m60 === null) return null
    return m5 < m20 && m20 < m60
  }
  if (nm === "MACD金叉") {
    const m0 = macd[i - 1]
    const s0 = signal[i - 1]
    const m1 = macd[i]
    const s1 = signal[i]
    if (!Number.isFinite(m0) || !Number.isFinite(s0) || !Number.isFinite(m1) || !Number.isFinite(s1)) return null
    return m0 <= s0 && m1 > s1
  }
  if (nm === "MACD死叉") {
    const m0 = macd[i - 1]
    const s0 = signal[i - 1]
    const m1 = macd[i]
    const s1 = signal[i]
    if (!Number.isFinite(m0) || !Number.isFinite(s0) || !Number.isFinite(m1) || !Number.isFinite(s1)) return null
    return m0 >= s0 && m1 < s1
  }
  if (nm === "KDJ金叉") {
    const k0 = kdj.k[i - 1]
    const d0 = kdj.d[i - 1]
    const k1 = kdj.k[i]
    const d1 = kdj.d[i]
    if (!Number.isFinite(k0) || !Number.isFinite(d0) || !Number.isFinite(k1) || !Number.isFinite(d1)) return null
    return k0 <= d0 && k1 > d1
  }
  if (nm === "KDJ死叉") {
    const k0 = kdj.k[i - 1]
    const d0 = kdj.d[i - 1]
    const k1 = kdj.k[i]
    const d1 = kdj.d[i]
    if (!Number.isFinite(k0) || !Number.isFinite(d0) || !Number.isFinite(k1) || !Number.isFinite(d1)) return null
    return k0 >= d0 && k1 < d1
  }
  if (nm === "放量上涨") {
    const vma = smaAt(volSum, i, 20)
    if (vma === null) return null
    return volumes[i] > vma && closes[i] > bars[i].open
  }
  if (nm === "缩量下跌") {
    const vma = smaAt(volSum, i, 20)
    if (vma === null) return null
    return volumes[i] < vma && closes[i] < bars[i].open
  }
  if (nm === "成交量突破20日均量") {
    const vma = smaAt(volSum, i, 20)
    if (vma === null) return null
    return volumes[i] > vma * 1.5
  }
  if (nm === "布林带上轨突破") {
    const mid = smaAt(closeSum, i, 20)
    const sd = stdAt(closes, i, 20)
    if (mid === null || sd === null) return null
    return closes[i] > mid + 2 * sd
  }
  if (nm === "布林带下轨支撑") {
    const mid = smaAt(closeSum, i, 20)
    const sd = stdAt(closes, i, 20)
    if (mid === null || sd === null) return null
    return bars[i].low < mid - 2 * sd && closes[i] > mid - 2 * sd
  }
  if (nm === "布林带收窄") {
    const mid = smaAt(closeSum, i, 20)
    const sd = stdAt(closes, i, 20)
    if (mid === null || sd === null || mid === 0) return null
    return (4 * sd) / mid < 0.04
  }
  if (nm === "ATR波动率扩大") {
    const a = atr14[i]
    if (!Number.isFinite(a)) return null
    let sum = 0
    let cnt = 0
    for (let j = i - 19; j <= i; j++) {
      if (j < 0) continue
      const v = atr14[j]
      if (Number.isFinite(v)) { sum += v; cnt++ }
    }
    if (!cnt) return null
    return a > sum / cnt
  }
  if (nm === "OBV能量潮上升") {
    const o0 = obv[i - 1]
    const o1 = obv[i]
    if (!Number.isFinite(o0) || !Number.isFinite(o1)) return null
    return o1 > o0
  }
  if (nm === "威廉指标超卖") {
    const w = williamsRAt(bars, i, 14)
    return w !== null ? w < -80 : null
  }
  return null
}

function buildSeries(bars) {
  const closes = bars.map((b) => b.close)
  const volumes = bars.map((b) => Number.isFinite(b.volume) ? b.volume : 0)
  const closeSum = closes.reduce((a, v, i) => { a[i] = (i ? a[i - 1] : 0) + v; return a }, new Array(closes.length).fill(0))
  const volSum = volumes.reduce((a, v, i) => { a[i] = (i ? a[i - 1] : 0) + v; return a }, new Array(volumes.length).fill(0))
  const ema12 = emaSeries(closes, 12)
  const ema26 = emaSeries(closes, 26)
  const macd = closes.map((_, i) => (ema12[i] !== null && ema26[i] !== null ? ema12[i] - ema26[i] : null))
  const signal = (() => {
    const out = new Array(macd.length).fill(null)
    const k = 2 / (9 + 1)
    let prev = null
    for (let i = 0; i < macd.length; i++) {
      const v = macd[i]
      if (!Number.isFinite(v)) continue
      if (prev === null) {
        let sum = 0
        let cnt = 0
        for (let j = Math.max(0, i - 20); j <= i; j++) {
          const mv = macd[j]
          if (Number.isFinite(mv)) { sum += mv; cnt++ }
        }
        if (!cnt) continue
        prev = sum / cnt
        out[i] = prev
        continue
      }
      prev = v * k + prev * (1 - k)
      out[i] = prev
    }
    return out
  })()
  const rsi14 = rsiSeries(closes, 14)
  const atr14 = atrSeries(bars, 14)
  const obv = obvSeries(bars)
  const kdj = kdjSeries(bars, 9)
  return { bars, closes, volumes, closeSum, volSum, macd, signal, rsi14, atr14, obv, kdj }
}

function backtestIndicator(series, indicator, horizons) {
  const startIdx = 60
  const dir = VERIFY_INDICATOR_DIR.get(indicator)
  const occ = []
  for (let i = startIdx; i < series.bars.length; i++) {
    const ok = evalIndicatorSignal(indicator, series, i)
    if (ok === true) occ.push(i)
  }
  const out = { indicator, direction: dir, occurrences: occ.length, horizons: [] }
  for (const h of horizons) {
    let hits = 0
    let sum = 0
    let sumAbs = 0
    let cnt = 0
    for (const i of occ) {
      const j = i + h
      if (j >= series.bars.length) continue
      const entry = series.bars[i].close
      const exit = series.bars[j].close
      if (!Number.isFinite(entry) || !Number.isFinite(exit) || entry === 0) continue
      const ret = ((exit - entry) / entry) * 100
      cnt++
      sum += ret
      sumAbs += Math.abs(ret)
      if (dir === 1 && ret > 0) hits++
      else if (dir === -1 && ret < 0) hits++
    }
    const avgReturn = cnt ? +(sum / cnt).toFixed(3) : null
    const avgAbsReturn = cnt ? +(sumAbs / cnt).toFixed(3) : null
    const winRate = (dir === 0 || cnt === 0) ? null : +((hits / cnt) * 100).toFixed(2)
    out.horizons.push({ bars: h, sample: cnt, winRate, avgReturn, avgAbsReturn })
  }
  if (out.occurrences >= 10) {
    const h0 = out.horizons[0]
    if (h0 && h0.sample >= 10 && (h0.winRate !== null || h0.avgAbsReturn !== null)) {
      out.analysis = `历史样本中该信号出现${out.occurrences}次，主要统计窗口(${h0.bars}日)样本${h0.sample}次，${h0.winRate !== null ? `方向胜率${h0.winRate}%` : `平均绝对波动${h0.avgAbsReturn}%`}。`
    }
  }
  return out
}

function backtestEvent(bars, ts, direction, horizons) {
  const idx = (() => {
    for (let i = 0; i < bars.length; i++) {
      if (Number.isFinite(bars[i].ts) && bars[i].ts >= ts) return i
    }
    return -1
  })()
  if (idx < 0 || idx >= bars.length) return null
  const entry = bars[idx].close
  if (!Number.isFinite(entry) || entry === 0) return null
  const out = { entryTime: bars[idx].time, entryPrice: entry, horizons: [] }
  for (const h of horizons) {
    const j = idx + h
    if (j >= bars.length) continue
    const exit = bars[j].close
    if (!Number.isFinite(exit)) continue
    const ret = ((exit - entry) / entry) * 100
    const hit = direction === 1 ? ret > 0 : ret < 0
    out.horizons.push({ bars: h, exitTime: bars[j].time, exitPrice: exit, returnPct: +ret.toFixed(3), hit })
  }
  const h0 = out.horizons[0]
  if (h0) out.analysis = `事件后${h0.bars}日收益${h0.returnPct}%${h0.hit ? "，与观点方向一致" : "，与观点方向不一致"}。`
  return out
}

app.post("/api/verify/run", async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : []
  const { accepted, rejected } = normalizeVerifyItems(items)
  const runId = `vr_${Date.now()}_${randomBytes(8).toString("hex")}`
  const createdAt = Date.now()
  db.prepare("INSERT OR REPLACE INTO verify_runs (id, items_json, accepted_json, rejected_json, report_json, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(runId, JSON.stringify(items.slice(0, 400)), JSON.stringify(accepted), JSON.stringify(rejected), null, createdAt)
  res.json({ runId, createdAt, acceptedCount: accepted.length, rejectedCount: rejected.length, accepted, rejected })
})

app.post("/api/verify/report", async (req, res) => {
  const runId = String(req.body?.runId || "").trim()
  const force = String(req.body?.force || "") === "1"
  if (!runId) {
    res.status(400).json({ error: "runId_required" })
    return
  }
  const row = db.prepare("SELECT id, accepted_json, report_json, created_at FROM verify_runs WHERE id = ?").get(runId)
  if (!row) {
    res.status(404).json({ error: "run_not_found" })
    return
  }
  if (!force && row.report_json) {
    try {
      res.json(JSON.parse(String(row.report_json)))
      return
    } catch {}
  }
  let accepted = []
  try {
    accepted = JSON.parse(String(row.accepted_json || "[]"))
  } catch {
    accepted = []
  }
  const horizons = Array.isArray(req.body?.horizons) ? req.body.horizons.map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0 && x < 120).slice(0, 6) : [5, 20]
  const bySymbol = new Map()
  for (const it of accepted) {
    if (!it || typeof it !== "object") continue
    const key = `${it.provider}:${it.symbol}`
    if (!bySymbol.has(key)) bySymbol.set(key, it)
  }
  const barsMap = new Map()
  const errors = []
  const skipped = []
  for (const it of bySymbol.values()) {
    try {
      await ensureKlines(it.symbol, it.provider, 900)
      const bars = readBars(it.symbol, 900)
      if (bars.length < 120) throw new Error("history_insufficient")
      barsMap.set(`${it.provider}:${it.symbol}`, bars)
    } catch (e) {
      const errorText = String(e && e.message ? e.message : "history_failed")
      errors.push({ provider: it.provider, symbol: it.symbol, error: errorText, explanation: verifyReasonMessage("history_unavailable", errorText) })
    }
  }
  const results = []
  for (const it of accepted) {
    const key = `${it.provider}:${it.symbol}`
    const bars = barsMap.get(key)
    if (!bars || bars.length < 120) {
      skipped.push({
        id: it.id,
        kind: it.kind,
        text: it.text,
        asset: it.asset,
        provider: it.provider,
        symbol: it.symbol,
        explanation: verifyReasonMessage("history_unavailable", "history_insufficient"),
      })
      continue
    }
    if (it.kind === "indicator") {
      const series = buildSeries(bars)
      const r = backtestIndicator(series, it.indicator, horizons)
      const resultItem = { id: it.id, kind: it.kind, text: it.text, asset: it.asset, provider: it.provider, symbol: it.symbol, timeframe: it.timeframe, indicator: it.indicator, ...r }
      results.push({ ...resultItem, explanation: buildVerifyResultExplanation(resultItem), intakeExplanation: Array.isArray(it.explanation) ? it.explanation : [] })
    } else if (it.kind === "event") {
      const ev = backtestEvent(bars, Number(it.ts), Number(it.direction), horizons)
      if (!ev) {
        skipped.push({
          id: it.id,
          kind: it.kind,
          text: it.text,
          asset: it.asset,
          provider: it.provider,
          symbol: it.symbol,
          explanation: "事件时间未能对齐到可用历史K线。",
        })
        continue
      }
      const resultItem = { id: it.id, kind: it.kind, text: it.text, asset: it.asset, provider: it.provider, symbol: it.symbol, timeframe: it.timeframe, stance: it.stance, direction: it.direction, ...ev }
      results.push({ ...resultItem, explanation: buildVerifyResultExplanation(resultItem), intakeExplanation: Array.isArray(it.explanation) ? it.explanation : [] })
    }
  }
  const report = {
    runId,
    createdAt: Number(row.created_at) || Date.now(),
    generatedAt: Date.now(),
    summary: {
      totalAccepted: accepted.length,
      backtested: results.length,
      skipped: skipped.length,
      horizons,
      sources: Array.from(new Set(results.map((x) => x.provider))),
      aggregates: summarizeVerifyResults(results, skipped, errors, horizons),
    },
    errors,
    skipped,
    items: results,
  }
  db.prepare("UPDATE verify_runs SET report_json = ? WHERE id = ?").run(JSON.stringify(report), runId)
  res.json(report)
})

async function fetchRedditSubreddit(subreddit, limit) {
  const u = new URL(`https://www.reddit.com/r/${encodeURIComponent(subreddit)}/new.json`)
  u.searchParams.set("limit", String(limit))
  const data = await fetchJsonWithTimeout(u.toString(), 9000, { accept: "application/json", "user-agent": "FinScopeBackend/0.1" })
  const children = Array.isArray(data?.data?.children) ? data.data.children : []
  const items = []
  for (const c of children.slice(0, limit)) {
    const p = c?.data
    if (!p) continue
    const title = String(p.title || "").trim()
    const selftext = String(p.selftext || "").trim()
    const content = (selftext ? `${title} — ${selftext}` : title).slice(0, 240)
    if (!content) continue
    const ts = Number(p.created_utc) ? Math.floor(Number(p.created_utc) * 1000) : Date.now()
    const ups = Number(p.ups)
    const numComments = Number(p.num_comments)
    const heatRaw = (Number.isFinite(ups) ? ups : 0) + (Number.isFinite(numComments) ? numComments * 3 : 0)
    const heat = Math.max(1, Math.min(100, Math.round(Math.log10(heatRaw + 10) * 35)))
    const url = String(p.permalink || "")
    const asset = inferAssetFromText(content)
    const stance = stanceFromText(content)
    const category = opinionCategoryFromAsset(asset) || opinionCategoryFromText(content)
    items.push({
      id: `rd_${subreddit}_${String(p.id || "")}_${ts}`.slice(0, 80),
      platform: "Reddit",
      asset: asset.slice(0, 40),
      content,
      stance,
      heat,
      timestamp: ts,
      category: category.slice(0, 12),
      ...(url ? { url: `https://www.reddit.com${url}`.slice(0, 240) } : {}),
    })
  }
  return items
}

let opinionRefreshState = { running: false, lastAt: 0, lastError: null }

async function refreshOpinionSources(opts) {
  if (opinionRefreshState.running) return { inserted: 0, error: "busy" }
  opinionRefreshState.running = true
  opinionRefreshState.lastError = null
  const subLimit = clampInt(opts?.subLimit, 1, 50, 20)
  try {
    const subs = [
      "CryptoCurrency",
      "Bitcoin",
      "ethereum",
      "wallstreetbets",
      "stocks",
      "investing",
      "forex",
      "options",
      "futuresTrading",
      "commodities",
      "etfs",
    ]
    const batches = await Promise.allSettled(subs.map((s) => fetchRedditSubreddit(s, subLimit)))
    const pulled = batches
      .filter((x) => x.status === "fulfilled")
      .flatMap((x) => x.value)

    await refreshRssNews()
    const rssItems = Array.isArray(rssCache?.items) ? rssCache.items : []
    const rssOpinion = rssItems.slice(0, 120).map((n) => {
      const title = String(n?.title || "").trim()
      if (!title) return null
      const ts = Number(n?.ts) ? Number(n.ts) : Date.now()
      const asset = inferAssetFromText(title)
      const stance = stanceFromText(title)
      const heat0 = Number(n?.weight)
      const heat = Number.isFinite(heat0) ? Math.max(1, Math.min(100, Math.round(heat0))) : 60
      const category = opinionCategoryFromAsset(asset) || opinionCategoryFromText(title)
      return {
        id: `rss_${String(n?.id || "") || `${ts}_${Math.random().toString(16).slice(2)}`}`.slice(0, 80),
        platform: String(n?.src || "RSS").slice(0, 20),
        asset: asset.slice(0, 40),
        content: title.slice(0, 240),
        stance,
        heat,
        timestamp: ts,
        category: category.slice(0, 12),
        ...(n?.link ? { url: String(n.link).slice(0, 240) } : {}),
      }
    }).filter(Boolean)

    const stored = await readOpinionStore()
    const prev = Array.isArray(stored?.items) ? stored.items : []
    const seen = new Set(prev.map((x) => String(x.id || "")))
    const fresh = []
    for (const it of [...pulled, ...rssOpinion]) {
      const id = String(it.id || "")
      if (!id || seen.has(id)) continue
      fresh.push(it)
      seen.add(id)
    }

    if (fresh.length) {
      const next = [...fresh, ...prev].slice(0, 3000)
      await writeOpinionStore(next)
      broadcastOpinionUpdate(fresh.slice(0, 200))
    }

    opinionRefreshState.lastAt = Date.now()
    return { inserted: fresh.length, error: null }
  } catch (e) {
    opinionRefreshState.lastError = "refresh_failed"
    return { inserted: 0, error: "refresh_failed" }
  } finally {
    opinionRefreshState.running = false
  }
}

app.get("/api/opinion/stream", async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 200, 60)
  const category = String(req.query.category || "").trim()
  const asset = String(req.query.asset || "").trim()
  const platform = String(req.query.platform || "").trim()

  let stored = await readOpinionStore()
  let items = Array.isArray(stored?.items) ? stored.items : []

  if (category && category !== "全部" && category !== "all") items = items.filter((i) => String(i.category || "") === category)
  if (asset) items = items.filter((i) => String(i.asset || "") === asset)
  if (platform && platform !== "全部" && platform !== "all") items = items.filter((i) => String(i.platform || "") === platform)

  items = items.slice().sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
  res.json({
    items: items.slice(0, limit),
    meta: {
      sourceType: "real_only",
      empty: items.length === 0,
    },
  })
})

app.post("/api/opinion/refresh", async (req, res) => {
  const subLimit = clampInt(req.body?.subLimit, 1, 50, 20)
  const r = await refreshOpinionSources({ subLimit })
  res.json({ ok: true, ...r, meta: { lastAt: opinionRefreshState.lastAt || null, lastError: opinionRefreshState.lastError } })
})

app.get("/api/opinion/topics", async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 50, 12)
  const category = String(req.query.category || "").trim()
  const asset = String(req.query.asset || "").trim()

  const stored = await readOpinionStore()
  let items = Array.isArray(stored?.items) ? stored.items : []
  if (category && category !== "全部" && category !== "all") items = items.filter((i) => String(i.category || "") === category)
  if (asset) items = items.filter((i) => String(i.asset || "") === asset)
  const topics = buildOpinionTopics(items, limit)
  res.json({ items: topics })
})

app.post("/api/opinion/ingest", async (req, res) => {
  const items = normalizeOpinionItems(req.body?.items)
  if (items.length === 0) {
    res.status(400).json({ error: "items_required" })
    return
  }
  const stored = await readOpinionStore()
  const prev = Array.isArray(stored?.items) ? stored.items : []
  const next = [...items, ...prev].slice(0, 3000)
  await writeOpinionStore(next)
  broadcastOpinionUpdate(items)
  res.json({ ok: true, inserted: items.length })
})

setInterval(() => {
  refreshOpinionSources({ subLimit: 20 })
}, 60_000)

function classifyElementType(s) {
  const v = String(s || "")
  if (v.startsWith("新闻：")) return "news"
  if (v.startsWith("快讯：")) return "flash"
  if (v.startsWith("指标：")) return "indicator"
  if (v.startsWith("舆论：")) return "opinion"
  if (v.startsWith("话题：")) return "topic"
  if (v.startsWith("事件：")) return "event"
  if (v.startsWith("异动：")) return "alert"
  if (v.startsWith("研报：")) return "report"
  return "generic"
}

function confidenceToVerdict(score) {
  if (score >= 85) return "高置信"
  if (score >= 72) return "中高置信"
  if (score >= 60) return "中性观察"
  return "弱关联"
}

function deterministicCauseScore({ cause = "", logic = "", asset = "", personaView = "default", source = "", sourceCount = 1, evidenceMatches = 0 }) {
  const joined = `${cause} ${logic} ${asset} ${source}`
  let score = 48
  if (/(CPI|GDP|利率|非农|通胀|央行|关税|战争|美元|原油|黄金)/i.test(joined)) score += 14
  if (/(RSI|MACD|均线|布林带|支撑|阻力|突破|背离|成交量|量能)/i.test(joined)) score += 12
  if (/(情绪|舆论|叙事|热点|题材|游资|北向资金|ETF)/i.test(joined)) score += 8
  if (personaView === "macro" && /(CPI|GDP|利率|非农|通胀|央行|关税|战争)/i.test(joined)) score += 8
  if (personaView === "technical" && /(RSI|MACD|均线|布林带|支撑|阻力|突破|背离|成交量|量能)/i.test(joined)) score += 8
  if (personaView === "conservative" && /(官方|央行|财报|公告|研报|Reuters|Bloomberg|FRED)/i.test(joined)) score += 6
  if (personaView === "aggressive" && /(热点|游资|题材|突破|爆仓|反弹)/i.test(joined)) score += 6
  score += Math.min(12, Math.max(0, sourceCount - 1) * 3)
  score += Math.min(10, evidenceMatches * 4)
  return Math.max(35, Math.min(96, Math.round(score)))
}

function mergeDiscoveryItem(bucket, item) {
  const key = `${item.cause}__${item.logic}__${item.effect}`
  const existing = bucket.get(key)
  if (!existing) {
    bucket.set(key, {
      cause: item.cause,
      logic: item.logic,
      effect: item.effect,
      confidence: item.confidence,
      source: item.source,
      sourceCount: item.sourceCount || 1,
      verdict: confidenceToVerdict(item.confidence),
    })
    return
  }
  const mergedSources = Array.from(new Set(
    String(existing.source || "")
      .split(" | ")
      .concat(String(item.source || "").split(" | "))
      .map((x) => x.trim())
      .filter(Boolean),
  ))
  existing.source = mergedSources.slice(0, 3).join(" | ")
  existing.sourceCount = Math.max(Number(existing.sourceCount || 1), Number(item.sourceCount || 1))
  existing.confidence = Math.max(Number(existing.confidence || 0), Number(item.confidence || 0))
  existing.verdict = confidenceToVerdict(existing.confidence)
}

function extractDiscoveryFromNews(assetNews, asset, personaView) {
  const bucket = new Map()
  const macroFactors = [
    { token: "CPI", logic: "通胀预期/货币政策传导" },
    { token: "GDP", logic: "增长预期/盈利预期传导" },
    { token: "利率", logic: "贴现率变化/资金成本传导" },
    { token: "非农", logic: "就业数据/风险偏好传导" },
    { token: "通胀", logic: "实际利率/风险资产估值传导" },
    { token: "央行", logic: "政策预期/流动性传导" },
    { token: "战争", logic: "避险需求/供应冲击传导" },
    { token: "关税", logic: "成本冲击/贸易预期传导" },
  ]

  for (const news of assetNews) {
    const title = String(news?.title || "").trim()
    if (!title) continue
    for (const factor of macroFactors) {
      if (!title.includes(factor.token)) continue
      mergeDiscoveryItem(bucket, {
        cause: factor.token,
        logic: factor.logic,
        effect: asset,
        confidence: deterministicCauseScore({
          cause: factor.token,
          logic: factor.logic,
          asset,
          personaView,
          source: title,
          sourceCount: 1,
          evidenceMatches: 1,
        }),
        source: title,
        sourceCount: 1,
      })
    }
  }

  return bucket
}

const BUILTIN_LITE_FACTOR_RULES = [
  { token: /(CPI|PPI|通胀)/i, cause: "通胀冲击", logic: "通胀预期影响利率与估值", factorType: "macro" },
  { token: /(GDP|PMI|经济增长|衰退)/i, cause: "增长预期变化", logic: "增长变化传导至盈利预期", factorType: "macro" },
  { token: /(利率|降息|加息|FOMC|央行)/i, cause: "货币政策变化", logic: "贴现率与流动性影响风险资产", factorType: "policy" },
  { token: /(财报|业绩|盈利|指引|回购|分红)/i, cause: "公司基本面更新", logic: "业绩预期变化影响定价", factorType: "fundamental" },
  { token: /(ETF|北向资金|融资融券|回购|减持|增持)/i, cause: "资金流向变化", logic: "边际资金推动价格偏离与回归", factorType: "flow" },
  { token: /(战争|关税|制裁|地缘|冲突)/i, cause: "地缘风险扰动", logic: "风险偏好与供需预期受冲击", factorType: "geopolitics" },
  { token: /(突破|跌破|放量|缩量|RSI|MACD|均线|背离)/i, cause: "技术结构变化", logic: "动量与结构触发交易信号", factorType: "technical" },
  { token: /(情绪|恐慌|贪婪|舆论|热点|题材)/i, cause: "情绪波动", logic: "情绪扩散影响短期定价", factorType: "sentiment" },
]

function normalizeFactorType(value, fallback = "other") {
  const v = String(value || "").trim().toLowerCase()
  if (!v) return fallback
  return v.slice(0, 24)
}

function sanitizeFactorRuleInput(raw) {
  const cause = String(raw?.cause || "").trim().slice(0, 120)
  const logic = String(raw?.logic || "").trim().slice(0, 180)
  const tokenPattern = String(raw?.tokenPattern || raw?.token || "").trim().slice(0, 200)
  const flagsRaw = String(raw?.flags || "i").trim().toLowerCase()
  const flags = (flagsRaw.match(/[imsuy]/g) || []).join("") || "i"
  const enabled = parseOptionalBool(raw?.enabled)
  const factorType = normalizeFactorType(raw?.factorType, "other")
  const id = String(raw?.id || "").trim().slice(0, 64)
  if (!cause || !logic || !tokenPattern) return null
  try {
    // Validate regex before persistence.
    new RegExp(tokenPattern, flags)
  } catch {
    return null
  }
  return {
    id,
    factorType,
    cause,
    logic,
    tokenPattern,
    flags,
    enabled: enabled === null ? true : enabled,
    notes: String(raw?.notes || "").trim().slice(0, 200) || null,
    updatedAt: Number(raw?.updatedAt) || Date.now(),
  }
}

function invalidateFactorRuleCache() {
  factorRuleCache.value = null
  factorRuleCache.expiresAt = 0
}

async function readCustomFactorRules() {
  if (factorRuleCache.value && Date.now() < factorRuleCache.expiresAt) {
    return factorRuleCache.value
  }
  const payload = await readJson(FACTOR_INPUT_RULE_STORE_URL, { items: [], updatedAt: 0 }).catch(() => ({ items: [], updatedAt: 0 }))
  const rawItems = Array.isArray(payload?.items) ? payload.items : []
  const cleaned = []
  const seen = new Set()
  for (let i = 0; i < rawItems.length; i++) {
    const item = sanitizeFactorRuleInput(rawItems[i])
    if (!item) continue
    const id = item.id || `fr_${randomBytes(5).toString("hex")}`
    if (seen.has(id)) continue
    seen.add(id)
    cleaned.push({
      ...item,
      id,
      source: "custom",
    })
  }
  const result = {
    updatedAt: Number(payload?.updatedAt) || 0,
    items: cleaned,
  }
  factorRuleCache.value = result
  factorRuleCache.expiresAt = Date.now() + 20_000
  return result
}

async function writeCustomFactorRules(items) {
  const cleaned = []
  const seen = new Set()
  const rows = Array.isArray(items) ? items : []
  for (let i = 0; i < rows.length; i++) {
    const item = sanitizeFactorRuleInput(rows[i])
    if (!item) continue
    const id = item.id || `fr_${randomBytes(5).toString("hex")}`
    if (seen.has(id)) continue
    seen.add(id)
    cleaned.push({
      ...item,
      id,
      source: "custom",
      updatedAt: Date.now(),
    })
  }
  await writeJson(FACTOR_INPUT_RULE_STORE_URL, { updatedAt: Date.now(), items: cleaned })
  invalidateFactorRuleCache()
  return cleaned
}

function buildActiveLiteFactorRules(customItems) {
  const builtin = BUILTIN_LITE_FACTOR_RULES.map((rule, idx) => ({
    id: `builtin_${idx + 1}`,
    factorType: normalizeFactorType(rule.factorType, "other"),
    cause: rule.cause,
    logic: rule.logic,
    token: rule.token,
    source: "builtin",
    enabled: true,
  }))
  const custom = []
  const rows = Array.isArray(customItems) ? customItems : []
  for (let i = 0; i < rows.length; i++) {
    const rule = rows[i]
    if (!rule?.enabled) continue
    try {
      custom.push({
        id: String(rule.id || `fr_${i}`),
        factorType: normalizeFactorType(rule.factorType, "other"),
        cause: String(rule.cause || "").trim(),
        logic: String(rule.logic || "").trim(),
        token: new RegExp(String(rule.tokenPattern || ""), String(rule.flags || "i")),
        source: "custom",
        enabled: true,
      })
    } catch {}
  }
  return [...builtin, ...custom]
}

async function getActiveLiteFactorRules() {
  const custom = await readCustomFactorRules()
  const rules = buildActiveLiteFactorRules(custom.items)
  return {
    rules,
    meta: {
      builtin: BUILTIN_LITE_FACTOR_RULES.length,
      custom: Array.isArray(custom.items) ? custom.items.length : 0,
      customEnabled: Array.isArray(custom.items) ? custom.items.filter((x) => x.enabled).length : 0,
      updatedAt: custom.updatedAt || null,
    },
  }
}

function extractLiteFactorsFromText({ text, sourceName, sourceTs, asset, personaView, trustTier, sourceKind, rules = BUILTIN_LITE_FACTOR_RULES }) {
  const out = []
  const title = String(text || "").trim()
  if (!title) return out
  const effect = asset || "全市场"
  const activeRules = Array.isArray(rules) && rules.length ? rules : BUILTIN_LITE_FACTOR_RULES
  for (const rule of activeRules) {
    if (!rule?.token || !(rule.token instanceof RegExp)) continue
    if (!rule.token.test(title)) continue
    const base = deterministicCauseScore({
      cause: rule.cause,
      logic: rule.logic,
      asset: effect,
      personaView,
      source: `${sourceName} ${title}`,
      sourceCount: 1,
      evidenceMatches: 1,
    })
    const trustBoost = trustTier === "T1" ? 6 : trustTier === "T2" ? 2 : -6
    const finalScore = Math.max(35, Math.min(98, base + trustBoost))
    out.push({
      id: `lf_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`,
      factorType: rule.factorType,
      cause: rule.cause,
      logic: rule.logic,
      effect,
      confidence: finalScore,
      verdict: confidenceToVerdict(finalScore),
      source: {
        name: sourceName,
        kind: sourceKind,
        trustTier,
        ts: sourceTs || Date.now(),
      },
      ruleId: String(rule.id || ""),
      ruleSource: String(rule.source || "builtin"),
      evidence: title.slice(0, 220),
    })
  }
  return out
}

function clampNumber(v, min, max, fallback) {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function eventTrustBoost(tier) {
  const t = String(tier || "").toUpperCase()
  if (t === "T1") return 12
  if (t === "T2") return 5
  if (t === "T3") return -6
  return -10
}

function eventRecencyScore(ts) {
  const t = Number(ts || 0)
  if (!Number.isFinite(t) || t <= 0) return 0
  const ageHours = Math.max(0, (Date.now() - t) / 3600000)
  if (ageHours <= 1) return 20
  if (ageHours <= 6) return 16
  if (ageHours <= 24) return 12
  if (ageHours <= 72) return 8
  if (ageHours <= 168) return 4
  return 0
}

function scoreEventLite(item, qTokens) {
  const title = String(item?.title || "").toLowerCase()
  const text = String(item?.text || "").toLowerCase()
  const asset = String(item?.asset || "").toLowerCase()
  const hay = `${title} ${text} ${asset}`
  let score = 30
  const tokens = Array.isArray(qTokens) ? qTokens : []
  for (const tk of tokens) {
    if (!tk) continue
    if (hay.includes(tk)) score += 8
  }
  score += eventTrustBoost(item?.trustTier)
  score += eventRecencyScore(item?.ts)
  const impact = String(item?.impact || "")
  if (impact === "极高") score += 10
  else if (impact === "高") score += 6
  else if (impact === "中") score += 2
  return Math.max(0, Math.min(100, Math.round(score)))
}

function splitQueryTokens(q) {
  const s = String(q || "").toLowerCase().trim()
  if (!s) return []
  return (s.match(/[a-z0-9_]{2,}|[\u4e00-\u9fa5]{1,}/g) || []).slice(0, 16)
}

async function buildUnifiedEventCandidates({ checklistRows, includeT3 = false, minTrustTier = "T2", asset = "", q = "", fromTs = 0, toTs = Number.MAX_SAFE_INTEGER, maxNews = 1200, maxReports = 300, maxCalendar = 300 }) {
  const minTierRank = trustTierRank(minTrustTier)
  const qTokens = splitQueryTokens(q)
  const hasAsset = Boolean(String(asset || "").trim())
  const assetLower = String(asset || "").trim().toLowerCase()
  const candidates = []

  const rssBase = Array.isArray(rssCache.items) ? rssCache.items : []
  const rssIngest = Array.isArray(rssCache.ingested) ? rssCache.ingested : []
  const newsItems = [...rssIngest, ...rssBase].slice(0, maxNews)
  for (const n of newsItems) {
    const sourceName = String(n?.src || n?.source || "未知来源").trim()
    const trust = findSourceTrustByName(sourceName, checklistRows)
    if (!includeT3 && trust.trustTier === "T3") continue
    if (trustTierRank(trust.trustTier) > minTierRank) continue
    const title = String(n?.title || "").trim()
    if (!title) continue
    const text = String(n?.desc || "").trim()
    const ts = Number(n?.ts || Date.now())
    if (ts < fromTs || ts > toTs) continue
    if (hasAsset) {
      const byTitle = title.toLowerCase().includes(assetLower)
      const byAssetList = Array.isArray(n?.affectedAssets) && n.affectedAssets.some((x) => String(x || "").toLowerCase().includes(assetLower))
      if (!byTitle && !byAssetList) continue
    }
    if (qTokens.length) {
      const hay = `${title} ${text} ${String(n?.tag || "")} ${String(n?.factorType || "")}`.toLowerCase()
      if (!qTokens.some((tk) => hay.includes(tk))) continue
    }
    candidates.push({
      id: String(n?.id || `evt_news_${ts}_${Math.random().toString(16).slice(2)}`).slice(0, 120),
      type: "news",
      title: title.slice(0, 240),
      text: text.slice(0, 400),
      sourceName,
      sourceId: trust.sourceId,
      sourceVerified: trust.verified,
      trustTier: trust.trustTier,
      sourceKind: "news",
      ts,
      time: new Date(ts).toISOString(),
      asset: Array.isArray(n?.affectedAssets) ? String(n.affectedAssets[0] || "").slice(0, 32) : "",
      categories: Array.isArray(n?.categories) ? n.categories.slice(0, 8) : [],
      factorType: String(n?.factorType || "news").slice(0, 24),
      impact: String(n?.impact || "中"),
      link: String(n?.link || "").trim() || null,
    })
  }

  const reportsStore = await readJson(new URL("./.finscope_data/reports.json", import.meta.url), { items: [] }).catch(() => ({ items: [] }))
  const reportItems = Array.isArray(reportsStore?.items) ? reportsStore.items.slice(0, maxReports) : []
  for (const r of reportItems) {
    const sourceName = String(r?.source || r?.org || "研报来源").trim()
    const trust = findSourceTrustByName(sourceName, checklistRows)
    if (!includeT3 && trust.trustTier === "T3") continue
    if (trustTierRank(trust.trustTier) > minTierRank) continue
    const title = String(r?.title || "").trim()
    const text = Array.isArray(r?.highlights) ? r.highlights.join(" ") : String(r?.summary || "").trim()
    if (!title && !text) continue
    const ts = parseTimeMs(r?.ts || r?.timestamp || r?.time) || Date.now()
    if (ts < fromTs || ts > toTs) continue
    if (hasAsset) {
      const hay = `${title} ${text}`.toLowerCase()
      if (!hay.includes(assetLower)) continue
    }
    if (qTokens.length) {
      const hay = `${title} ${text}`.toLowerCase()
      if (!qTokens.some((tk) => hay.includes(tk))) continue
    }
    candidates.push({
      id: String(r?.id || `evt_report_${ts}_${Math.random().toString(16).slice(2)}`).slice(0, 120),
      type: "report",
      title: title.slice(0, 240),
      text: text.slice(0, 500),
      sourceName,
      sourceId: trust.sourceId,
      sourceVerified: trust.verified,
      trustTier: trust.trustTier,
      sourceKind: "report",
      ts,
      time: new Date(ts).toISOString(),
      asset: hasAsset ? asset : "",
      categories: ["研报"],
      factorType: "fundamental",
      impact: "中",
      link: String(r?.url || "").trim() || null,
    })
  }

  const calendarItems = Array.isArray(calendarCache?.items) ? calendarCache.items.slice(0, maxCalendar) : []
  for (const c of calendarItems) {
    const sourceName = String(c?.source || "Global Calendar").trim()
    const trust = findSourceTrustByName(sourceName, checklistRows)
    if (!includeT3 && trust.trustTier === "T3") continue
    if (trustTierRank(trust.trustTier) > minTierRank) continue
    const title = String(c?.name || "").trim()
    if (!title) continue
    const text = `${String(c?.region || "").trim()} ${String(c?.importance || "").trim()} ${String(c?.type || "").trim()}`.trim()
    const ts = Number(c?.ts || Date.now())
    if (ts < fromTs || ts > toTs) continue
    if (qTokens.length) {
      const hay = `${title} ${text}`.toLowerCase()
      if (!qTokens.some((tk) => hay.includes(tk))) continue
    }
    candidates.push({
      id: String(c?.id || `evt_cal_${ts}_${Math.random().toString(16).slice(2)}`).slice(0, 120),
      type: "calendar",
      title: title.slice(0, 240),
      text: text.slice(0, 300),
      sourceName,
      sourceId: trust.sourceId,
      sourceVerified: trust.verified,
      trustTier: trust.trustTier,
      sourceKind: "calendar",
      ts,
      time: new Date(ts).toISOString(),
      asset: hasAsset ? asset : "",
      categories: ["日历"],
      factorType: "macro",
      impact: String(c?.importance || "中"),
      link: String(c?.url || "").trim() || null,
    })
  }

  for (const it of candidates) {
    it.relevance = scoreEventLite(it, qTokens)
  }
  candidates.sort((a, b) => Number(b.relevance || 0) - Number(a.relevance || 0))
  return candidates
}

function buildTechnicalDiscoveries(asset, personaView) {
  const templates = [
    { cause: "RSI超买", logic: "动量过热/短期回撤压力" },
    { cause: "MACD金叉", logic: "趋势反转/动能增强" },
    { cause: "均线支撑", logic: "成本区承接/趋势延续" },
    { cause: "布林带突破", logic: "波动扩张/趋势确认" },
  ]
  return templates.map((item) => ({
    ...item,
    effect: asset,
    confidence: deterministicCauseScore({
      cause: item.cause,
      logic: item.logic,
      asset,
      personaView,
      source: "技术指标实时监测",
      sourceCount: 1,
    }),
    source: "技术指标实时监测",
    sourceCount: 1,
  }))
}

function elementMentionsAsset(text, asset) {
  const t = String(text || "")
  const a = String(asset || "")
  if (!t || !a) return false
  return t.toLowerCase().includes(a.toLowerCase())
}

const INDICATOR_ELEMENTS = [
  "指标组合：MACD金叉 + RSI超卖回升",
  "指标组合：均线多头排列 + 布林带开口",
  "指标组合：价格创新高但RSI走低（顶背离）",
  "指标组合：放量突破关键阻力 + 回踩不破",
  "术语：背离（顶背离/底背离）",
  "术语：金叉/死叉",
  "术语：超买/超卖",
  "术语：多头排列/空头排列",
  "术语：放量突破/缩量回调",
]

const DOMAIN_ELEMENTS = [
  "指标：量能",
  "指标：三市成交额",
  "指标：全A成交额",
  "指标：全球指数",
  "指标：VIX指数",
  "指标：沪深300波动率",
  "指标：融资融券余额",
  "指标：ETF资金流",
  "指标：北向资金持股明细",
  "指标：SHIBOR",
  "指标：CPI",
  "指标：PPI",
  "指标：PMI",
  "指标：GDP",
  "角色：游资",
  "概念：黄金坑",
  "术语：大面",
  "术语：中面",
  "术语：小面",
  "龙虎榜",
  "题材热度",
]

async function getCausalElementPool(limit) {
  const items = []
  MARKET_CATALOG.slice(0, 200).forEach((a) => items.push(a.name))

  const list = rssCache.items && rssCache.items.length ? rssCache.items : newsPool
  list.slice(0, 40).forEach((n) => { if (n && n.title) items.push(`新闻：${n.title}`) })
  const latest = list.slice(0, 20).map((n) => n && n.title ? `快讯：${n.title}` : null).filter(Boolean)
  latest.forEach((x) => items.push(x))

  OKX_FUTURE_EVENTS.slice(0, 30).forEach((e) => items.push(`事件：${e.name}`))
  DOMAIN_ELEMENTS.forEach((x) => items.push(x))
  INDICATOR_ELEMENTS.forEach((x) => items.push(x))

  const opinion = await readOpinionStore().catch(() => ({ items: [] }))
  const opItems = Array.isArray(opinion?.items) ? opinion.items : []
  opItems.slice(0, 40).forEach((o) => { if (o && o.content) items.push(`舆论：${o.platform} · ${o.asset} · ${o.content}`) })
  buildOpinionTopics(opItems, 12).forEach((t) => items.push(`话题：${t.topic} · 热度${t.heat}`))

  const reports = await readJson(new URL("./.finscope_data/reports.json", import.meta.url), { items: [] }).catch(() => ({ items: [] }))
  const repItems = Array.isArray(reports?.items) ? reports.items : []
  repItems.slice(0, 20).forEach((r) => {
    const title = String(r?.title || r?.name || "").trim()
    if (title) items.push(`研报：${title}`)
  })

  const uniq = Array.from(new Set(items.filter(Boolean).map((x) => String(x).trim()).filter(Boolean)))
  return uniq.slice(0, limit)
}

app.get("/api/causal/elements", async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 1000, 400)
  const items = await getCausalElementPool(limit)
  res.json({ items })
})

app.post("/api/causal/verify", async (req, res) => {
  const cause = String(req.body?.cause || "").trim()
  const logic = String(req.body?.logic || "").trim()
  const effect = String(req.body?.effect || "").trim()
  const personaProfile = req.body?.personaProfile && typeof req.body.personaProfile === "object" ? req.body.personaProfile : null
  const personaView = String(personaProfile?.view || req.body?.persona || "default").trim()
  const personaPersonality = String(personaProfile?.personality || "").trim()
  const personaOccupation = String(personaProfile?.occupation || "").trim()
  const personaSocialRole = String(personaProfile?.socialRole || "").trim()
  const evidenceIds = Array.isArray(req.body?.evidenceIds)
    ? req.body.evidenceIds.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 50)
    : []
  if (!cause || !logic || !effect) {
    res.status(400).json({ error: "fields_required" })
    return
  }
  const causeT = classifyElementType(cause)
  const effectT = classifyElementType(effect)
  const logicLen = Math.min(40, logic.length)
  
  // Base scores
  let base = 58 + Math.min(16, Math.floor((cause.length + effect.length) / 12)) + Math.min(12, Math.floor(logicLen / 5))
  let domainBoost = /(降息|加息|CPI|非农|爆仓|资金费率|多空比|原油|黄金|美元|关税|制裁|战争|地缘)/.test(`${cause} ${effect} ${logic}`) ? 6 : 0

  // Persona-based adjustments
  let personaBoost = 0
  if (personaView === "conservative") {
    // Conservative: values reliable domains more
    domainBoost += 2
  } else if (personaView === "aggressive") {
    // Aggressive: values social media and recent trends more
    base += 4
  } else if (personaView === "macro") {
    // Macro: values economic keywords more
    if (/(CPI|GDP|利率|非农|央行|宏观)/i.test(`${cause} ${effect}`)) personaBoost += 8
  } else if (personaView === "technical") {
    // Technical: values technical indicator keywords more
    if (/(指标|均线|RSI|MACD|K线|突破|支撑|阻力)/i.test(`${cause} ${effect}`)) personaBoost += 8
  }
  if (personaPersonality === "谨慎" || personaPersonality === "理性") domainBoost += 1
  if (personaPersonality === "冲动") base += 2
  if (personaOccupation === "监管者" || personaOccupation === "记者") domainBoost += 2
  if (personaOccupation === "量化研究员") personaBoost += 2
  if (personaSocialRole === "机构" || personaSocialRole === "做市商") base += 1

  const evidenceRows = (() => {
    if (evidenceIds.length === 0) return []
    const placeholders = evidenceIds.map(() => "?").join(",")
    try {
      return db.prepare(`
        SELECT id, type, title, url, text, mime
        FROM evidence_items
        WHERE id IN (${placeholders})
      `).all(...evidenceIds)
    } catch {
      return []
    }
  })()

  const combined = evidenceRows
    .map((e) => `${String(e.title || "")}\n${String(e.url || "")}\n${String(e.text || "")}`.trim())
    .filter(Boolean)
    .join("\n\n")

  const hasCause = combined && combined.toLowerCase().includes(cause.toLowerCase())
  const hasEffect = combined && combined.toLowerCase().includes(effect.toLowerCase())
  const hasLogicCue = combined && /(因为|由于|导致|从而|引发|影响|因此|so that|because|due to)/i.test(combined)

  let evidenceBoost = Math.min(20, evidenceRows.length * 4) + (hasCause ? 6 : 0) + (hasEffect ? 6 : 0) + (hasLogicCue ? 3 : 0)

  const reliableDomains = new Set([
    "reuters.com", "bloomberg.com", "ft.com", "wsj.com", "economist.com",
    "cnbc.com", "bbc.co.uk", "coindesk.com", "cointelegraph.com",
    "jin10.com", "wallstreetcn.com", "investing.com", "imf.org", "worldbank.org",
  ])

  const domainScore = evidenceRows.reduce((s, e) => {
    const u = String(e.url || "").trim()
    if (!u) return s
    try {
      const host = new URL(u).hostname.replace(/^www\./, "").toLowerCase()
      let score = 2
      if (reliableDomains.has(host)) score = 3
      else if (host.includes("twitter.com") || host.includes("x.com") || host.includes("reddit.com")) {
        score = personaView === "aggressive" ? 2.5 : 1
      }
      return s + score
    } catch {
      return s
    }
  }, 0)

  const conf = Math.max(40, Math.min(98, base + domainBoost + evidenceBoost + personaBoost + Math.min(12, domainScore)))
  const logicScore = Math.max(50, Math.min(99, 66 + Math.min(22, Math.floor(logicLen / 2)) + (hasLogicCue ? 6 : 0) + (hasCause && hasEffect ? 6 : 0) + (personaView === "technical" ? 4 : 0)))
  const historyWin = Math.max(45, Math.min(95, 62 + (causeT !== "generic" ? 6 : 0) + (effectT !== "generic" ? 6 : 0) + Math.min(10, evidenceRows.length * 2) + (personaView === "macro" ? 3 : 0)))
  const verdict = conf >= 82 ? "成立" : conf >= 70 ? "偏成立" : conf >= 55 ? "需观察" : "不成立"
  const explanation = [
    causeT !== "generic" ? `原因类型识别为${causeT}` : null,
    effectT !== "generic" ? `结果类型识别为${effectT}` : null,
    hasCause ? "证据中直接提及原因" : null,
    hasEffect ? "证据中直接提及结果" : null,
    hasLogicCue ? "证据中出现因果连接词" : null,
    evidenceRows.length ? `共使用${evidenceRows.length}条证据` : "当前未关联证据",
  ].filter(Boolean)

  res.json({
    conf,
    logicScore,
    historyWin,
    verdict,
    explanation,
    persona: personaView,
    personaProfile: { view: personaView, personality: personaPersonality, occupation: personaOccupation, socialRole: personaSocialRole },
    evidenceUsed: evidenceRows.map((x) => x.id),
  })
})

app.post("/api/causal/discover", async (req, res) => {
  const asset = String(req.body?.asset || "").trim()
  const personaProfile = req.body?.personaProfile && typeof req.body.personaProfile === "object" ? req.body.personaProfile : null
  const personaView = String(personaProfile?.view || req.body?.persona || "default").trim()
  const personaPersonality = String(personaProfile?.personality || "").trim()
  const personaOccupation = String(personaProfile?.occupation || "").trim()
  const personaSocialRole = String(personaProfile?.socialRole || "").trim()
  if (!asset) {
    res.status(400).json({ error: "asset_required" })
    return
  }

  const newsStore = await readNewsIngestStore()
  const news = Array.isArray(newsStore?.items) ? newsStore.items : []
  const assetNews = news.filter((n) =>
    String(n?.title || "").includes(asset) ||
    (Array.isArray(n?.affectedAssets) && n.affectedAssets.includes(asset))
  ).slice(0, 20)

  const bucket = extractDiscoveryFromNews(assetNews, asset, personaView)
  for (const item of buildTechnicalDiscoveries(asset, personaView)) {
    mergeDiscoveryItem(bucket, item)
  }
  if (personaPersonality === "逆向") {
    mergeDiscoveryItem(bucket, {
      cause: "极端情绪",
      logic: "反身性/逆向交易",
      effect: asset,
      confidence: deterministicCauseScore({
        cause: "极端情绪",
        logic: "反身性/逆向交易",
        asset,
        personaView,
        source: "画像：逆向性格",
        sourceCount: 1,
      }),
      source: "画像：逆向性格",
      sourceCount: 1,
    })
  }
  if (personaOccupation === "记者" || personaSocialRole === "媒体") {
    mergeDiscoveryItem(bucket, {
      cause: "舆论发酵",
      logic: "叙事扩散/信息传播",
      effect: asset,
      confidence: deterministicCauseScore({
        cause: "舆论发酵",
        logic: "叙事扩散/信息传播",
        asset,
        personaView,
        source: "画像：媒体传播",
        sourceCount: 1,
      }),
      source: "画像：媒体传播",
      sourceCount: 1,
    })
  }

  const sorted = Array.from(bucket.values())
    .sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))
    .slice(0, 8)

  res.json({
    asset,
    persona: personaView,
    personaProfile: { view: personaView, personality: personaPersonality, occupation: personaOccupation, socialRole: personaSocialRole },
    discovery: sorted,
    meta: {
      deterministic: true,
      newsMatched: assetNews.length,
    },
  })
})

app.get("/api/v1/factors/lite", async (req, res) => {
  const asset = String(req.query.asset || "").trim()
  const limit = clampInt(req.query.limit, 1, 300, 80)
  const minConfidence = clampInt(req.query.min_confidence, 35, 98, 68)
  const personaView = String(req.query.persona || "default").trim()
  const includeT3 = String(req.query.include_t3 || "") === "1"
  const minTrustTier = String(req.query.min_trust_tier || "T2").trim().toUpperCase()
  const minTierRank = trustTierRank(minTrustTier)

  const checklist = await readSourceChecklist()

  const rssBase = Array.isArray(rssCache.items) ? rssCache.items : []
  const rssIngest = Array.isArray(rssCache.ingested) ? rssCache.ingested : []
  const newsItems = [...rssIngest, ...rssBase].slice(0, 1200)

  const reportsStore = await readJson(new URL("./.finscope_data/reports.json", import.meta.url), { items: [] }).catch(() => ({ items: [] }))
  const reportItems = Array.isArray(reportsStore?.items) ? reportsStore.items.slice(0, 300) : []
  const calendarItems = Array.isArray(calendarCache?.items) ? calendarCache.items.slice(0, 300) : []

  const factors = []
  for (const n of newsItems) {
    const sourceName = String(n?.src || n?.source || "未知来源").trim()
    const trust = findSourceTrustByName(sourceName, checklist.rows)
    const tierRank = trustTierRank(trust.trustTier)
    if (!includeT3 && trust.trustTier === "T3") continue
    if (tierRank > minTierRank) continue
    const title = String(n?.title || "").trim()
    if (!title) continue
    if (asset && !title.toLowerCase().includes(asset.toLowerCase()) && !(Array.isArray(n?.affectedAssets) && n.affectedAssets.includes(asset))) continue
    factors.push(...extractLiteFactorsFromText({
      text: title,
      sourceName,
      sourceTs: Number(n?.ts || Date.now()),
      asset,
      personaView,
      trustTier: trust.trustTier,
      sourceKind: "news",
    }))
  }

  for (const r of reportItems) {
    const sourceName = String(r?.source || r?.org || "研报来源").trim()
    const trust = findSourceTrustByName(sourceName, checklist.rows)
    const tierRank = trustTierRank(trust.trustTier)
    if (!includeT3 && trust.trustTier === "T3") continue
    if (tierRank > minTierRank) continue
    const text = `${String(r?.title || "").trim()} ${Array.isArray(r?.highlights) ? r.highlights.join(" ") : ""}`.trim()
    if (!text) continue
    if (asset && !text.toLowerCase().includes(asset.toLowerCase())) continue
    factors.push(...extractLiteFactorsFromText({
      text,
      sourceName,
      sourceTs: Date.now(),
      asset,
      personaView,
      trustTier: trust.trustTier,
      sourceKind: "report",
    }))
  }

  for (const c of calendarItems) {
    const sourceName = String(c?.source || "Global Calendar").trim()
    const trust = findSourceTrustByName(sourceName, checklist.rows)
    const tierRank = trustTierRank(trust.trustTier)
    if (!includeT3 && trust.trustTier === "T3") continue
    if (tierRank > minTierRank) continue
    const text = `${String(c?.name || "").trim()} ${String(c?.region || "").trim()}`.trim()
    if (!text) continue
    factors.push(...extractLiteFactorsFromText({
      text,
      sourceName,
      sourceTs: Number(c?.ts || Date.now()),
      asset,
      personaView,
      trustTier: trust.trustTier,
      sourceKind: "calendar",
    }))
  }

  const dedup = new Map()
  for (const f of factors) {
    if (!f || typeof f !== "object") continue
    const key = `${f.factorType}__${f.cause}__${f.logic}__${f.effect}`
    const old = dedup.get(key)
    if (!old || Number(f.confidence || 0) > Number(old.confidence || 0)) dedup.set(key, f)
  }

  const items = Array.from(dedup.values())
    .filter((x) => Number(x.confidence || 0) >= minConfidence)
    .sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))
    .slice(0, limit)

  const byType = {}
  for (const it of items) {
    const t = String(it.factorType || "other")
    byType[t] = (byType[t] || 0) + 1
  }

  res.json({
    ok: true,
    items,
    meta: {
      asset: asset || null,
      persona: personaView,
      minConfidence,
      minTrustTier,
      includeT3,
      sourceCoverage: {
        news: newsItems.length,
        reports: reportItems.length,
        calendar: calendarItems.length,
      },
      factorCount: items.length,
      byType,
      generatedAt: new Date().toISOString(),
      lowCompute: true,
    },
  })
})

app.get("/api/v1/events/query", async (req, res) => {
  const q = String(req.query.q || "").trim()
  const asset = String(req.query.asset || "").trim()
  const type = String(req.query.type || "").trim().toLowerCase() // news|report|calendar|all
  const limit = clampInt(req.query.limit, 1, 500, 100)
  const offset = clampInt(req.query.offset, 0, 200000, 0)
  const includeT3 = String(req.query.include_t3 || "") === "1"
  const minTrustTier = String(req.query.min_trust_tier || "T2").trim().toUpperCase()
  const fromTs = clampNumber(req.query.from_ts, 0, Number.MAX_SAFE_INTEGER, 0)
  const toTs = clampNumber(req.query.to_ts, 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
  const minRelevance = clampInt(req.query.min_relevance, 0, 100, 45)

  const checklist = await readSourceChecklist()
  const all = await buildUnifiedEventCandidates({
    checklistRows: checklist.rows,
    includeT3,
    minTrustTier,
    asset,
    q,
    fromTs,
    toTs,
  })
  const filtered = all
    .filter((x) => (type && type !== "all" ? String(x.type || "").toLowerCase() === type : true))
    .filter((x) => Number(x.relevance || 0) >= minRelevance)
  const total = filtered.length
  const items = filtered.slice(offset, offset + limit)
  const byType = {}
  const byTier = {}
  for (const it of items) {
    const t = String(it.type || "other")
    const tier = String(it.trustTier || "T3")
    byType[t] = (byType[t] || 0) + 1
    byTier[tier] = (byTier[tier] || 0) + 1
  }

  res.json({
    ok: true,
    items,
    total,
    nextOffset: offset + items.length,
    hasMore: offset + items.length < total,
    meta: {
      q: q || null,
      asset: asset || null,
      type: type || "all",
      includeT3,
      minTrustTier,
      minRelevance,
      lowCompute: true,
      byType,
      byTier,
      generatedAt: new Date().toISOString(),
    },
  })
})

app.get("/api/v1/factors/query", async (req, res) => {
  const q = String(req.query.q || "").trim()
  const asset = String(req.query.asset || "").trim()
  const factorType = String(req.query.factor_type || "").trim().toLowerCase()
  const limit = clampInt(req.query.limit, 1, 500, 120)
  const offset = clampInt(req.query.offset, 0, 200000, 0)
  const personaView = String(req.query.persona || "default").trim()
  const includeT3 = String(req.query.include_t3 || "") === "1"
  const minTrustTier = String(req.query.min_trust_tier || "T2").trim().toUpperCase()
  const minConfidence = clampInt(req.query.min_confidence, 35, 98, 62)
  const fromTs = clampNumber(req.query.from_ts, 0, Number.MAX_SAFE_INTEGER, 0)
  const toTs = clampNumber(req.query.to_ts, 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)

  const checklist = await readSourceChecklist()
  const events = await buildUnifiedEventCandidates({
    checklistRows: checklist.rows,
    includeT3,
    minTrustTier,
    asset,
    q,
    fromTs,
    toTs,
    maxNews: 1400,
    maxReports: 400,
    maxCalendar: 350,
  })

  const factors = []
  for (const e of events.slice(0, 1600)) {
    const text = `${String(e.title || "")} ${String(e.text || "")}`.trim()
    if (!text) continue
    factors.push(...extractLiteFactorsFromText({
      text,
      sourceName: String(e.sourceName || "未知来源"),
      sourceTs: Number(e.ts || Date.now()),
      asset,
      personaView,
      trustTier: String(e.trustTier || "T3"),
      sourceKind: String(e.sourceKind || "news"),
    }))
  }

  const dedup = new Map()
  for (const f of factors) {
    const key = `${f.factorType}__${f.cause}__${f.logic}__${f.effect}`
    const prev = dedup.get(key)
    if (!prev || Number(f.confidence || 0) > Number(prev.confidence || 0)) dedup.set(key, f)
  }
  let items = Array.from(dedup.values())
    .filter((x) => Number(x.confidence || 0) >= minConfidence)
    .filter((x) => (factorType ? String(x.factorType || "").toLowerCase() === factorType : true))

  const qTokens = splitQueryTokens(q)
  if (qTokens.length) {
    items = items.map((x) => {
      const hay = `${x.factorType} ${x.cause} ${x.logic} ${x.effect} ${x.evidence || ""}`.toLowerCase()
      let bonus = 0
      for (const tk of qTokens) if (hay.includes(tk)) bonus += 5
      return { ...x, rankScore: Number(x.confidence || 0) + bonus }
    })
  } else {
    items = items.map((x) => ({ ...x, rankScore: Number(x.confidence || 0) }))
  }

  items.sort((a, b) => Number(b.rankScore || 0) - Number(a.rankScore || 0))
  const total = items.length
  const paged = items.slice(offset, offset + limit)
  const byType = {}
  for (const it of paged) {
    const t = String(it.factorType || "other")
    byType[t] = (byType[t] || 0) + 1
  }

  res.json({
    ok: true,
    items: paged,
    total,
    nextOffset: offset + paged.length,
    hasMore: offset + paged.length < total,
    meta: {
      q: q || null,
      asset: asset || null,
      factorType: factorType || null,
      minConfidence,
      minTrustTier,
      includeT3,
      persona: personaView,
      lowCompute: true,
      sourceEvents: events.length,
      byType,
      generatedAt: new Date().toISOString(),
    },
  })
})

app.post("/api/causal/graph", async (req, res) => {
  const focus = String(req.body?.focus || "").trim()
  const causals = Array.isArray(req.body?.causals) ? req.body.causals : []
  if (!focus) {
    res.status(400).json({ error: "focus_required" })
    return
  }

  const outgoing = []
  const incoming = []
  for (const c of causals.slice(0, 800)) {
    if (!c || typeof c !== "object") continue
    const ca = String(c.cause || "").trim()
    const ef = String(c.effect || "").trim()
    const lg = String(c.logic || "").trim()
    if (!ca || !ef || !lg) continue
    if (ca === focus) outgoing.push({ to: ef, logic: lg })
    if (ef === focus) incoming.push({ from: ca, logic: lg })
  }

  const pool = await getCausalElementPool(600)
  const related = pool.filter((e) => e !== focus && elementMentionsAsset(e, focus)).slice(0, 30)
  const inferredIncoming = related.map((e) => ({ from: e, logic: "涉及/影响" }))
  res.json({
    focus,
    incoming: [...incoming, ...inferredIncoming].slice(0, 40),
    outgoing: outgoing.slice(0, 40),
  })
})

app.get("/api/coinglass/summary", (_req, res) => {
  const apiKey = String(process.env.COINGLASS_API_KEY || "").trim()
  if (!apiKey) {
    res.json(coinglassSummary)
    return
  }
  if (!coinglassCache.lastFetchedAt || Date.now() - coinglassCache.lastFetchedAt > 30 * 1000) refreshCoinglassSummary()
  res.json(coinglassCache.data || coinglassSummary)
})

app.get("/api/cmc/overview", async (_req, res) => {
  const apiKey = String(process.env.CMC_API_KEY || "").trim()
  if (!apiKey) {
    res.json(cmcOverviewFallback)
    return
  }
  const base = String(process.env.CMC_BASE_URL || "https://pro-api.coinmarketcap.com").trim()
  try {
    const [globalResp, listingsResp, fearResp] = await Promise.all([
      fetch(new URL("/v1/global-metrics/quotes/latest", base).toString(), {
        headers: { accept: "application/json", "X-CMC_PRO_API_KEY": apiKey },
      }),
      fetch(new URL("/v1/cryptocurrency/listings/latest?limit=200&sort=percent_change_24h", base).toString(), {
        headers: { accept: "application/json", "X-CMC_PRO_API_KEY": apiKey },
      }),
      fetch(new URL("/v3/fear-and-greed/latest", base).toString(), {
        headers: { accept: "application/json", "X-CMC_PRO_API_KEY": apiKey },
      }).catch(() => null),
    ])

    const globalData = globalResp.ok ? await globalResp.json() : null
    const listingsData = listingsResp.ok ? await listingsResp.json() : null
    const fearData = fearResp && fearResp.ok ? await fearResp.json() : null

    const quote = globalData?.data?.quote?.USD || {}
    const listings = Array.isArray(listingsData?.data) ? listingsData.data : []
    const sorted = listings
      .filter((item) => Number.isFinite(Number(item?.quote?.USD?.percent_change_24h)))
      .map((item) => ({
        name: String(item.name || ""),
        symbol: String(item.symbol || ""),
        change24h: Number(item.quote.USD.percent_change_24h),
        price: Number(item.quote.USD.price) || 0,
      }))
    const topGainers = [...sorted].sort((a, b) => b.change24h - a.change24h).slice(0, 5)
    const topLosers = [...sorted].sort((a, b) => a.change24h - b.change24h).slice(0, 5)
    const fearGreedIndex = Number(fearData?.data?.value)

    res.json({
      totalMarketCap: Number(quote.total_market_cap) || 0,
      totalVolume24h: Number(quote.total_volume_24h) || 0,
      btcDominance: Number(globalData?.data?.btc_dominance) || 0,
      ethDominance: Number(globalData?.data?.eth_dominance) || 0,
      totalCryptos: Number(globalData?.data?.active_cryptocurrencies) || 0,
      totalExchanges: Number(globalData?.data?.active_exchanges) || 0,
      fearGreedIndex: Number.isFinite(fearGreedIndex) ? fearGreedIndex : 50,
      fearGreedLabel: Number.isFinite(fearGreedIndex) ? fearGreedLabelFromScore(fearGreedIndex) : "中性",
      topGainers,
      topLosers,
      meta: {
        sourceStatus: "real",
        configured: true,
      },
    })
  } catch {
    res.json({
      ...cmcOverviewFallback,
      meta: {
        sourceStatus: "fallback_error",
        configured: true,
      },
    })
  }
})

app.get("/api/assets", async (req, res) => {
  const storeUrl = new URL("./.finscope_data/assets.json", import.meta.url)
  try {
    const stored = await readJson(storeUrl, { items: [] })
    const normalized = { items: Array.isArray(stored?.items) ? stored.items : [] }
    await writeJson(storeUrl, normalized)
    res.json(normalized)
  } catch {
    res.json({ items: [] })
  }
})

app.post("/api/assets", async (req, res) => {
  const storeUrl = new URL("./.finscope_data/assets.json", import.meta.url)
  const items = Array.isArray(req.body?.items) ? req.body.items : []
  await writeJson(storeUrl, { items })
  res.json({ ok: true })
})

app.post("/api/auth/register", async (req, res) => {
  const email = sanitizeEmail(req.body?.email)
  const password = String(req.body?.password || "")
  if (!email || password.length < 8) {
    res.status(400).json({ error: "invalid_input" })
    return
  }

  const store = await readUsersStore()
  const users = Array.isArray(store?.users) ? store.users : []
  const exists = users.some((u) => String(u.email || "").toLowerCase() === email)
  if (exists) {
    res.status(409).json({ error: "email_exists" })
    return
  }

  const salt = randomBytes(16).toString("hex")
  const hash = hashPassword(password, salt)
  const id = `u_${Date.now()}_${randomBytes(6).toString("hex")}`
  users.unshift({ id, email, salt, hash, createdAt: Date.now() })
  await writeUsersStore(users)

  const token = randomBytes(24).toString("base64url")
  const sessStore = await readSessionsStore()
  const sessions = sessStore && typeof sessStore === "object" && sessStore.sessions && typeof sessStore.sessions === "object" ? sessStore.sessions : {}
  sessions[token] = { userId: id, expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000 }
  await writeSessionsStore(sessions)
  res.json({ ok: true, token, user: { id, email } })
})

app.post("/api/auth/login", async (req, res) => {
  const email = sanitizeEmail(req.body?.email)
  const password = String(req.body?.password || "")
  if (!email || !password) {
    res.status(400).json({ error: "invalid_input" })
    return
  }
  const store = await readUsersStore()
  const users = Array.isArray(store?.users) ? store.users : []
  const user = users.find((u) => String(u.email || "").toLowerCase() === email)
  if (!user || !verifyPassword(password, user.salt, user.hash)) {
    res.status(401).json({ error: "invalid_credentials" })
    return
  }
  const token = randomBytes(24).toString("base64url")
  const sessStore = await readSessionsStore()
  const sessions = sessStore && typeof sessStore === "object" && sessStore.sessions && typeof sessStore.sessions === "object" ? sessStore.sessions : {}
  sessions[token] = { userId: String(user.id), expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000 }
  await writeSessionsStore(sessions)
  res.json({ ok: true, token, user: { id: String(user.id), email: String(user.email) } })
})

app.get("/api/auth/me", async (req, res) => {
  const user = await authUserFromReq(req)
  if (!user) {
    res.status(401).json({ error: "unauthorized" })
    return
  }
  res.json({ ok: true, user })
})

app.post("/api/auth/logout", async (req, res) => {
  const token = getBearerToken(req)
  if (!token) {
    res.json({ ok: true })
    return
  }
  const sessStore = await readSessionsStore()
  const sessions = sessStore && typeof sessStore === "object" && sessStore.sessions && typeof sessStore.sessions === "object" ? sessStore.sessions : {}
  delete sessions[token]
  await writeSessionsStore(sessions)
  res.json({ ok: true })
})

app.post("/api/news/ingest", async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : []
  const strictSource = String(req.query.strict_source || req.body?.strict_source || "").trim() === "1"
  const minTrustTier = String(req.query.min_trust_tier || req.body?.min_trust_tier || "T3").trim().toUpperCase()
  const minTierRank = trustTierRank(minTrustTier)
  const checklist = await readSourceChecklist()
  const normalized = []
  const rejected = []
  const rejectionStats = {}
  for (const raw of items.slice(0, 300)) {
    if (!raw || typeof raw !== "object") continue
    const title = String(raw.title || "").trim()
    if (!title) continue
    const src = String(raw.src || raw.source || "").trim() || "未知来源"
    const link = String(raw.link || raw.url || "").trim() || null
    const ts = Number(raw.ts || raw.timestamp || Date.now())
    const region = String(raw.region || "全球").trim() || "全球"
    const tag = String(raw.tag || "").trim() || "快讯"
    const impact = String(raw.impact || "").trim() || "中"
    const id = String(raw.id || `ing_${Date.now()}_${Math.random().toString(16).slice(2)}`).slice(0, 120)
    const sourceMeta = findSourceTrustByName(src, checklist.rows)
    const sourceRank = trustTierRank(sourceMeta.trustTier)
    const sourcePass = sourceMeta.verified && sourceRank <= minTierRank
    if (strictSource && !sourcePass) {
      const reason = !sourceMeta.verified ? "unverified_source" : "trust_tier_too_low"
      rejectionStats[reason] = (rejectionStats[reason] || 0) + 1
      rejected.push({
        id,
        title: decodeHtml(title).slice(0, 240),
        src: src.slice(0, 40),
        reason,
        trustTier: sourceMeta.trustTier,
        sourceVerified: sourceMeta.verified,
      })
      continue
    }
    normalized.push({
      id,
      rank: 0,
      title: decodeHtml(title).slice(0, 240),
      time: isoToHHmm(ts),
      src: src.slice(0, 40),
      tag: tag.slice(0, 12),
      categories: Array.isArray(raw.categories) ? raw.categories.map((x) => String(x)).filter(Boolean).slice(0, 8) : [],
      weight: Number(raw.weight) || 60,
      region: region.slice(0, 12),
      impact: impact === "极高" || impact === "高" || impact === "中" || impact === "低" ? impact : "中",
      affectedAssets: Array.isArray(raw.affectedAssets) ? raw.affectedAssets.map((x) => String(x)).filter(Boolean).slice(0, 8) : [],
      factorType: String(raw.factorType || "").slice(0, 24) || "news",
      link,
      ts: Number.isFinite(ts) ? ts : Date.now(),
      ingested: true,
      sourceVerified: sourceMeta.verified,
      trustTier: sourceMeta.trustTier,
      sourceId: sourceMeta.sourceId,
      sourceRisk: sourceMeta.verified ? (sourceMeta.trustTier === "T1" ? "low" : sourceMeta.trustTier === "T2" ? "medium" : "high") : "high",
    })
  }
  if (!normalized.length) {
    res.status(400).json({
      error: "items_required_or_rejected",
      strictSource,
      minTrustTier,
      rejected: rejected.length,
      rejectionStats,
      rejectedItems: rejected.slice(0, 30),
    })
    return
  }
  const stored = await readNewsIngestStore()
  const prev = Array.isArray(stored?.items) ? stored.items : []
  const next = [...normalized, ...prev]
    .sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0))
    .slice(0, 8000)
  await writeNewsIngestStore(next)
  rssCache.ingested = next.slice(0, 3000)
  res.json({
    ok: true,
    inserted: normalized.length,
    rejected: rejected.length,
    strictSource,
    minTrustTier,
    rejectionStats,
  })
})

app.post("/api/news/analyze", async (req, res) => {
  const title = String(req.body?.title || "").trim()
  const src = String(req.body?.src || "").trim()
  const tag = String(req.body?.tag || "").trim()
  const region = String(req.body?.region || "").trim()
  const query = String(req.body?.query || "").trim()
  if (!title) {
    res.status(400).json({ error: "title_required" })
    return
  }

  const base = String(process.env.NEWS_LLM_BASE_URL || "").trim()
  const apiKey = String(process.env.NEWS_LLM_API_KEY || "").trim()
  const model = String(process.env.NEWS_LLM_MODEL || "").trim() || "gpt-4o-mini"

  const heuristic = () => {
    const t = title.toLowerCase()
    const q = query.toLowerCase()
    let relevance = 42
    if (q && t.includes(q)) relevance = 85
    if (/bitcoin|btc|ethereum|eth|solana|sol|crypto|blockchain|stablecoin|etf/i.test(title)) relevance = Math.max(relevance, 70)
    if (src && /coindesk|decrypt|the block|blockworks|cointelegraph/i.test(src)) relevance = Math.max(relevance, 75)
    if (tag && /链闻|宏观|商品|热门/.test(tag)) relevance = Math.max(relevance, 58)

    const macro = /(cpi|ppi|gdp|fomc|fed|interest rate|rate cuts|rate hike|inflation|央行|利率|非农|就业|通胀)/i.test(title)
    const sector = /(earnings|guidance|revenue|profit|downgrade|upgrade|analyst|财报|营收|利润|指引|评级)/i.test(title)
    const fundamental = macro ? "大面" : sector ? "中面" : "小面"

    const positive = /(surge|soar|rise|rally|beats|record|growth|cut rates|bullish|upgrades|improves|利好|上涨|增长|超预期)/i.test(title)
    const negative = /(plunge|fall|tumble|cuts|war|strike|attack|sanction|lawsuit|hack|breach|risk-off|hawkish|利空|下跌|暴跌|裁员|爆炸|袭击)/i.test(title)
    const direction = positive && !negative ? "利多" : negative && !positive ? "利空" : "中性"

    const relevanceReason = q ? (t.includes(q) ? "标题包含检索关键词" : "与检索关键词存在弱相关") : "基于关键词与来源做相关性估计"
    const summary = `${fundamental}${direction === "中性" ? "偏中性" : direction}：${decodeHtml(title).slice(0, 90)}`
    return {
      ok: true,
      provider: "rules",
      relevance,
      relevanceReason,
      fundamental,
      direction,
      summary,
      input: { title, src, tag, region, query },
    }
  }

  if (!base || !apiKey) {
    res.json(heuristic())
    return
  }

  try {
    const url = new URL("/v1/chat/completions", base.endsWith("/") ? base : `${base}/`)
    const body = {
      model,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content: "你是金融新闻分析助手。请严格输出JSON，不要包含多余文本。字段：relevance(0-100整数)、relevanceReason(字符串)、fundamental(大面/中面/小面)、direction(利多/利空/中性)、summary(<=60字)。",
        },
        {
          role: "user",
          content: JSON.stringify({ title, src, tag, region, query }),
        },
      ],
      response_format: { type: "json_object" },
    }
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    })
    if (!r.ok) {
      res.json(heuristic())
      return
    }
    const data = await r.json()
    const txt = data?.choices?.[0]?.message?.content
    const parsed = txt ? JSON.parse(txt) : null
    const relevance = Math.max(0, Math.min(100, Math.round(Number(parsed?.relevance) || 0)))
    const fundamental = parsed?.fundamental === "大面" || parsed?.fundamental === "中面" || parsed?.fundamental === "小面" ? parsed.fundamental : "小面"
    const direction = parsed?.direction === "利多" || parsed?.direction === "利空" || parsed?.direction === "中性" ? parsed.direction : "中性"
    const relevanceReason = String(parsed?.relevanceReason || "").slice(0, 120) || "模型未返回原因"
    const summary = String(parsed?.summary || "").slice(0, 120) || decodeHtml(title).slice(0, 60)
    res.json({ ok: true, provider: "llm", relevance, relevanceReason, fundamental, direction, summary })
  } catch {
    res.json(heuristic())
  }
})

app.get("/api/profile/assets", async (req, res) => {
  const profileId = sanitizeProfileId(req.query.profileId)
  if (!profileId) {
    res.status(400).json({ error: "profileId_invalid" })
    return
  }
  const storeUrl = new URL("profiles.json", getDataDirUrl())
  const store = await readJson(storeUrl, { profiles: {} })
  const profiles = store && typeof store === "object" && store.profiles && typeof store.profiles === "object" ? store.profiles : {}
  const profile = profiles[profileId]
  const items = Array.isArray(profile?.items) ? profile.items : []
  const updatedAt = Number.isFinite(Number(profile?.updatedAt)) ? Number(profile.updatedAt) : 0
  res.json({ ok: true, profileId, items, updatedAt })
})

app.post("/api/profile/assets", async (req, res) => {
  const profileId = sanitizeProfileId(req.body?.profileId)
  if (!profileId) {
    res.status(400).json({ error: "profileId_invalid" })
    return
  }
  const clientUpdatedAtRaw = Number(req.body?.clientUpdatedAt)
  const items = normalizeAssetsItems(req.body?.items)
  const updatedAt = Date.now()
  const storeUrl = new URL("profiles.json", getDataDirUrl())
  const store = await readJson(storeUrl, { profiles: {} })
  const profiles = store && typeof store === "object" && store.profiles && typeof store.profiles === "object" ? store.profiles : {}
  const prev = profiles[profileId]
  const prevUpdatedAt = Number.isFinite(Number(prev?.updatedAt)) ? Number(prev.updatedAt) : 0
  const clientUpdatedAt = Number.isFinite(clientUpdatedAtRaw) ? clientUpdatedAtRaw : null
  if (clientUpdatedAt !== null && prevUpdatedAt > 0 && clientUpdatedAt < prevUpdatedAt) {
    res.status(409).json({ error: "conflict", profileId, updatedAt: prevUpdatedAt, items: Array.isArray(prev?.items) ? prev.items : [] })
    return
  }
  profiles[profileId] = { items, updatedAt }
  await writeJson(storeUrl, { profiles })
  res.json({ ok: true, profileId, updatedAt })
})

app.get("/api/reports", (req, res) => {
  const limit = clampInt(req.query.limit, 1, 50, 12)
  const q = String(req.query.q || "").trim().toLowerCase()
  const asset = String(req.query.asset || "").trim().toLowerCase()
  const storeUrl = new URL("./.finscope_data/reports.json", import.meta.url)
  Promise.all([
    readJson(storeUrl, { items: [] }),
    fetchEastmoneyReports(Math.max(limit * 2, limit)).catch(() => []),
  ]).then(([stored, liveReports]) => {
    const storedItems = Array.isArray(stored.items) ? stored.items : []
    const liveItems = Array.isArray(liveReports) ? liveReports.map((item) => ({
      id: item.id,
      title: item.title,
      source: item.org || item.author || "东方财富研报",
      time: item.time,
      highlights: [
        item.category ? `报告类型：${item.category}` : "报告类型：未标注",
        item.org ? `机构：${item.org}` : "机构：未标注",
        item.author ? `作者：${item.author}` : "作者：未标注",
      ],
      sourceStatus: "real",
    })) : []
    const combined = [...storedItems, ...liveItems]
    let out = combined
    if (q) out = out.filter((r) => String(r?.title || "").toLowerCase().includes(q) || (Array.isArray(r?.highlights) && r.highlights.some((h) => String(h).toLowerCase().includes(q))))
    if (asset) out = out.filter((r) => String(r?.title || "").toLowerCase().includes(asset) || (Array.isArray(r?.highlights) && r.highlights.some((h) => String(h).toLowerCase().includes(asset))))
    res.json({
      items: out.slice(0, limit),
      meta: {
        sourceStatus: liveItems.length > 0 ? "real_plus_manual" : storedItems.length > 0 ? "manual_only" : "empty",
        totalFetched: combined.length,
      }
    })
  }).catch(() => {
    res.json({ items: [], meta: { sourceStatus: "error", totalFetched: 0 } })
  })
})

app.post("/api/reports", async (req, res) => {
  const title = String(req.body?.title || "").trim()
  const source = String(req.body?.source || "").trim() || "手动录入"
  const highlights = Array.isArray(req.body?.highlights) ? req.body.highlights.map((h) => String(h).slice(0, 200)).slice(0, 8) : []
  if (!title) {
    res.status(400).json({ error: "title required" })
    return
  }
  const storeUrl = new URL("./.finscope_data/reports.json", import.meta.url)
  const stored = await readJson(storeUrl, { items: [] })
  const items = Array.isArray(stored.items) ? stored.items : []
  const item = {
    id: `manual_${Date.now()}`,
    title: title.slice(0, 140),
    source: source.slice(0, 40),
    time: new Date().toLocaleString("zh-CN", { hour12: false }),
    highlights: highlights.length ? highlights : ["要点：请补充研报摘要要点"],
  }
  const next = { items: [item, ...items].slice(0, 500) }
  await writeJson(storeUrl, next)
  res.json({ ok: true, item })
})

app.use("/api/openbb", async (req, res) => {
  const base = String(process.env.OPENBB_BASE_URL || "").trim()
  if (!base) {
    res.status(501).json({ error: "OPENBB_BASE_URL 未配置" })
    return
  }

  const apiKey = String(process.env.OPENBB_API_KEY || "").trim()
  const path = req.originalUrl.replace(/^\/api\/openbb/, "")
  const url = new URL(path, base.endsWith("/") ? base : `${base}/`)

  const method = String(req.method || "GET").toUpperCase()
  if (method === "TRACE" || method === "CONNECT") {
    res.status(405).json({ error: "method_not_allowed" })
    return
  }

  const headers = { accept: req.get("accept") || "application/json" }
  const ct = req.get("content-type")
  if (ct) headers["content-type"] = ct
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`

  let body
  if (method !== "GET" && method !== "HEAD") {
    if (req.body !== undefined && req.body !== null && ct && ct.includes("application/json")) {
      body = JSON.stringify(req.body)
    } else if (typeof req.body === "string") {
      body = req.body
    } else if (req.body && typeof req.body === "object") {
      headers["content-type"] = headers["content-type"] || "application/json"
      body = JSON.stringify(req.body)
    }
  }

  try {
    const r = await fetch(url, { method, headers, body })
    const contentType = r.headers.get("content-type") || ""
    if (contentType.includes("application/json")) {
      const data = await r.json()
      res.status(r.status).json(data)
      return
    }
    const text = await r.text()
    res.status(r.status).send(text)
  } catch (e) {
    res.status(502).json({ error: "OpenBB 代理请求失败" })
  }
})

app.use("/api/coinglass/proxy", async (req, res) => {
  const apiKey = String(process.env.COINGLASS_API_KEY || "").trim()
  if (!apiKey) {
    res.status(501).json({ error: "COINGLASS_API_KEY 未配置" })
    return
  }
  const base = String(process.env.COINGLASS_BASE_URL || "https://open-api-v4.coinglass.com").trim()
  const path = req.originalUrl.replace(/^\/api\/coinglass\/proxy/, "")
  const url = new URL(path, base.endsWith("/") ? base : `${base}/`)

  const method = String(req.method || "GET").toUpperCase()
  if (method === "TRACE" || method === "CONNECT") {
    res.status(405).json({ error: "method_not_allowed" })
    return
  }

  const headers = {
    accept: req.get("accept") || "application/json",
    "CG-API-KEY": apiKey,
  }
  const ct = req.get("content-type")
  if (ct) headers["content-type"] = ct

  let body
  if (method !== "GET" && method !== "HEAD") {
    if (req.body !== undefined && req.body !== null && ct && ct.includes("application/json")) {
      body = JSON.stringify(req.body)
    } else if (typeof req.body === "string") {
      body = req.body
    } else if (req.body && typeof req.body === "object") {
      headers["content-type"] = headers["content-type"] || "application/json"
      body = JSON.stringify(req.body)
    }
  }

  try {
    const r = await fetch(url, { method, headers, body })
    const contentType = r.headers.get("content-type") || ""
    if (contentType.includes("application/json")) {
      const data = await r.json()
      res.status(r.status).json(data)
      return
    }
    const text = await r.text()
    res.status(r.status).send(text)
  } catch {
    res.status(502).json({ error: "CoinGlass 代理请求失败" })
  }
})

app.use("/api/cmc/proxy", async (req, res) => {
  const apiKey = String(process.env.CMC_API_KEY || "").trim()
  if (!apiKey) {
    res.status(501).json({ error: "CMC_API_KEY 未配置" })
    return
  }
  const base = String(process.env.CMC_BASE_URL || "https://pro-api.coinmarketcap.com").trim()
  const path = req.originalUrl.replace(/^\/api\/cmc\/proxy/, "")
  const url = new URL(path, base.endsWith("/") ? base : `${base}/`)

  const method = String(req.method || "GET").toUpperCase()
  if (method === "TRACE" || method === "CONNECT") {
    res.status(405).json({ error: "method_not_allowed" })
    return
  }

  const headers = {
    accept: req.get("accept") || "application/json",
    "X-CMC_PRO_API_KEY": apiKey,
  }
  const ct = req.get("content-type")
  if (ct) headers["content-type"] = ct

  let body
  if (method !== "GET" && method !== "HEAD") {
    if (req.body !== undefined && req.body !== null && ct && ct.includes("application/json")) {
      body = JSON.stringify(req.body)
    } else if (typeof req.body === "string") {
      body = req.body
    } else if (req.body && typeof req.body === "object") {
      headers["content-type"] = headers["content-type"] || "application/json"
      body = JSON.stringify(req.body)
    }
  }

  try {
    const r = await fetch(url, { method, headers, body })
    const contentType = r.headers.get("content-type") || ""
    if (contentType.includes("application/json")) {
      const data = await r.json()
      res.status(r.status).json(data)
      return
    }
    const text = await r.text()
    res.status(r.status).send(text)
  } catch {
    res.status(502).json({ error: "CoinMarketCap 代理请求失败" })
  }
})

app.use('/api/market/features', marketRouter)
app.use('/api/market', marketRouter)
app.use('/api/strategy', strategyRouter)
app.use('/api/opinion', opinionRouter)
app.use("/api/library", libraryRouter)
app.use("/api/public-data", publicDataRouter)
app.use("/api/causal", causalRouter)
app.use("/api/ashare", ashareRouter)
app.use("/api/validator", validatorRouter)
app.use("/api/analysis", analysisMethodsRouter)
app.use("/api/user", async (req, res, next) => {
  const user = await authUserFromReq(req)
  if (!user) return res.status(401).json({ error: "Unauthorized" })
  req.user = user
  next()
}, userRouter)

// Auth middleware for user routes
app.use('/api/users', async (req, res, next) => {
  const user = await authUserFromReq(req)
  if (!user) return res.status(401).json({ error: 'Unauthorized' })
  req.user = user
  next()
}, userRouter)

const frontendDist = path.join(__dirname, "..", "frontend", "dist")
const fallbackSpaHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FinStar Backend</title>
</head>
<body>
  <main style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 720px; margin: 48px auto; padding: 0 16px;">
    <h1>FinStar Backend Running</h1>
    <p>前端构建产物暂不可用，后端接口仍可正常访问。</p>
    <p>健康检查：<code>/api/health</code></p>
  </main>
</body>
</html>`

function sendFallbackSpa(res) {
  res.status(200).type("html").send(fallbackSpaHtml)
}

if (existsSync(frontendDist)) {
  app.use(express.static(frontendDist))
  app.get("*", (req, res, next) => {
    const p = String(req.path || "")
    if (p.startsWith("/api")) {
      next()
      return
    }
    res.sendFile(path.join(frontendDist, "index.html"), (err) => {
      if (!err) return
      if (String(err.code || "") === "ENOENT") {
        sendFallbackSpa(res)
        return
      }
      next(err)
    })
  })
} else {
  app.get("*", (req, res, next) => {
    const p = String(req.path || "")
    if (p.startsWith("/api")) {
      next()
      return
    }
    sendFallbackSpa(res)
  })
}

app.use(notFoundHandler)
app.use(errorHandler)

const port = clampInt(process.env.PORT, 1, 65535, 8787)
const server = http.createServer(app)
initWebSocket(server, {
  getMarketSnapshot: () => Array.from(marketCache.byId.values()),
  triggerMarketRefresh: () => refreshMarketQuotes(MARKET_CATALOG),
})

server.listen(port, () => {
  process.stdout.write(`finscope-backend listening on http://localhost:${port}\n`)
})
