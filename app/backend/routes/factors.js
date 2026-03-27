import express from "express"
import { randomBytes } from "node:crypto"
import db from "../db.js"

const router = express.Router()

const FACTOR_TYPES = new Set(["主体", "事件", "时序", "数值", "状态", "关系"])
const FACTOR_VISIBILITY = new Set(["public", "private", "team"])

const selectFactorByIdStmt = db.prepare(`
  SELECT *
  FROM factor_records
  WHERE factor_id = ?
  LIMIT 1
`)

const insertFactorStmt = db.prepare(`
  INSERT INTO factor_records (
    factor_id, name, type, belong, event, time, source, value, status,
    tags_json, relevance_json, dynamic_attrs_json, raw_input_json, auto_abstract_json,
    visibility, owner_id, team_id, version, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`)

const updateFactorStmt = db.prepare(`
  UPDATE factor_records
  SET
    name = ?, type = ?, belong = ?, event = ?, time = ?, source = ?, value = ?, status = ?,
    tags_json = ?, relevance_json = ?, dynamic_attrs_json = ?, raw_input_json = ?, auto_abstract_json = ?,
    visibility = ?, owner_id = ?, team_id = ?, version = ?, updated_at = ?
  WHERE factor_id = ?
`)

const insertFactorVersionStmt = db.prepare(`
  INSERT INTO factor_versions (
    factor_id, version, snapshot_json, changed_by, change_reason, created_at
  ) VALUES (?, ?, ?, ?, ?, ?)
`)

const listFactorVersionsStmt = db.prepare(`
  SELECT id, factor_id, version, snapshot_json, changed_by, change_reason, created_at
  FROM factor_versions
  WHERE factor_id = ?
  ORDER BY version DESC
  LIMIT ?
`)

const insertFactorRelationStmt = db.prepare(`
  INSERT OR REPLACE INTO factor_relations (
    id, factor_id, target_type, target_id, relation_type, match_type, weight, metadata_json, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`)

const listFactorRelationsStmt = db.prepare(`
  SELECT id, factor_id, target_type, target_id, relation_type, match_type, weight, metadata_json, created_at
  FROM factor_relations
  WHERE factor_id = ?
  ORDER BY created_at DESC
  LIMIT ?
`)

const insertFactorLogicStmt = db.prepare(`
  INSERT INTO factor_logic_flows (
    id, name, expression_json, description, visibility, owner_id, team_id, version, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`)

const updateFactorLogicStmt = db.prepare(`
  UPDATE factor_logic_flows
  SET name = ?, expression_json = ?, description = ?, visibility = ?, owner_id = ?, team_id = ?, version = ?, updated_at = ?
  WHERE id = ?
`)

const selectFactorLogicStmt = db.prepare(`
  SELECT *
  FROM factor_logic_flows
  WHERE id = ?
  LIMIT 1
`)

const listFactorLogicStmt = db.prepare(`
  SELECT id, name, description, visibility, owner_id, team_id, version, created_at, updated_at
  FROM factor_logic_flows
  ORDER BY updated_at DESC
  LIMIT ?
`)

const insertFactorLogicVersionStmt = db.prepare(`
  INSERT INTO factor_logic_versions (
    id, logic_id, version, snapshot_json, changed_by, change_reason, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)
`)

const listAllFactorsForAutoLinkStmt = db.prepare(`
  SELECT factor_id, name, tags_json, type
  FROM factor_records
  ORDER BY updated_at DESC
  LIMIT ?
`)

function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(String(v ?? ""), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function parseJsonSafe(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback
  if (typeof value === "object") return value
  try {
    return JSON.parse(String(value))
  } catch {
    return fallback
  }
}

function parseNumberLoose(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value
  const m = String(value ?? "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/)
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) ? n : null
}

function parseTimeMs(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value > 1e12) return value
    if (value > 1e9) return value * 1000
    return null
  }
  const n = Number(value)
  if (Number.isFinite(n)) {
    if (n > 1e12) return n
    if (n > 1e9) return n * 1000
  }
  const p = Date.parse(String(value || ""))
  return Number.isFinite(p) ? p : null
}

function splitTags(value) {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map((x) => String(x || "").trim()).filter(Boolean))).slice(0, 48)
  }
  return Array.from(
    new Set(
      String(value || "")
        .split(/[\s,，、|/]+/g)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ).slice(0, 48)
}

function toType(value) {
  const raw = String(value || "").trim()
  if (FACTOR_TYPES.has(raw)) return raw
  if (["subject", "entity"].includes(raw.toLowerCase())) return "主体"
  if (["event"].includes(raw.toLowerCase())) return "事件"
  if (["timeline", "time", "sequence"].includes(raw.toLowerCase())) return "时序"
  if (["numeric", "number", "value"].includes(raw.toLowerCase())) return "数值"
  if (["state", "status"].includes(raw.toLowerCase())) return "状态"
  if (["relation", "link"].includes(raw.toLowerCase())) return "关系"
  return ""
}

