// Couche d'accès aux données, basée sur le module natif node:sqlite.
// Aucune dépendance externe. Le schéma ne stocke QUE des données
// pédagogiques rattachées à un code anonyme : aucune donnée personnelle.

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from './lib/config.js';
import { generateUniqueCode } from './lib/codeGenerator.js';

mkdirSync(dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);

// Réglages de robustesse / concurrence pour un service web.
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
  CREATE TABLE IF NOT EXISTS learners (
    code        TEXT PRIMARY KEY,
    theme       TEXT,
    created_at  TEXT NOT NULL,
    last_seen   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS events (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    learner_code  TEXT NOT NULL REFERENCES learners(code) ON DELETE CASCADE,
    activity      TEXT,
    theme         TEXT,
    type          TEXT NOT NULL,
    data          TEXT,
    created_at    TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS attempts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    learner_code  TEXT NOT NULL REFERENCES learners(code) ON DELETE CASCADE,
    activity      TEXT NOT NULL,
    activity_type TEXT,
    theme         TEXT,
    score         REAL,
    max_score     REAL,
    duration_ms   INTEGER,
    details       TEXT,
    started_at    TEXT,
    finished_at   TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_events_learner   ON events(learner_code);
  CREATE INDEX IF NOT EXISTS idx_events_created   ON events(created_at);
  CREATE INDEX IF NOT EXISTS idx_attempts_learner ON attempts(learner_code);
  CREATE INDEX IF NOT EXISTS idx_attempts_activity ON attempts(activity);
`);

const nowIso = () => new Date().toISOString();

// --- Requêtes préparées --------------------------------------------------

const stmt = {
  learnerExists: db.prepare('SELECT 1 FROM learners WHERE code = ?'),
  insertLearner: db.prepare(
    'INSERT INTO learners (code, theme, created_at, last_seen) VALUES (?, ?, ?, ?)'
  ),
  getLearner: db.prepare('SELECT * FROM learners WHERE code = ?'),
  touchLearner: db.prepare('UPDATE learners SET last_seen = ? WHERE code = ?'),
  insertEvent: db.prepare(
    `INSERT INTO events (learner_code, activity, theme, type, data, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ),
  insertAttempt: db.prepare(
    `INSERT INTO attempts
       (learner_code, activity, activity_type, theme, score, max_score, duration_ms, details, started_at, finished_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ),
  attemptsByLearner: db.prepare(
    'SELECT * FROM attempts WHERE learner_code = ? ORDER BY finished_at DESC'
  ),
  eventsByLearner: db.prepare(
    'SELECT * FROM events WHERE learner_code = ? ORDER BY created_at DESC LIMIT ?'
  ),
};

// --- API métier ----------------------------------------------------------

export function learnerExists(code) {
  return !!stmt.learnerExists.get(code);
}

export function createLearner(theme = null) {
  const code = generateUniqueCode(learnerExists);
  const now = nowIso();
  stmt.insertLearner.run(code, theme, now, now);
  return stmt.getLearner.get(code);
}

export function getLearner(code) {
  return stmt.getLearner.get(code) || null;
}

export function touchLearner(code) {
  stmt.touchLearner.run(nowIso(), code);
}

export function recordEvent({ code, activity = null, theme = null, type, data = null }) {
  stmt.insertEvent.run(
    code,
    activity,
    theme,
    type,
    data == null ? null : JSON.stringify(data),
    nowIso()
  );
}

export function recordAttempt({
  code,
  activity,
  activityType = null,
  theme = null,
  score = null,
  maxScore = null,
  durationMs = null,
  details = null,
  startedAt = null,
}) {
  stmt.insertAttempt.run(
    code,
    activity,
    activityType,
    theme,
    score,
    maxScore,
    durationMs,
    details == null ? null : JSON.stringify(details),
    startedAt,
    nowIso()
  );
}

export function getAttemptsByLearner(code) {
  return stmt.attemptsByLearner.all(code);
}

export function getEventsByLearner(code, limit = 200) {
  return stmt.eventsByLearner.all(code, limit);
}

// --- Statistiques pour le tableau de bord formateur ----------------------

export function listLearnersWithSummary() {
  return db
    .prepare(
      `SELECT
         l.code,
         l.theme,
         l.created_at,
         l.last_seen,
         (SELECT COUNT(*) FROM attempts a WHERE a.learner_code = l.code) AS attempts,
         (SELECT COUNT(DISTINCT a.activity) FROM attempts a WHERE a.learner_code = l.code) AS activities_done,
         (SELECT COUNT(*) FROM events e WHERE e.learner_code = l.code) AS events,
         (SELECT ROUND(AVG(CASE WHEN a.max_score > 0 THEN 100.0 * a.score / a.max_score END))
            FROM attempts a WHERE a.learner_code = l.code) AS avg_pct
       FROM learners l
       ORDER BY l.last_seen DESC`
    )
    .all();
}

export function getActivityStats() {
  return db
    .prepare(
      `SELECT
         activity,
         activity_type,
         theme,
         COUNT(*) AS attempts,
         COUNT(DISTINCT learner_code) AS learners,
         ROUND(AVG(CASE WHEN max_score > 0 THEN 100.0 * score / max_score END)) AS avg_pct,
         ROUND(AVG(duration_ms) / 1000.0) AS avg_seconds
       FROM attempts
       GROUP BY activity
       ORDER BY attempts DESC`
    )
    .all();
}

export function getGlobalStats() {
  const row = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM learners) AS learners,
         (SELECT COUNT(*) FROM attempts) AS attempts,
         (SELECT COUNT(*) FROM events) AS events,
         (SELECT ROUND(AVG(CASE WHEN max_score > 0 THEN 100.0 * score / max_score END)) FROM attempts) AS avg_pct`
    )
    .get();
  return row;
}

export function getAllAttempts() {
  return db
    .prepare('SELECT * FROM attempts ORDER BY finished_at DESC')
    .all();
}
