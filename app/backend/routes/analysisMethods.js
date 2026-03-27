import express from 'express';
import db from '../db.js';
import { randomUUID } from 'crypto';
import { ensureDefaultAnalysisMethods, listAnalysisMethods, causalOptionCatalog } from "../services/causalCatalog.js"

const router = express.Router();

function normalizeStringArray(input) {
  const arr = Array.isArray(input) ? input : []
  const out = []
  for (let i = 0; i < arr.length && out.length < 50; i++) {
    const value = String(arr[i] || "").trim()
    if (!value) continue
    out.push(value)
  }
  return out
}

// POST /analysis-methods - Add a new analysis method
router.post('/', (req, res) => {
  try {
    const name = String(req.body?.name || "").trim().slice(0, 120);
    const category = String(req.body?.category || "").trim().slice(0, 60);
    const description = String(req.body?.description || "").trim().slice(0, 1000);
    const steps = normalizeStringArray(req.body?.steps);
    const applicableScenarios = normalizeStringArray(req.body?.applicable_scenarios);
    const purpose = normalizeStringArray(req.body?.purpose);

    if (!name || !category || !description || steps.length === 0 || applicableScenarios.length === 0 || purpose.length === 0) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const id = randomUUID();
    const now = Date.now();
    const stepsJson = JSON.stringify(steps);
    const applicableScenariosJson = JSON.stringify(applicableScenarios);
    const purposeJson = JSON.stringify(purpose);

    db.prepare(`
      INSERT INTO analysis_methods (id, name, category, description, steps_json, applicable_scenarios_json, purpose_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET
        category = excluded.category,
        description = excluded.description,
        steps_json = excluded.steps_json,
        applicable_scenarios_json = excluded.applicable_scenarios_json,
        purpose_json = excluded.purpose_json
    `).run(id, name, category, description, stepsJson, applicableScenariosJson, purposeJson, now);

    res.status(201).json({ id, name, category, description, steps, applicable_scenarios: applicableScenarios, purpose, created_at: now });
  } catch (error) {
    console.error('Error adding analysis method:', error.message, error.stack);
    res.status(500).json({ error: 'Failed to add analysis method', details: error.message });
  }
});

// GET /analysis-methods - Get all analysis methods, with optional filtering by category or name
router.get('/', (req, res) => {
  try {
    ensureDefaultAnalysisMethods()
    const { category, name_q } = req.query;
    let methods = listAnalysisMethods()
    if (category) methods = methods.filter((item) => item.category === category)
    if (name_q) {
      const q = String(name_q).toLowerCase()
      methods = methods.filter((item) => String(item.name).toLowerCase().includes(q))
    }

    res.json({ methods, catalog: causalOptionCatalog });
  } catch (error) {
    console.error('Error fetching analysis methods:', error);
    res.status(500).json({ error: 'Failed to fetch analysis methods' });
  }
});

router.get('/:id', (req, res) => {
  try {
    ensureDefaultAnalysisMethods()
    const id = String(req.params.id || "").trim()
    if (!id) {
      res.status(400).json({ error: "id_required" })
      return
    }
    const row = db.prepare(`
      SELECT id, name, category, description, steps_json, applicable_scenarios_json, purpose_json, created_at
      FROM analysis_methods
      WHERE id = ?
    `).get(id)
    if (!row) {
      res.status(404).json({ error: "not_found" })
      return
    }
    res.json({
      method: {
        ...row,
        steps: row.steps_json ? JSON.parse(row.steps_json) : [],
        applicable_scenarios: row.applicable_scenarios_json ? JSON.parse(row.applicable_scenarios_json) : [],
        purpose: row.purpose_json ? JSON.parse(row.purpose_json) : [],
        steps_json: undefined,
        applicable_scenarios_json: undefined,
        purpose_json: undefined,
      }
    })
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch analysis method', details: error.message })
  }
})

router.put('/:id', (req, res) => {
  try {
    const id = String(req.params.id || "").trim()
    if (!id) {
      res.status(400).json({ error: "id_required" })
      return
    }
    const existing = db.prepare(`
      SELECT id, name, category, description, steps_json, applicable_scenarios_json, purpose_json
      FROM analysis_methods
      WHERE id = ?
    `).get(id)
    if (!existing) {
      res.status(404).json({ error: "not_found" })
      return
    }
    const name = req.body?.name !== undefined ? String(req.body.name || "").trim().slice(0, 120) : existing.name
    const category = req.body?.category !== undefined ? String(req.body.category || "").trim().slice(0, 60) : existing.category
    const description = req.body?.description !== undefined ? String(req.body.description || "").trim().slice(0, 1000) : existing.description
    const steps = req.body?.steps !== undefined ? normalizeStringArray(req.body.steps) : (existing.steps_json ? JSON.parse(existing.steps_json) : [])
    const applicableScenarios = req.body?.applicable_scenarios !== undefined ? normalizeStringArray(req.body.applicable_scenarios) : (existing.applicable_scenarios_json ? JSON.parse(existing.applicable_scenarios_json) : [])
    const purpose = req.body?.purpose !== undefined ? normalizeStringArray(req.body.purpose) : (existing.purpose_json ? JSON.parse(existing.purpose_json) : [])

    if (!name || !category || !description || steps.length === 0 || applicableScenarios.length === 0 || purpose.length === 0) {
      res.status(400).json({ error: 'Missing required fields' })
      return
    }

    db.prepare(`
      UPDATE analysis_methods
      SET name = ?, category = ?, description = ?, steps_json = ?, applicable_scenarios_json = ?, purpose_json = ?
      WHERE id = ?
    `).run(name, category, description, JSON.stringify(steps), JSON.stringify(applicableScenarios), JSON.stringify(purpose), id)

    res.json({ ok: true, id, name, category, description, steps, applicable_scenarios: applicableScenarios, purpose })
  } catch (error) {
    if (String(error?.message || "").toLowerCase().includes("unique")) {
      res.status(409).json({ error: "duplicate_name" })
      return
    }
    res.status(500).json({ error: 'Failed to update analysis method', details: error.message })
  }
})

router.delete('/:id', (req, res) => {
  try {
    const id = String(req.params.id || "").trim()
    if (!id) {
      res.status(400).json({ error: "id_required" })
      return
    }
    const info = db.prepare("DELETE FROM analysis_methods WHERE id = ?").run(id)
    if (!info.changes) {
      res.status(404).json({ error: "not_found" })
      return
    }
    res.json({ ok: true, id })
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete analysis method', details: error.message })
  }
})

export default router;