function detectEvent(text) {
  const t = String(text || "")
  const mapping = [
    { re: /(爆仓|清算|liquidation)/i, name: "爆仓事件" },
    { re: /(加息|降息|利率决议|fomc|央行)/i, name: "利率政策事件" },
    { re: /(财报|业绩|盈利|指引|10-k|10-q|8-k)/i, name: "财报事件" },
    { re: /(etf|资金流入|资金流出|北向资金)/i, name: "资金流事件" },
    { re: /(链上|地址|gas|hashrate|算力)/i, name: "链上事件" },
    { re: /(涨停|跌停|突破|放量|缩量|背离)/i, name: "行情异动事件" },
    { re: /(战争|关税|制裁|地缘|冲突)/i, name: "地缘风险事件" },
  ]
  for (const item of mapping) {
    if (item.re.test(t)) return item.name
  }
  return ""
}

function detectStatus(text) {
  const t = String(text || "")
  if (/(突然|突发|异常|剧烈|爆发|extreme|abnormal)/i.test(t)) return "异常"
  if (/(平稳|稳定|温和|normal|stable)/i.test(t)) return "平稳"
  if (/(上升|走高|升温|增强|bullish)/i.test(t)) return "上行"
  if (/(下降|走弱|回落|下滑|bearish)/i.test(t)) return "下行"
  return "观察"
}

function detectBelong(raw, text) {
  const direct = String(raw?.belong || raw?.asset || raw?.symbol || raw?.subject || "").trim()
  if (direct) return direct.slice(0, 64)
  const m = String(text || "").match(/\b(BTC|ETH|SOL|XRP|BNB|NVDA|AAPL|TSLA|SPX|GOLD|WTI)\b/i)
  if (m) return String(m[1]).toUpperCase()
  return "全市场"
}

function detectFactorType(raw, abstracted) {
  const explicit = toType(raw?.type)
  if (explicit) return explicit
  if (abstracted?.event) return "事件"
  if (abstracted?.value !== null && abstracted?.value !== undefined) return "数值"
  if (abstracted?.status) return "状态"
  if (Array.isArray(abstracted?.relation) && abstracted.relation.length) return "关系"
  if (abstracted?.subject) return "主体"
  return "事件"
}

function detectSubject(text) {
  const cleaned = String(text || "").trim()
  if (!cleaned) return "未知主体"
  const m = cleaned.match(/([A-Z]{2,6}(?:USDT|USD|\.US|\.HK|\.CN)?)/)
  if (m) return m[1]
  const zh = cleaned.match(/(比特币|以太坊|黄金|原油|纳指|标普|沪深300|人民币|美元)/)
  if (zh) return zh[1]
  return "未知主体"
}

function extractKeywords(text, limit = 8) {
  const tokens = (String(text || "").match(/[A-Za-z0-9_]{3,}|[\u4e00-\u9fa5]{2,}/g) || [])
    .map((x) => String(x).trim())
    .filter(Boolean)
  return Array.from(new Set(tokens)).slice(0, limit)
}

function inferAutoAbstract(rawInput) {
  const text = [
    rawInput?.name,
    rawInput?.title,
    rawInput?.event,
    rawInput?.text,
    rawInput?.content,
    rawInput?.description,
  ].map((x) => String(x || "").trim()).filter(Boolean).join(" ")

  const subject = detectSubject(text)
  const event = detectEvent(`${text} ${String(rawInput?.event || "")}`)
  const time = parseTimeMs(rawInput?.time || rawInput?.timestamp || rawInput?.ts || rawInput?.publishedAt || Date.now()) || Date.now()
  const value = rawInput?.value !== undefined ? rawInput.value : parseNumberLoose(text)
  const status = rawInput?.status ? String(rawInput.status) : detectStatus(text)
  const relation = Array.isArray(rawInput?.relevance) ? rawInput.relevance.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 24) : extractKeywords(text, 12)

  return {
    subject,
    event: event || "通用事件",
    sequence: new Date(time).toISOString(),
    value,
    status,
    relation,
  }
}

