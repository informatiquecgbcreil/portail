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
  CREATE INDEX IF NOT EXISTS idx_attempts_finished ON attempts(finished_at);
`);

// Migration : référence externe optionnelle (ex. ID d'un ERP), pour relier un
// code anonyme à une personne sans stocker de donnée personnelle ici.
const learnerCols = db.prepare('PRAGMA table_info(learners)').all().map((c) => c.name);
if (!learnerCols.includes('external_id')) {
  db.exec('ALTER TABLE learners ADD COLUMN external_id TEXT');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_learners_ext ON learners(external_id)');

const nowIso = () => new Date().toISOString();

// --- Requêtes préparées --------------------------------------------------

const stmt = {
  learnerExists: db.prepare('SELECT 1 FROM learners WHERE code = ?'),
  insertLearner: db.prepare(
    'INSERT INTO learners (code, theme, external_id, created_at, last_seen) VALUES (?, ?, ?, ?, ?)'
  ),
  getLearner: db.prepare('SELECT * FROM learners WHERE code = ?'),
  getLearnerByExternal: db.prepare('SELECT * FROM learners WHERE external_id = ? ORDER BY created_at LIMIT 1'),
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

export function createLearner(theme = null, externalId = null) {
  const code = generateUniqueCode(learnerExists);
  const now = nowIso();
  stmt.insertLearner.run(code, theme, externalId, now, now);
  return stmt.getLearner.get(code);
}

export function getLearner(code) {
  return stmt.getLearner.get(code) || null;
}

export function getLearnerByExternalId(externalId) {
  if (externalId == null || externalId === '') return null;
  return stmt.getLearnerByExternal.get(String(externalId)) || null;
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
         l.external_id,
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

// Activités jouées par thème (pour graphique de répartition).
export function getThemeStats() {
  return db.prepare(
    `SELECT theme, COUNT(*) AS attempts, COUNT(DISTINCT learner_code) AS learners
     FROM attempts GROUP BY theme ORDER BY attempts DESC`
  ).all();
}

// Nombre de parties terminées par jour, sur les N derniers jours.
export function getDailyActivity(days = 30) {
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  return db.prepare(
    `SELECT substr(finished_at, 1, 10) AS day, COUNT(*) AS n
     FROM attempts WHERE finished_at >= ?
     GROUP BY day ORDER BY day`
  ).all(cutoff);
}

// Tentatives terminées depuis une date (pour synchronisation incrémentale par
// un système externe). Inclut la référence externe du code (si liée).
export function getAttemptsSince(sinceIso = null) {
  const base =
    `SELECT a.*, l.external_id
     FROM attempts a JOIN learners l ON a.learner_code = l.code`;
  if (sinceIso) {
    return db.prepare(base + ' WHERE a.finished_at >= ? ORDER BY a.finished_at').all(sinceIso);
  }
  return db.prepare(base + ' ORDER BY a.finished_at').all();
}

// Agrégation par question (depuis le journal d'événements) : total de réponses
// et nombre de bonnes réponses. Permet de repérer les questions les plus ratées.
export function getQuestionStats() {
  const rows = db.prepare(
    "SELECT activity, data FROM events WHERE type = 'question_answered' AND data IS NOT NULL"
  ).all();
  const map = new Map();
  for (const r of rows) {
    let d;
    try { d = JSON.parse(r.data); } catch { continue; }
    const qid = d.question;
    if (qid == null) continue;
    const key = r.activity + ' ' + qid;
    const m = map.get(key) || { activity: r.activity, question: qid, total: 0, correct: 0 };
    m.total++;
    if (d.correct) m.correct++;
    map.set(key, m);
  }
  return [...map.values()];
}
