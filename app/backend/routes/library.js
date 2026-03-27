import express from "express"
import path from "node:path"
import fs from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { randomBytes, createHash } from "node:crypto"
import db from "../db.js"

const router = express.Router()

function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(String(v ?? ""), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function getDataDir() {
  const here = path.dirname(fileURLToPath(import.meta.url))
  return path.resolve(here, "..", "..", ".finscope_data")
}

function inferType(mime) {
  const m = String(mime || "").toLowerCase()
  if (m.startsWith("image/")) return "image"
  if (m.startsWith("audio/")) return "audio"
  if (m.startsWith("video/")) return "video"
  return "file"
}

function parseJsonSafe(value, fallback = null) {
  if (!value) return fallback
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function normalizeIdArray(input, max = 50) {
  const list = Array.isArray(input) ? input : []
  const out = []
  for (let i = 0; i < list.length && out.length < max; i++) {
    const value = String(list[i] || "").trim()
    if (!value) continue
    out.push(value)
  }
  return out
}

function extFromMime(mime) {
  const m = String(mime || "").toLowerCase()
  if (m === "image/png") return ".png"
  if (m === "image/jpeg") return ".jpg"
  if (m === "image/webp") return ".webp"
  if (m === "image/gif") return ".gif"
  if (m === "audio/mpeg") return ".mp3"
  if (m === "audio/wav") return ".wav"
  if (m === "audio/webm") return ".webm"
  if (m === "video/mp4") return ".mp4"
  if (m === "video/webm") return ".webm"
  if (m === "application/pdf") return ".pdf"
  return ""
}

async function ensureEvidenceDir() {
  const dir = path.join(getDataDir(), "evidence")
  await fs.mkdir(dir, { recursive: true })
  return dir
}

async function removeEvidenceFile(filePath) {
  if (!filePath) return
  try {
    await fs.unlink(filePath)
  } catch {}
}

router.post("/evidence", async (req, res) => {
  const kind = String(req.body?.type || "").trim().toLowerCase()
  const title = String(req.body?.title || "").trim().slice(0, 200)
  const url = String(req.body?.url || "").trim().slice(0, 4000)
  const text = String(req.body?.text || "").trim().slice(0, 200000)
  const mime = String(req.body?.mime || "").trim().toLowerCase().slice(0, 200)
  const fileName = String(req.body?.fileName || "").trim().slice(0, 200)
  const dataBase64 = String(req.body?.dataBase64 || "").trim()
  const metadata = req.body?.metadata && typeof req.body.metadata === "object" ? req.body.metadata : null

  if (!kind && !url && !text && !dataBase64 && !metadata) {
    res.status(400).json({ error: "empty_evidence" })
    return
  }

  const now = Date.now()
  const id = `ev_${now}_${randomBytes(8).toString("hex")}`

  let finalType = kind || "text"
  let filePath = null
  let sizeBytes = null
  let sha256 = null
  const metadataJson = metadata ? JSON.stringify(metadata) : null

  if (dataBase64) {
    const buf = Buffer.from(dataBase64, "base64")
    if (buf.length > 25 * 1024 * 1024) {
      res.status(413).json({ error: "file_too_large" })
      return
    }
    sha256 = createHash("sha256").update(buf).digest("hex")
    const dir = await ensureEvidenceDir()
    const ext = extFromMime(mime) || path.extname(fileName || "") || ""
    const safeExt = ext && ext.length <= 10 ? ext : ""
    const outName = `${id}${safeExt}`
    const outPath = path.join(dir, outName)
    await fs.writeFile(outPath, buf)
    filePath = outPath
    sizeBytes = buf.length
    finalType = kind || inferType(mime)
  } else {
    const raw = JSON.stringify({ title, url, text, metadata })
    sha256 = createHash("sha256").update(raw).digest("hex")
    finalType = kind || (url ? "link" : "text")
  }

  db.prepare(`
    INSERT INTO evidence_items (id, type, title, url, text, mime, file_path, size_bytes, sha256, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    finalType,
    title || null,
    url || null,
    text || null,
    mime || null,
    filePath,
    sizeBytes,
    sha256,
    metadataJson,
    now
  )

  res.json({ ok: true, id })
})

router.get("/evidence", (req, res) => {
  const limit = clampInt(req.query.limit, 1, 200, 50)
  const q = String(req.query.q || "").trim().toLowerCase()
  const type = String(req.query.type || "").trim().toLowerCase()
  const metadata_q = String(req.query.metadata_q || "").trim().toLowerCase()

  let rows = []
  if (q || type || metadata_q) {
    const where = []
    const params = []
    if (type) {
      where.push("type = ?")
      params.push(type)
    }
    if (q) {
      where.push("(LOWER(COALESCE(title,'')) LIKE ? OR LOWER(COALESCE(url,'')) LIKE ? OR LOWER(COALESCE(text,'')) LIKE ?)")
      params.push(`%${q}%`, `%${q}%`, `%${q}%`)
    }
    if (metadata_q) {
      where.push("LOWER(COALESCE(metadata_json,'')) LIKE ?")
      params.push(`%${metadata_q}%`)
    }
    const sql = `
      SELECT id, type, title, url, mime, size_bytes, created_at, metadata_json
      FROM evidence_items
      WHERE ${where.join(" AND ")}
      ORDER BY created_at DESC
      LIMIT ?
    `
    rows = db.prepare(sql).all(...params, limit)
  } else {
    rows = db.prepare(`
      SELECT id, type, title, url, mime, size_bytes, created_at, metadata_json
      FROM evidence_items
      ORDER BY created_at DESC
      LIMIT ?
    `).all(limit)
  }

  const total = (() => {
    try {
      const row = db.prepare("SELECT COUNT(1) AS c FROM evidence_items").get()
      return row && Number.isFinite(Number(row.c)) ? Number(row.c) : 0
    } catch {
      return 0
    }
  })()

  res.json({
    total,
    items: (() => {
      const out = new Array(rows.length)
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        out[i] = {
          ...row,
          metadata: parseJsonSafe(row.metadata_json, null),
          metadata_json: undefined,
        }
      }
      return out
    })(),
  })
})

router.get("/evidence/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const row = db.prepare(`
    SELECT id, type, title, url, text, mime, file_path, size_bytes, sha256, metadata_json, created_at
    FROM evidence_items
    WHERE id = ?
  `).get(id)
  if (!row) {
    res.status(404).json({ error: "not_found" })
    return
  }
  res.json({
    item: {
      ...row,
      has_file: Boolean(row.file_path),
      metadata: parseJsonSafe(row.metadata_json, null),
      metadata_json: undefined,
      file_path: undefined,
    }
  })
})

router.get("/evidence/:id/file", async (req, res) => {
  const id = String(req.params.id || "").trim()
  const row = db.prepare(`
    SELECT file_path, mime
    FROM evidence_items
    WHERE id = ?
  `).get(id)
  if (!row || !row.file_path) {
    res.status(404).json({ error: "not_found" })
    return
  }
  try {
    const buf = await fs.readFile(row.file_path)
    if (row.mime) res.setHeader("content-type", row.mime)
    res.send(buf)
  } catch {
    res.status(404).json({ error: "not_found" })
  }
})

router.put("/evidence/:id", async (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const existing = db.prepare(`
    SELECT id, type, title, url, text, mime, file_path, size_bytes, sha256, metadata_json
    FROM evidence_items
    WHERE id = ?
  `).get(id)
  if (!existing) {
    res.status(404).json({ error: "not_found" })
    return
  }

  const nextTitle = req.body?.title !== undefined ? String(req.body.title || "").trim().slice(0, 200) : existing.title
  const nextUrl = req.body?.url !== undefined ? String(req.body.url || "").trim().slice(0, 4000) : existing.url
  const nextText = req.body?.text !== undefined ? String(req.body.text || "").trim().slice(0, 200000) : existing.text
  const nextMetadata = req.body?.metadata !== undefined
    ? (req.body.metadata && typeof req.body.metadata === "object" ? req.body.metadata : null)
    : parseJsonSafe(existing.metadata_json, null)
  const metadataJson = nextMetadata ? JSON.stringify(nextMetadata) : null
  const sha256 = createHash("sha256").update(JSON.stringify({
    title: nextTitle || null,
    url: nextUrl || null,
    text: nextText || null,
    metadata: nextMetadata,
  })).digest("hex")

  db.prepare(`
    UPDATE evidence_items
    SET title = ?, url = ?, text = ?, metadata_json = ?, sha256 = ?
    WHERE id = ?
  `).run(nextTitle || null, nextUrl || null, nextText || null, metadataJson, sha256, id)

  res.json({ ok: true, id })
})

router.delete("/evidence/:id", async (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const row = db.prepare("SELECT file_path FROM evidence_items WHERE id = ?").get(id)
  if (!row) {
    res.status(404).json({ error: "not_found" })
    return
  }
  db.prepare("DELETE FROM evidence_items WHERE id = ?").run(id)
  await removeEvidenceFile(row.file_path)
  res.json({ ok: true, id })
})

router.post("/indicators", (req, res) => {
  const name = String(req.body?.name || "").trim()
  const category = String(req.body?.category || "").trim()
  const description = String(req.body?.description || "").trim()
  const params = req.body?.params && typeof req.body.params === "object" ? req.body.params : null
  if (!name) {
    res.status(400).json({ error: "name_required" })
    return
  }
  const now = Date.now()
  const id = `ind_${now}_${randomBytes(6).toString("hex")}`
  const paramsJson = params ? JSON.stringify(params) : null
  try {
    db.prepare(`
      INSERT INTO indicator_defs (id, name, category, params_json, description, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, name, category || null, paramsJson, description || null, now)
    res.json({ ok: true, id })
  } catch {
    res.status(409).json({ error: "duplicate_name" })
  }
})

router.get("/indicators", (req, res) => {
  const limit = clampInt(req.query.limit, 1, 500, 200)
  const q = String(req.query.q || "").trim().toLowerCase()
  const category = String(req.query.category || "").trim()
  const where = []
  const params = []
  if (category) {
    where.push("category = ?")
    params.push(category)
  }
  if (q) {
    where.push("(LOWER(name) LIKE ? OR LOWER(COALESCE(description,'')) LIKE ?)")
    params.push(`%${q}%`, `%${q}%`)
  }
  const sql = `
    SELECT id, name, category, description, params_json, created_at
    FROM indicator_defs
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY created_at DESC
    LIMIT ?
  `
  const rows = db.prepare(sql).all(...params, limit)
  const countSql = `
    SELECT COUNT(1) AS c
    FROM indicator_defs
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
  `
  const totalRow = db.prepare(countSql).get(...params)
  res.json({
    total: totalRow && Number.isFinite(Number(totalRow.c)) ? Number(totalRow.c) : rows.length,
    items: (() => {
      const out = new Array(rows.length)
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        out[i] = {
          ...row,
          params: parseJsonSafe(row.params_json),
          params_json: undefined,
        }
      }
      return out
    })(),
  })
})

router.get("/indicators/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const row = db.prepare(`
    SELECT id, name, category, description, params_json, created_at
    FROM indicator_defs
    WHERE id = ?
  `).get(id)
  if (!row) {
    res.status(404).json({ error: "not_found" })
    return
  }
  res.json({
    item: {
      ...row,
      params: parseJsonSafe(row.params_json),
      params_json: undefined,
    }
  })
})

router.put("/indicators/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  const existing = db.prepare("SELECT id, name, category, description, params_json FROM indicator_defs WHERE id = ?").get(id)
  if (!existing) {
    res.status(404).json({ error: "not_found" })
    return
  }
  const name = req.body?.name !== undefined ? String(req.body.name || "").trim() : existing.name
  const category = req.body?.category !== undefined ? String(req.body.category || "").trim() : existing.category
  const description = req.body?.description !== undefined ? String(req.body.description || "").trim() : existing.description
  const params = req.body?.params !== undefined
    ? (req.body.params && typeof req.body.params === "object" ? req.body.params : null)
    : parseJsonSafe(existing.params_json, null)
  if (!name) {
    res.status(400).json({ error: "name_required" })
    return
  }
  try {
    db.prepare(`
      UPDATE indicator_defs
      SET name = ?, category = ?, description = ?, params_json = ?
      WHERE id = ?
    `).run(name, category || null, description || null, params ? JSON.stringify(params) : null, id)
    res.json({ ok: true, id })
  } catch {
    res.status(409).json({ error: "duplicate_name" })
  }
})

router.delete("/indicators/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const info = db.prepare("DELETE FROM indicator_defs WHERE id = ?").run(id)
  if (!info.changes) {
    res.status(404).json({ error: "not_found" })
    return
  }
  res.json({ ok: true, id })
})

router.post("/causal-hypotheses", (req, res) => {
  const cause = String(req.body?.cause || "").trim()
  const logic = String(req.body?.logic || "").trim()
  const effect = String(req.body?.effect || "").trim()
  const evidenceIds = normalizeIdArray(req.body?.evidenceIds, 50)
  const confidence = Number(req.body?.confidence)
  if (!cause || !logic || !effect) {
    res.status(400).json({ error: "fields_required" })
    return
  }
  const now = Date.now()
  const id = `ch_${now}_${randomBytes(6).toString("hex")}`
  db.prepare(`
    INSERT INTO causal_hypotheses (id, cause, logic, effect, evidence_ids_json, confidence, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, cause, logic, effect, JSON.stringify(evidenceIds), Number.isFinite(confidence) ? confidence : null, now)
  res.json({ ok: true, id })
})