function normalizeVisibility(value, fallback = "public") {
  const v = String(value || "").trim().toLowerCase()
  if (FACTOR_VISIBILITY.has(v)) return v
  return fallback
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

function csvToObjects(csvText, maxRows = 5000) {
  const lines = String(csvText || "")
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
  if (lines.length < 2) return []
  const header = parseCsvLine(lines[0])
  const rows = []
  for (let i = 1; i < lines.length && rows.length < maxRows; i++) {
    const cols = parseCsvLine(lines[i])
    const item = {}
    for (let c = 0; c < header.length; c++) {
      item[header[c]] = cols[c] ?? ""
    }
    rows.push(item)
  }
  return rows
}

function toFactorResponseRow(row) {
  if (!row) return null
  return {
    factor_id: row.factor_id,
    name: row.name,
    type: row.type,
    belong: row.belong,
    event: row.event,
    time: row.time,
    source: row.source,
    value: parseJsonSafe(row.value, row.value),
    status: row.status,
    tags: parseJsonSafe(row.tags_json, []),
    relevance: parseJsonSafe(row.relevance_json, []),
    dynamic: parseJsonSafe(row.dynamic_attrs_json, {}),
    raw_input: parseJsonSafe(row.raw_input_json, {}),
    auto_abstract: parseJsonSafe(row.auto_abstract_json, {}),
    visibility: row.visibility || "public",
    owner_id: row.owner_id || null,
    team_id: row.team_id || null,
    version: Number(row.version) || 1,
    created_at: Number(row.created_at) || 0,
    updated_at: Number(row.updated_at) || 0,
  }
}

function canReadByScope(row, userId, teamId) {
  const vis = normalizeVisibility(row?.visibility, "public")
  if (vis === "public") return true
  if (vis === "private") return Boolean(userId) && String(row?.owner_id || "") === String(userId)
  if (vis === "team") return Boolean(teamId) && String(row?.team_id || "") === String(teamId)
  return false
}

function ensureReadable(row, req, res) {
  const userId = String(req.headers["x-user-id"] || req.query.user_id || "")
  const teamId = String(req.headers["x-team-id"] || req.query.team_id || "")
  if (!canReadByScope(row, userId, teamId)) {
    res.status(403).json({ error: "forbidden" })
    return false
  }
  return true
}

function normalizeDynamicAttrs(raw) {
  const base = raw && typeof raw === "object" ? raw : {}
  const out = {}
  for (const [key, value] of Object.entries(base)) {
    const k = String(key || "").trim().slice(0, 40)
    if (!k) continue
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
      out[k] = value
    }
  }
  return out
}

function buildFactorRecord(raw, fallbackSource, req) {
  const auto = inferAutoAbstract(raw)
  const now = Date.now()
  const source = String(raw?.source || raw?.source_name || fallbackSource || "manual").trim().slice(0, 120) || "manual"
  const factorId = String(raw?.factor_id || raw?.factorId || "").trim() || `fac_${now.toString(36)}_${randomBytes(4).toString("hex")}`
  const name = String(raw?.name || raw?.title || auto.event || "未命名因子").trim().slice(0, 160) || "未命名因子"
  const belong = String(raw?.belong || raw?.subject || detectBelong(raw, name)).trim().slice(0, 64) || "全市场"
  const type = detectFactorType(raw, auto)
  const event = String(raw?.event || auto.event || "").trim().slice(0, 120)
  const time = parseTimeMs(raw?.time || raw?.timestamp || raw?.ts || auto.sequence || Date.now()) || Date.now()
  const valueRaw = raw?.value !== undefined ? raw.value : auto.value
  const value = typeof valueRaw === "object" ? JSON.stringify(valueRaw) : String(valueRaw ?? "")
  const status = String(raw?.status || auto.status || "观察").trim().slice(0, 40) || "观察"
  const tags = splitTags(raw?.tags || raw?.tag || extractKeywords(`${name} ${event}`, 8))
  const relevance = Array.isArray(raw?.relevance)
    ? raw.relevance.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 64)
    : Array.isArray(auto.relation)
      ? auto.relation.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 64)
      : []
  const dynamic = normalizeDynamicAttrs(raw?.dynamic || raw?.attributes || raw?.metrics || {})

  // Add common dynamic candidates when present in raw input.
  const dynamicCandidates = ["速度", "量能", "突发性", "强度", "热度", "情绪", "方向", "频率", "持续性"]
  for (const key of dynamicCandidates) {
    const v = raw?.[key]
    if (v !== undefined && v !== null && v !== "") dynamic[key] = v
  }

  const userId = String(req.headers["x-user-id"] || raw?.owner_id || "system").trim().slice(0, 64) || "system"
  const teamId = String(req.headers["x-team-id"] || raw?.team_id || "").trim().slice(0, 64) || null
  const visibility = normalizeVisibility(raw?.visibility, "public")

  return {
    factor_id: factorId,
    name,
    type,
    belong,
    event,
    time,
    source,
    value,
    status,
    tags_json: JSON.stringify(tags),
    relevance_json: JSON.stringify(relevance),
    dynamic_attrs_json: JSON.stringify(dynamic),
    raw_input_json: JSON.stringify(raw || {}),
    auto_abstract_json: JSON.stringify(auto),
    visibility,
    owner_id: userId,
    team_id: teamId,
  }
}

