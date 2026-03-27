import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbDir = path.join(__dirname, '..', '.finscope_data');

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const dbPath = path.join(dbDir, 'finscope.db');
const db = new Database(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS user_profiles (
    user_id TEXT PRIMARY KEY,
    nickname TEXT,
    avatar_url TEXT,
    bio TEXT,
    preferences TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS market_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol TEXT,
    price REAL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  
  CREATE INDEX IF NOT EXISTS idx_market_history_symbol ON market_history(symbol);
  CREATE INDEX IF NOT EXISTS idx_market_history_timestamp ON market_history(timestamp);

  CREATE TABLE IF NOT EXISTS klines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol TEXT,
    timeframe TEXT,
    open REAL,
    high REAL,
    low REAL,
    close REAL,
    volume REAL,
    timestamp DATETIME
  );
  
  CREATE INDEX IF NOT EXISTS idx_klines_symbol_timeframe ON klines(symbol, timeframe);
  CREATE INDEX IF NOT EXISTS idx_klines_timestamp ON klines(timestamp);
  DELETE FROM klines
  WHERE id NOT IN (
    SELECT MIN(id) FROM klines GROUP BY symbol, timeframe, timestamp
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_klines_unique ON klines(symbol, timeframe, timestamp);

  CREATE TABLE IF NOT EXISTS order_book_depth (
    symbol TEXT PRIMARY KEY,
    bids TEXT,
    asks TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS evidence_items (
    id TEXT PRIMARY KEY,
    type TEXT,
    title TEXT,
    url TEXT,
    text TEXT,
    mime TEXT,
    file_path TEXT,
    size_bytes INTEGER,
    sha256 TEXT,
    metadata_json TEXT, -- New column for diverse data
    created_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_evidence_created_at ON evidence_items(created_at);
  CREATE INDEX IF NOT EXISTS idx_evidence_type ON evidence_items(type);
  CREATE INDEX IF NOT EXISTS idx_evidence_sha256 ON evidence_items(sha256);

  CREATE TABLE IF NOT EXISTS analysis_methods (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE,
    category TEXT,
    description TEXT,
    steps_json TEXT,
    applicable_scenarios_json TEXT,
    purpose_json TEXT,
    created_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_analysis_methods_category ON analysis_methods(category);
  CREATE INDEX IF NOT EXISTS idx_analysis_methods_created_at ON analysis_methods(created_at);

  CREATE TABLE IF NOT EXISTS indicator_defs (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE,
    category TEXT,
    params_json TEXT,
    description TEXT,
    created_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_indicator_category ON indicator_defs(category);
  CREATE INDEX IF NOT EXISTS idx_indicator_created_at ON indicator_defs(created_at);

  CREATE TABLE IF NOT EXISTS causal_hypotheses (
    id TEXT PRIMARY KEY,
    cause TEXT,
    logic TEXT,
    effect TEXT,
    persona TEXT, -- New column
    verdict TEXT, -- New column
    evidence_ids_json TEXT,
    confidence REAL,
    created_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_causal_hypotheses_created_at ON causal_hypotheses(created_at);

  CREATE TABLE IF NOT EXISTS verify_runs (
    id TEXT PRIMARY KEY,
    items_json TEXT,
    accepted_json TEXT,
    rejected_json TEXT,
    report_json TEXT,
    created_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_verify_runs_created_at ON verify_runs(created_at);

  CREATE TABLE IF NOT EXISTS strategy_backtests (
    id TEXT PRIMARY KEY,
    symbol TEXT,
    timeframe TEXT,
    strategy_json TEXT,
    report_json TEXT,
    created_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_strategy_backtests_created_at ON strategy_backtests(created_at);
  CREATE INDEX IF NOT EXISTS idx_strategy_backtests_symbol_timeframe ON strategy_backtests(symbol, timeframe, created_at);

  CREATE TABLE IF NOT EXISTS strategy_backtest_tags (
    backtest_id TEXT NOT NULL,
    tag TEXT NOT NULL,
    created_at INTEGER,
    PRIMARY KEY (backtest_id, tag)
  );
  CREATE INDEX IF NOT EXISTS idx_strategy_backtest_tags_tag_created ON strategy_backtest_tags(tag, created_at);
  CREATE INDEX IF NOT EXISTS idx_strategy_backtest_tags_backtest_id ON strategy_backtest_tags(backtest_id);
`);

const strategyBacktestColumns = db.prepare("PRAGMA table_info(strategy_backtests)").all()
const strategyBacktestColumnNames = new Set(strategyBacktestColumns.map((col) => String(col.name || "")))

if (!strategyBacktestColumnNames.has("label")) {
  db.exec("ALTER TABLE strategy_backtests ADD COLUMN label TEXT")
}
if (!strategyBacktestColumnNames.has("notes")) {
  db.exec("ALTER TABLE strategy_backtests ADD COLUMN notes TEXT")
}
if (!strategyBacktestColumnNames.has("tags_json")) {
  db.exec("ALTER TABLE strategy_backtests ADD COLUMN tags_json TEXT")
}
if (!strategyBacktestColumnNames.has("updated_at")) {
  db.exec("ALTER TABLE strategy_backtests ADD COLUMN updated_at INTEGER")
}
if (!strategyBacktestColumnNames.has("summary_json")) {
  db.exec("ALTER TABLE strategy_backtests ADD COLUMN summary_json TEXT")
}
if (!strategyBacktestColumnNames.has("meta_json")) {
  db.exec("ALTER TABLE strategy_backtests ADD COLUMN meta_json TEXT")
}
if (!strategyBacktestColumnNames.has("ai_analysis")) {
  db.exec("ALTER TABLE strategy_backtests ADD COLUMN ai_analysis TEXT")
}

function safeParseJson(value) {
  if (value === null || value === undefined || value === "") return null
  if (typeof value === "object") return value
  try {
    return JSON.parse(String(value))
  } catch {
    return null
  }
}

const selectMissingBacktestDerivedStmt = db.prepare(`
  SELECT id, report_json
  FROM strategy_backtests
  WHERE report_json IS NOT NULL
    AND (
      summary_json IS NULL OR summary_json = ''
      OR meta_json IS NULL OR meta_json = ''
      OR ai_analysis IS NULL
    )
  ORDER BY created_at DESC
  LIMIT ?
`)
const updateBacktestDerivedStmt = db.prepare(`
  UPDATE strategy_backtests
  SET summary_json = ?, meta_json = ?, ai_analysis = ?
  WHERE id = ?
`)
const backfillBacktestDerivedTx = db.transaction((rows) => {
  let updated = 0
  for (const row of rows) {
    const report = safeParseJson(row?.report_json)
    if (!report || typeof report !== "object") continue
    const summary = report?.summary && typeof report.summary === "object" ? report.summary : null
    const meta = report?.meta && typeof report.meta === "object" ? report.meta : null
    const aiAnalysis = typeof report?.aiAnalysis === "string" ? report.aiAnalysis : ""
    updateBacktestDerivedStmt.run(
      summary ? JSON.stringify(summary) : null,
      meta ? JSON.stringify(meta) : null,
      aiAnalysis,
      String(row.id || ""),
    )
    updated += 1
  }
  return updated
})

const selectBacktestsForTagBackfillStmt = db.prepare(`
  SELECT id, created_at, tags_json
  FROM strategy_backtests
  WHERE tags_json IS NOT NULL AND tags_json <> ''
  ORDER BY created_at DESC
  LIMIT ?
`)
const selectBacktestTagExistsStmt = db.prepare(`
  SELECT 1
  FROM strategy_backtest_tags
  WHERE backtest_id = ?
  LIMIT 1
`)
const upsertBacktestTagStmt = db.prepare(`
  INSERT OR IGNORE INTO strategy_backtest_tags (backtest_id, tag, created_at)
  VALUES (?, ?, ?)
`)
const backfillBacktestTagsTx = db.transaction((rows) => {
  let inserted = 0
  for (const row of rows) {
    const id = String(row?.id || "")
    if (!id) continue
    const hasAny = selectBacktestTagExistsStmt.get(id)
    if (hasAny) continue
    const tags = safeParseJson(row?.tags_json)
    if (!Array.isArray(tags) || tags.length === 0) continue
    const uniq = new Set()
    for (let i = 0; i < tags.length && uniq.size < 24; i++) {
      const tag = String(tags[i] || "").trim().slice(0, 24)
      if (!tag || uniq.has(tag)) continue
      uniq.add(tag)
      upsertBacktestTagStmt.run(id, tag, Number(row?.created_at) || 0)
      inserted += 1
    }
  }
  return inserted
})

try {
  const batchSize = 500
  for (let i = 0; i < 20; i++) {
    const rows = selectMissingBacktestDerivedStmt.all(batchSize)
    if (!rows.length) break
    const updated = backfillBacktestDerivedTx(rows)
    if (!updated) break
    if (rows.length < batchSize) break
  }
} catch {
  // Backfill best-effort only; startup should not fail if historical rows are malformed.
}

try {
  const batchSize = 1000
  for (let i = 0; i < 12; i++) {
    const rows = selectBacktestsForTagBackfillStmt.all(batchSize)
    if (!rows.length) break
    const inserted = backfillBacktestTagsTx(rows)
    if (rows.length < batchSize || inserted === 0) break
  }
} catch {
  // Tag index backfill is best-effort.
}

export default db;