router.get("/causal-hypotheses", (req, res) => {
  const limit = clampInt(req.query.limit, 1, 200, 50)
  const q = String(req.query.q || "").trim().toLowerCase()
  const where = []
  const params = []
  if (q) {
    where.push("(LOWER(cause) LIKE ? OR LOWER(effect) LIKE ? OR LOWER(logic) LIKE ?)")
    params.push(`%${q}%`, `%${q}%`, `%${q}%`)
  }
  const sql = `
    SELECT id, cause, logic, effect, evidence_ids_json, confidence, created_at
    FROM causal_hypotheses
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY created_at DESC
    LIMIT ?
  `
  const rows = db.prepare(sql).all(...params, limit)
  const countSql = `
    SELECT COUNT(1) AS c
    FROM causal_hypotheses
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
  `
  const totalRow = db.prepare(countSql).get(...params)
  res.json({
    total: totalRow && Number.isFinite(Number(totalRow.c)) ? Number(totalRow.c) : rows.length,
    items: (() => {
      const out = new Array(rows.length)
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        out[i] = {
          ...row,
          evidence_ids: parseJsonSafe(row.evidence_ids_json, []),
          evidence_ids_json: undefined,
        }
      }
      return out
    })(),
  })
})

router.get("/causal-hypotheses/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const row = db.prepare(`
    SELECT id, cause, logic, effect, evidence_ids_json, confidence, created_at
    FROM causal_hypotheses
    WHERE id = ?
  `).get(id)
  if (!row) {
    res.status(404).json({ error: "not_found" })
    return
  }
  res.json({
    item: {
      ...row,
      evidence_ids: parseJsonSafe(row.evidence_ids_json, []),
      evidence_ids_json: undefined,
    }
  })
})

router.put("/causal-hypotheses/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  const existing = db.prepare(`
    SELECT id, cause, logic, effect, evidence_ids_json, confidence
    FROM causal_hypotheses
    WHERE id = ?
  `).get(id)
  if (!existing) {
    res.status(404).json({ error: "not_found" })
    return
  }
  const cause = req.body?.cause !== undefined ? String(req.body.cause || "").trim() : existing.cause
  const logic = req.body?.logic !== undefined ? String(req.body.logic || "").trim() : existing.logic
  const effect = req.body?.effect !== undefined ? String(req.body.effect || "").trim() : existing.effect
  const evidenceIds = req.body?.evidenceIds !== undefined
    ? normalizeIdArray(req.body.evidenceIds, 50)
    : parseJsonSafe(existing.evidence_ids_json, [])
  const confidence = req.body?.confidence !== undefined ? Number(req.body.confidence) : Number(existing.confidence)
  if (!cause || !logic || !effect) {
    res.status(400).json({ error: "fields_required" })
    return
  }
  db.prepare(`
    UPDATE causal_hypotheses
    SET cause = ?, logic = ?, effect = ?, evidence_ids_json = ?, confidence = ?
    WHERE id = ?
  `).run(cause, logic, effect, JSON.stringify(evidenceIds), Number.isFinite(confidence) ? confidence : null, id)
  res.json({ ok: true, id })
})

router.delete("/causal-hypotheses/:id", (req, res) => {
  const id = String(req.params.id || "").trim()
  if (!id) {
    res.status(400).json({ error: "id_required" })
    return
  }
  const info = db.prepare("DELETE FROM causal_hypotheses WHERE id = ?").run(id)
  if (!info.changes) {
    res.status(404).json({ error: "not_found" })
    return
  }
  res.json({ ok: true, id })
})

export default router