function saveFactorRecord(record, changedBy = "system", reason = "upsert") {
  const exists = selectFactorByIdStmt.get(record.factor_id)
  const now = Date.now()
  if (!exists) {
    insertFactorStmt.run(
      record.factor_id,
      record.name,
      record.type,
      record.belong,
      record.event,
      record.time,
      record.source,
      record.value,
      record.status,
      record.tags_json,
      record.relevance_json,
      record.dynamic_attrs_json,
      record.raw_input_json,
      record.auto_abstract_json,
      record.visibility,
      record.owner_id,
      record.team_id,
      1,
      now,
      now,
    )
    insertFactorVersionStmt.run(record.factor_id, 1, JSON.stringify(record), changedBy, reason, now)
    return { created: true, factorId: record.factor_id, version: 1 }
  }

  const nextVersion = (Number(exists.version) || 1) + 1
  updateFactorStmt.run(
    record.name,
    record.type,
    record.belong,
    record.event,
    record.time,
    record.source,
    record.value,
    record.status,
    record.tags_json,
    record.relevance_json,
    record.dynamic_attrs_json,
    record.raw_input_json,
    record.auto_abstract_json,
    record.visibility,
    record.owner_id,
    record.team_id,
    nextVersion,
    now,
    record.factor_id,
  )
  insertFactorVersionStmt.run(record.factor_id, nextVersion, JSON.stringify(record), changedBy, reason, now)
  return { created: false, factorId: record.factor_id, version: nextVersion }
}

function runIngest(items, mode, sourceName, req) {
  const rows = Array.isArray(items) ? items : []
  const outcomes = []
  let created = 0
  let updated = 0
  for (let i = 0; i < rows.length; i++) {
    const record = buildFactorRecord(rows[i], sourceName || mode, req)
    const result = saveFactorRecord(record, String(req.headers["x-user-id"] || "system"), `ingest:${mode}`)
    if (result.created) created += 1
    else updated += 1
    outcomes.push({
      factor_id: result.factorId,
      version: result.version,
      created: result.created,
      name: record.name,
      type: record.type,
      source: record.source,
    })
  }
  return {
    created,
    updated,
    items: outcomes,
  }
}

function extractFactorFieldValue(factor, left) {
  if (!left || typeof left !== "object") return null
  if (left.kind === "const") return left.value
  if (left.kind === "field") {
    if (left.field === "dynamic" && left.key) return factor?.dynamic?.[left.key]
    return factor?.[left.field] ?? null
  }
  return null
}

function compareValue(op, left, right) {
  const o = String(op || "").toUpperCase()
  if (o === "EQ") return String(left) === String(right)
  if (o === "NEQ") return String(left) !== String(right)
  if (o === "CONTAINS") return String(left || "").toLowerCase().includes(String(right || "").toLowerCase())
  const ln = Number(left)
  const rn = Number(right)
  if (!Number.isFinite(ln) || !Number.isFinite(rn)) return false
  if (o === "GT") return ln > rn
  if (o === "GTE") return ln >= rn
  if (o === "LT") return ln < rn
  if (o === "LTE") return ln <= rn
  return false
}

function evaluateNode(node, factorMap) {
  if (!node || typeof node !== "object") return { ok: false, reason: "invalid_node" }
  const op = String(node.op || "").toUpperCase()

  if (op === "AND" || op === "OR") {
    const children = Array.isArray(node.children) ? node.children : []
    if (!children.length) return { ok: false, reason: "empty_children" }
    const results = children.map((child) => evaluateNode(child, factorMap))
    if (op === "AND") return { ok: results.every((x) => x.ok), children: results }
    return { ok: results.some((x) => x.ok), children: results }
  }

  if (op === "NOT") {
    const child = evaluateNode(node.child, factorMap)
    return { ok: !child.ok, child }
  }

  if (op === "IF") {
    const cond = evaluateNode(node.if, factorMap)
    const branch = cond.ok ? node.then : node.else
    if (!branch) return { ok: cond.ok, condition: cond }
    const branchResult = evaluateNode(branch, factorMap)
    return { ok: branchResult.ok, condition: cond, branch: branchResult }
  }

  const factorId = String(node.factor_id || node.factorId || "").trim()
  const factor = factorMap.get(factorId)
  const left = extractFactorFieldValue(factor, node.left)
  const right = node.right
  return {
    ok: compareValue(op, left, right),
    left,
    right,
    op,
    factor_id: factorId || null,
  }
}

router.post("/ingest/manual", (req, res) => {
  const item = req.body?.factor && typeof req.body.factor === "object" ? req.body.factor : req.body
  if (!item || typeof item !== "object") {
    res.status(400).json({ error: "factor_required" })
    return
  }
  const result = runIngest([item], "manual", String(item.source || "manual"), req)
  res.json({
    ok: true,
    mode: "manual",
    ...result,
  })
})

router.post("/ingest/api", (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : []
  const sourceSystem = String(req.body?.sourceSystem || req.body?.source || "external_api").trim().slice(0, 80) || "external_api"
  if (!items.length) {
    res.status(400).json({ error: "items_required" })
    return
  }
  const result = runIngest(items.slice(0, 2000), "api", sourceSystem, req)
  res.json({
    ok: true,
    mode: "api",
    sourceSystem,
    ...result,
  })
})

router.post("/ingest/auto", (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : []
  const sourceName = String(req.body?.source || req.body?.channel || "auto_capture").trim().slice(0, 80) || "auto_capture"
  if (!items.length) {
    res.status(400).json({ error: "items_required" })
    return
  }
  const result = runIngest(items.slice(0, 3000), "auto", sourceName, req)
  res.json({
    ok: true,
    mode: "auto",
    source: sourceName,
    ...result,
  })
})

router.post("/ingest/batch", (req, res) => {
  const fileType = String(req.body?.fileType || "").trim().toLowerCase()
  const csvText = String(req.body?.csv || req.body?.csvText || "").trim()
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null

  let items = []
  let warning = null
  if (rows && rows.length) {
    items = rows
  } else if (csvText) {
    items = csvToObjects(csvText, 10000)
  } else if (fileType === "excel" || fileType === "xlsx") {
    warning = "excel_not_supported_directly_use_csv_payload"
  }

  if (!items.length) {
    res.status(400).json({ error: "batch_items_required", warning })
    return
  }
  const sourceName = String(req.body?.source || "batch_import").trim().slice(0, 80) || "batch_import"
  const result = runIngest(items, "batch", sourceName, req)
  res.json({
    ok: true,
    mode: "batch",
    source: sourceName,
    warning,
    ...result,
  })
})

router.get("/meta/attributes", (req, res) => {
  const limit = clampInt(req.query.limit, 1, 5000, 1200)
  const rows = db.prepare(`
    SELECT dynamic_attrs_json
    FROM factor_records
    ORDER BY updated_at DESC
    LIMIT ?
  `).all(limit)
  const counter = new Map()
  for (const row of rows) {
    const attrs = parseJsonSafe(row.dynamic_attrs_json, {})
    if (!attrs || typeof attrs !== "object") continue
    for (const key of Object.keys(attrs)) {
      const k = String(key || "").trim()
      if (!k) continue
      counter.set(k, (counter.get(k) || 0) + 1)
    }
  }
  const items = Array.from(counter.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
  res.json({ ok: true, items })
})

function queryFactors(req) {
  const limit = clampInt(req.query.limit, 1, 500, 80)
  const offset = clampInt(req.query.offset, 0, 200000, 0)
  const factorId = String(req.query.factor_id || req.query.id || "").trim()
  const name = String(req.query.name || "").trim()
  const type = toType(req.query.type || "")
  const belong = String(req.query.belong || req.query.subject || "").trim()
  const event = String(req.query.event || "").trim()
  const source = String(req.query.source || "").trim()
  const status = String(req.query.status || "").trim()
  const tag = String(req.query.tag || req.query.tags || "").trim()
  const q = String(req.query.q || req.query.keyword || "").trim()
  const visibility = normalizeVisibility(req.query.visibility, "")
  const relationKeyword = String(req.query.related_to || req.query.relation || "").trim()

  const userId = String(req.headers["x-user-id"] || req.query.user_id || "").trim()
  const teamId = String(req.headers["x-team-id"] || req.query.team_id || "").trim()

  const where = []
  const params = []
  where.push("(visibility = 'public' OR owner_id = ? OR (visibility = 'team' AND team_id = ?))")
  params.push(userId)
  params.push(teamId)
  if (factorId) { where.push("factor_id = ?"); params.push(factorId) }
  if (name) { where.push("name LIKE ?"); params.push(`%${name}%`) }
  if (type) { where.push("type = ?"); params.push(type) }
  if (belong) { where.push("belong LIKE ?"); params.push(`%${belong}%`) }
  if (event) { where.push("event LIKE ?"); params.push(`%${event}%`) }
  if (source) { where.push("source LIKE ?"); params.push(`%${source}%`) }
  if (status) { where.push("status = ?"); params.push(status) }
  if (visibility) { where.push("visibility = ?"); params.push(visibility) }
  if (q) {
    where.push("(name LIKE ? OR event LIKE ? OR belong LIKE ? OR source LIKE ?)")
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
  }
  if (tag) {
    where.push("tags_json LIKE ?")
    params.push(`%${tag}%`)
  }
  if (relationKeyword) {
    where.push("relevance_json LIKE ?")
    params.push(`%${relationKeyword}%`)
  }
  const sql = `
    SELECT *
    FROM factor_records
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY updated_at DESC
    LIMIT ?
    OFFSET ?
  `
  params.push(limit)
  params.push(offset)
  const rows = db.prepare(sql).all(...params)
  return rows.map((row) => toFactorResponseRow(row)).filter(Boolean)
}

function filterByDynamicAttr(items, req) {
  const attrKey = String(req.query.attr_key || "").trim()
  if (!attrKey) return items
  const attrOp = String(req.query.attr_op || "eq").trim().toLowerCase()
  const attrValue = req.query.attr_value
  if (attrValue === undefined || attrValue === null || attrValue === "") return items
  const numValue = Number(attrValue)
  return items.filter((item) => {
    const dynamic = item.dynamic && typeof item.dynamic === "object" ? item.dynamic : {}
    const v = dynamic[attrKey]
    if (attrOp === "contains") return String(v || "").toLowerCase().includes(String(attrValue || "").toLowerCase())
    if (attrOp === "eq") return String(v) === String(attrValue)
    if (["gt", "gte", "lt", "lte"].includes(attrOp)) {
      const n = Number(v)
      if (!Number.isFinite(n) || !Number.isFinite(numValue)) return false
      if (attrOp === "gt") return n > numValue
      if (attrOp === "gte") return n >= numValue
      if (attrOp === "lt") return n < numValue
      return n <= numValue
    }
    return false
  })
}

router.get("/search", (req, res) => {
  let items = queryFactors(req)
  items = filterByDynamicAttr(items, req)
  res.json({
    ok: true,
    total: items.length,
    items,
  })
})

router.get("/unified", (req, res) => {
  let items = queryFactors(req)
  items = filterByDynamicAttr(items, req)
  res.json({
    ok: true,
    total: items.length,
    items,
    meta: {
      unifiedCall: true,
      modules: ["frontend", "strategy", "market", "risk", "causal", "dashboard", "third_party"],
    },
  })
})

router.get("/", (req, res) => {
  let items = queryFactors(req)
  items = filterByDynamicAttr(items, req)
  res.json({
    ok: true,
    total: items.length,
    items,
  })
})

router.post("/:factorId/relations/auto", (req, res) => {
  const factorId = String(req.params.factorId || "").trim()
  const factor = selectFactorByIdStmt.get(factorId)
  if (!factor) {
    res.status(404).json({ error: "factor_not_found" })
    return
  }
  if (!ensureReadable(factor, req, res)) return

  const current = toFactorResponseRow(factor)
  const keywords = Array.isArray(req.body?.keywords) && req.body.keywords.length
    ? req.body.keywords.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 24)
    : extractKeywords(`${current.name} ${current.event} ${current.belong} ${(current.tags || []).join(" ")}`, 16)

  const pool = listAllFactorsForAutoLinkStmt.all(clampInt(req.body?.pool_limit, 10, 5000, 1200))
  const created = []
  for (const row of pool) {
    const targetId = String(row.factor_id || "")
    if (!targetId || targetId === factorId) continue
    const hay = `${String(row.name || "")} ${(parseJsonSafe(row.tags_json, []) || []).join(" ")}`
    let hit = null
    for (const keyword of keywords) {
      if (keyword && hay.toLowerCase().includes(keyword.toLowerCase())) {
        hit = keyword
        break
      }
    }
    if (!hit) continue
    const rid = `rel_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`
    insertFactorRelationStmt.run(
      rid,
      factorId,
      "factor",
      targetId,
      "keyword_match",
      "auto",
      0.65,
      JSON.stringify({ keyword: hit }),
      Date.now(),
    )
    created.push({ relation_id: rid, target_id: targetId, keyword: hit })
    if (created.length >= 120) break
  }

  res.json({
    ok: true,
    factor_id: factorId,
    keywords,
    created: created.length,
    items: created,
  })
})

router.post("/:factorId/relations", (req, res) => {
  const factorId = String(req.params.factorId || "").trim()
  const row = selectFactorByIdStmt.get(factorId)
  if (!row) {
    res.status(404).json({ error: "factor_not_found" })
    return
  }
  if (!ensureReadable(row, req, res)) return

  const targetType = String(req.body?.target_type || req.body?.targetType || "").trim().slice(0, 40)
  const targetId = String(req.body?.target_id || req.body?.targetId || "").trim().slice(0, 120)
  const relationType = String(req.body?.relation_type || req.body?.relationType || "manual_link").trim().slice(0, 60) || "manual_link"
  const matchType = String(req.body?.match_type || req.body?.matchType || "manual").trim().slice(0, 20) || "manual"
  const weight = Number(req.body?.weight)
  if (!targetType || !targetId) {
    res.status(400).json({ error: "target_required" })
    return
  }
  const relationId = `rel_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`
  insertFactorRelationStmt.run(
    relationId,
    factorId,
    targetType,
    targetId,
    relationType,
    matchType,
    Number.isFinite(weight) ? Math.max(0, Math.min(1, weight)) : 0.8,
    JSON.stringify(req.body?.metadata && typeof req.body.metadata === "object" ? req.body.metadata : {}),
    Date.now(),
  )
  res.json({
    ok: true,
    relation_id: relationId,
    factor_id: factorId,
  })
})

router.get("/:factorId/relations", (req, res) => {
  const factorId = String(req.params.factorId || "").trim()
  const row = selectFactorByIdStmt.get(factorId)
  if (!row) {
    res.status(404).json({ error: "factor_not_found" })
    return
  }
  if (!ensureReadable(row, req, res)) return
  const limit = clampInt(req.query.limit, 1, 500, 120)
  const items = listFactorRelationsStmt.all(factorId, limit).map((x) => ({
    id: x.id,
    factor_id: x.factor_id,
    target_type: x.target_type,
    target_id: x.target_id,
    relation_type: x.relation_type,
    match_type: x.match_type,
    weight: Number(x.weight) || 0,
    metadata: parseJsonSafe(x.metadata_json, {}),
    created_at: Number(x.created_at) || 0,
  }))
  res.json({ ok: true, items })
})

router.post("/logic", (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {}
  const id = String(body.id || "").trim() || `logic_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`
  const name = String(body.name || "未命名逻辑").trim().slice(0, 120) || "未命名逻辑"
  const expression = body.expression && typeof body.expression === "object" ? body.expression : null
  if (!expression) {
    res.status(400).json({ error: "expression_required" })
    return
  }
  const description = String(body.description || "").trim().slice(0, 240) || null
  const visibility = normalizeVisibility(body.visibility, "private")
  const ownerId = String(req.headers["x-user-id"] || body.owner_id || "system").trim().slice(0, 64) || "system"
  const teamId = String(req.headers["x-team-id"] || body.team_id || "").trim().slice(0, 64) || null

  const exists = selectFactorLogicStmt.get(id)
  const now = Date.now()
  if (!exists) {
    insertFactorLogicStmt.run(id, name, JSON.stringify(expression), description, visibility, ownerId, teamId, 1, now, now)
    insertFactorLogicVersionStmt.run(`flv_${randomBytes(6).toString("hex")}`, id, 1, JSON.stringify({ id, name, expression, description, visibility }), ownerId, "create", now)
    res.json({ ok: true, created: true, id, version: 1 })
    return
  }
  const nextVersion = (Number(exists.version) || 1) + 1
  updateFactorLogicStmt.run(name, JSON.stringify(expression), description, visibility, ownerId, teamId, nextVersion, now, id)
  insertFactorLogicVersionStmt.run(`flv_${randomBytes(6).toString("hex")}`, id, nextVersion, JSON.stringify({ id, name, expression, description, visibility }), ownerId, "update", now)
  res.json({ ok: true, created: false, id, version: nextVersion })
})

router.get("/logic", (req, res) => {
  const limit = clampInt(req.query.limit, 1, 500, 120)
  const userId = String(req.headers["x-user-id"] || req.query.user_id || "")
  const teamId = String(req.headers["x-team-id"] || req.query.team_id || "")
  const items = listFactorLogicStmt.all(limit).filter((x) => {
    const vis = normalizeVisibility(x.visibility, "private")
    if (vis === "public") return true
    if (vis === "private") return String(x.owner_id || "") === userId
    return String(x.team_id || "") === teamId
  })
  res.json({ ok: true, items })
})

router.get("/logic/:logicId", (req, res) => {
  const logicId = String(req.params.logicId || "").trim()
  const row = selectFactorLogicStmt.get(logicId)
  if (!row) {
    res.status(404).json({ error: "logic_not_found" })
    return
  }
  const vis = normalizeVisibility(row.visibility, "private")
  const userId = String(req.headers["x-user-id"] || req.query.user_id || "")
  const teamId = String(req.headers["x-team-id"] || req.query.team_id || "")
  const allowed = vis === "public" || (vis === "private" && String(row.owner_id || "") === userId) || (vis === "team" && String(row.team_id || "") === teamId)
  if (!allowed) {
    res.status(403).json({ error: "forbidden" })
    return
  }
  res.json({
    ok: true,
    item: {
      id: row.id,
      name: row.name,
      expression: parseJsonSafe(row.expression_json, {}),
      description: row.description || "",
      visibility: row.visibility,
      owner_id: row.owner_id || null,
      team_id: row.team_id || null,
      version: Number(row.version) || 1,
      created_at: Number(row.created_at) || 0,
      updated_at: Number(row.updated_at) || 0,
    },
  })
})

router.post("/logic/:logicId/evaluate", (req, res) => {
  const logicId = String(req.params.logicId || "").trim()
  const row = selectFactorLogicStmt.get(logicId)
  if (!row) {
    res.status(404).json({ error: "logic_not_found" })
    return
  }
  const expression = parseJsonSafe(row.expression_json, null)
  if (!expression || typeof expression !== "object") {
    res.status(400).json({ error: "invalid_logic_expression" })
    return
  }
  const factorIds = Array.isArray(req.body?.factor_ids)
    ? req.body.factor_ids.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 300)
    : []
  const factorMap = new Map()
  for (const id of factorIds) {
    const f = selectFactorByIdStmt.get(id)
    if (!f) continue
    factorMap.set(id, toFactorResponseRow(f))
  }
  const result = evaluateNode(expression, factorMap)
  res.json({
    ok: true,
    logic_id: logicId,
    input_count: factorIds.length,
    matched_count: factorMap.size,
    result,
  })
})

router.get("/:factorId/history", (req, res) => {
  const factorId = String(req.params.factorId || "").trim()
  const row = selectFactorByIdStmt.get(factorId)
  if (!row) {
    res.status(404).json({ error: "factor_not_found" })
    return
  }
  if (!ensureReadable(row, req, res)) return
  const limit = clampInt(req.query.limit, 1, 400, 120)
  const items = listFactorVersionsStmt.all(factorId, limit).map((x) => ({
    id: x.id,
    factor_id: x.factor_id,
    version: Number(x.version) || 1,
    snapshot: parseJsonSafe(x.snapshot_json, {}),
    changed_by: x.changed_by || null,
    change_reason: x.change_reason || null,
    created_at: Number(x.created_at) || 0,
  }))
  res.json({ ok: true, items })
})

router.patch("/:factorId", (req, res) => {
  const factorId = String(req.params.factorId || "").trim()
  const row = selectFactorByIdStmt.get(factorId)
  if (!row) {
    res.status(404).json({ error: "factor_not_found" })
    return
  }
  if (!ensureReadable(row, req, res)) return

  const current = toFactorResponseRow(row)
  const body = req.body && typeof req.body === "object" ? req.body : {}
  const merged = {
    factor_id: factorId,
    name: body.name !== undefined ? String(body.name || "").trim().slice(0, 160) || current.name : current.name,
    type: body.type !== undefined ? (toType(body.type) || current.type) : current.type,
    belong: body.belong !== undefined ? String(body.belong || "").trim().slice(0, 64) || current.belong : current.belong,
    event: body.event !== undefined ? String(body.event || "").trim().slice(0, 120) : current.event,
    time: body.time !== undefined ? (parseTimeMs(body.time) || current.time) : current.time,
    source: body.source !== undefined ? String(body.source || "").trim().slice(0, 120) : current.source,
    value: body.value !== undefined ? body.value : current.value,
    status: body.status !== undefined ? String(body.status || "").trim().slice(0, 40) : current.status,
    tags: body.tags !== undefined ? splitTags(body.tags) : current.tags,
    relevance: body.relevance !== undefined
      ? (Array.isArray(body.relevance) ? body.relevance.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 64) : current.relevance)
      : current.relevance,
    dynamic: body.dynamic !== undefined ? normalizeDynamicAttrs(body.dynamic) : current.dynamic,
    raw_input: body.raw_input !== undefined ? (body.raw_input && typeof body.raw_input === "object" ? body.raw_input : {}) : current.raw_input,
    auto_abstract: body.auto_abstract !== undefined ? (body.auto_abstract && typeof body.auto_abstract === "object" ? body.auto_abstract : current.auto_abstract) : current.auto_abstract,
    visibility: body.visibility !== undefined ? normalizeVisibility(body.visibility, current.visibility) : current.visibility,
    owner_id: body.owner_id !== undefined ? String(body.owner_id || "").trim().slice(0, 64) || current.owner_id : current.owner_id,
    team_id: body.team_id !== undefined ? String(body.team_id || "").trim().slice(0, 64) || null : current.team_id,
  }

  const record = {
    factor_id: merged.factor_id,
    name: merged.name,
    type: merged.type,
    belong: merged.belong,
    event: merged.event,
    time: merged.time,
    source: merged.source,
    value: typeof merged.value === "string" ? merged.value : JSON.stringify(merged.value),
    status: merged.status,
    tags_json: JSON.stringify(merged.tags || []),
    relevance_json: JSON.stringify(merged.relevance || []),
    dynamic_attrs_json: JSON.stringify(merged.dynamic || {}),
    raw_input_json: JSON.stringify(merged.raw_input || {}),
    auto_abstract_json: JSON.stringify(merged.auto_abstract || {}),
    visibility: merged.visibility,
    owner_id: merged.owner_id,
    team_id: merged.team_id,
  }
  const updatedBy = String(req.headers["x-user-id"] || "system")
  const reason = String(body.change_reason || "manual_patch").slice(0, 80)
  const saved = saveFactorRecord(record, updatedBy, reason)
  const fresh = selectFactorByIdStmt.get(factorId)
  res.json({
    ok: true,
    updated: true,
    factor_id: factorId,
    version: saved.version,
    item: toFactorResponseRow(fresh),
  })
})

router.get("/:factorId", (req, res) => {
  const factorId = String(req.params.factorId || "").trim()
  const row = selectFactorByIdStmt.get(factorId)
  if (!row) {
    res.status(404).json({ error: "factor_not_found" })
    return
  }
  if (!ensureReadable(row, req, res)) return
  const relations = listFactorRelationsStmt.all(factorId, 200).map((x) => ({
    id: x.id,
    target_type: x.target_type,
    target_id: x.target_id,
    relation_type: x.relation_type,
    match_type: x.match_type,
    weight: Number(x.weight) || 0,
    metadata: parseJsonSafe(x.metadata_json, {}),
  }))
  res.json({
    ok: true,
    item: toFactorResponseRow(row),
    relations,
  })
})

export default router
