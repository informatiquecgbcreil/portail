// Magasin de contenu pédagogique : thèmes, activités, leçons/tutos et
// parcours. Tout est stocké en SQLite et entièrement gérable depuis
// l'espace formateur (CRUD). Au premier démarrage, les tables vides sont
// amorcées à partir des fichiers JSON de data/ (contenu « usine »).

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { db } from './db.js';
import { ROOT } from './lib/config.js';
import { slugify, uniqueSlug } from './lib/slug.js';

const DATA = join(ROOT, 'data');
const nowIso = () => new Date().toISOString();

// --- Schéma ---------------------------------------------------------------

db.exec(`
  CREATE TABLE IF NOT EXISTS themes (
    id          TEXT PRIMARY KEY,
    label       TEXT NOT NULL,
    short       TEXT,
    icon        TEXT,
    color       TEXT,
    description TEXT,
    sort_order  INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS activities (
    slug              TEXT PRIMARY KEY,
    type              TEXT NOT NULL,
    theme             TEXT,
    title             TEXT NOT NULL,
    description       TEXT,
    icon              TEXT,
    level             TEXT,
    estimated_minutes INTEGER,
    time_limit_seconds INTEGER,
    status            TEXT NOT NULL DEFAULT 'published',
    content           TEXT NOT NULL DEFAULT '{}',
    sort_order        INTEGER DEFAULT 0,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lessons (
    slug              TEXT PRIMARY KEY,
    theme             TEXT,
    title             TEXT NOT NULL,
    description       TEXT,
    icon              TEXT,
    category          TEXT NOT NULL DEFAULT 'lecon',
    estimated_minutes INTEGER,
    status            TEXT NOT NULL DEFAULT 'published',
    body              TEXT NOT NULL DEFAULT '',
    sort_order        INTEGER DEFAULT 0,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS parcours (
    slug        TEXT PRIMARY KEY,
    theme       TEXT,
    title       TEXT NOT NULL,
    description TEXT,
    icon        TEXT,
    status      TEXT NOT NULL DEFAULT 'published',
    sort_order  INTEGER DEFAULT 0,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS parcours_items (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    parcours_slug TEXT NOT NULL REFERENCES parcours(slug) ON DELETE CASCADE,
    position      INTEGER NOT NULL DEFAULT 0,
    kind          TEXT NOT NULL,
    ref_slug      TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_parcours_items ON parcours_items(parcours_slug, position);

  CREATE TABLE IF NOT EXISTS glossary (
    slug        TEXT PRIMARY KEY,
    term        TEXT NOT NULL,
    category    TEXT,
    definition  TEXT NOT NULL,
    example     TEXT,
    aliases     TEXT,
    sort_order  INTEGER DEFAULT 0,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  );
`);

// Réglages d'apparence / accueil (personnalisation par la structure).
const SETTING_DEFAULTS = {
  siteName: 'Le Portail des apprenants',
  tagline: "Apprendre en s'amusant, en toute confidentialité",
  brandEmoji: '🎓',
  logoDataUrl: '',
  primaryColor: '',
  welcomeTitle: '',
  welcomeText: '',
  announcement: '',
  footerNote: '',
};

export function getSettings() {
  const out = { ...SETTING_DEFAULTS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) {
    if (r.key in SETTING_DEFAULTS) out[r.key] = r.value ?? '';
  }
  return out;
}

export function updateSettings(input = {}) {
  const up = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const k of Object.keys(SETTING_DEFAULTS)) {
    if (input[k] !== undefined) up.run(k, input[k] == null ? '' : String(input[k]));
  }
  return getSettings();
}

// Catégories du glossaire (présentation : libellé, icône, couleur). Source de
// vérité, renvoyée par l'API et utilisée par les éditeurs.
export const GLOSSARY_CATEGORIES = [
  { id: 'internet', label: 'Internet & le Web', icon: '🌐', color: '#3b82f6' },
  { id: 'materiel', label: 'Matériel & appareils', icon: '💻', color: '#64748b' },
  { id: 'logiciel', label: 'Logiciels & applications', icon: '🧩', color: '#8b5cf6' },
  { id: 'donnees', label: 'Données & vie privée', icon: '🔒', color: '#6366f1' },
  { id: 'securite', label: 'Sécurité & arnaques', icon: '🛡️', color: '#ef4444' },
  { id: 'reseaux', label: 'Réseaux sociaux & communication', icon: '💬', color: '#ec4899' },
  { id: 'ia', label: 'Intelligence artificielle', icon: '🤖', color: '#14b8a6' },
  { id: 'usages', label: 'Usages & culture numérique', icon: '🧭', color: '#f59e0b' },
];

// --- Métadonnées d'activité : colonnes vs contenu -------------------------

const ACTIVITY_META = new Set([
  'slug', 'type', 'theme', 'title', 'description', 'icon', 'level',
  'estimatedMinutes', 'timeLimitSeconds', 'status', 'sortOrder',
]);

function splitActivity(obj) {
  const content = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!ACTIVITY_META.has(k)) content[k] = v;
  }
  return content;
}

// --- Amorçage (seed) ------------------------------------------------------

function seedThemes() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM themes').get().n;
  if (count > 0) return;
  const path = join(DATA, 'themes.json');
  if (!existsSync(path)) return;
  const { themes = [] } = JSON.parse(readFileSync(path, 'utf8'));
  const ins = db.prepare(
    `INSERT INTO themes (id, label, short, icon, color, description, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  themes.forEach((t, i) =>
    ins.run(t.id, t.label, t.short ?? null, t.icon ?? null, t.color ?? null, t.description ?? null, i));
}

function readJsonDir(dir) {
  const full = join(DATA, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try { return JSON.parse(readFileSync(join(full, f), 'utf8')); }
      catch (e) { console.error(`[content] ${dir}/${f} illisible :`, e.message); return null; }
    })
    .filter(Boolean);
}

function seedActivities() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM activities').get().n;
  if (count > 0) return;
  const items = readJsonDir('activities');
  items.forEach((a, i) => {
    if (!a.slug || !a.type || !a.title) return;
    rawInsertActivity({
      slug: a.slug, type: a.type, theme: a.theme ?? null, title: a.title,
      description: a.description ?? null, icon: a.icon ?? null, level: a.level ?? null,
      estimatedMinutes: a.estimatedMinutes ?? null, timeLimitSeconds: a.timeLimitSeconds ?? null,
      status: a.status ?? 'published', sortOrder: i, content: splitActivity(a),
    });
  });
}

function seedLessons() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM lessons').get().n;
  if (count > 0) return;
  const items = readJsonDir('lessons');
  items.forEach((l, i) => {
    if (!l.slug || !l.title) return;
    rawInsertLesson({
      slug: l.slug, theme: l.theme ?? null, title: l.title, description: l.description ?? null,
      icon: l.icon ?? null, category: l.category ?? 'lecon', estimatedMinutes: l.estimatedMinutes ?? null,
      status: l.status ?? 'published', body: l.body ?? '', sortOrder: i,
    });
  });
}

function seedParcours() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM parcours').get().n;
  if (count > 0) return;
  const items = readJsonDir('parcours');
  items.forEach((p, i) => {
    if (!p.slug || !p.title) return;
    rawInsertParcours({
      slug: p.slug, theme: p.theme ?? null, title: p.title, description: p.description ?? null,
      icon: p.icon ?? null, status: p.status ?? 'published', sortOrder: i,
    });
    (p.items || []).forEach((it, pos) => {
      if (!it.kind || !it.ref) return;
      db.prepare('INSERT INTO parcours_items (parcours_slug, position, kind, ref_slug) VALUES (?, ?, ?, ?)')
        .run(p.slug, pos, it.kind, it.ref);
    });
  });
}

function seedGlossary() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM glossary').get().n;
  if (count > 0) return;
  const path = join(DATA, 'glossary.json');
  if (!existsSync(path)) return;
  let data;
  try { data = JSON.parse(readFileSync(path, 'utf8')); }
  catch (e) { console.error('[content] glossary.json illisible :', e.message); return; }
  (data.terms || []).forEach((t, i) => {
    if (!t.slug || !t.term || !t.definition) return;
    rawInsertGlossary({
      slug: t.slug, term: t.term, category: t.category ?? null, definition: t.definition,
      example: t.example ?? null, aliases: aliasesToStr(t.aliases), sortOrder: i,
    });
  });
}

export function seedFromFiles() {
  seedThemes();
  seedActivities();
  seedLessons();
  seedParcours();
  seedGlossary();
}

// --- Insertions bas niveau ------------------------------------------------

function rawInsertActivity(a) {
  const now = nowIso();
  db.prepare(
    `INSERT INTO activities
       (slug, type, theme, title, description, icon, level, estimated_minutes,
        time_limit_seconds, status, content, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(a.slug, a.type, a.theme, a.title, a.description, a.icon, a.level,
    a.estimatedMinutes, a.timeLimitSeconds, a.status,
    JSON.stringify(a.content || {}), a.sortOrder ?? 0, now, now);
}

function rawInsertLesson(l) {
  const now = nowIso();
  db.prepare(
    `INSERT INTO lessons
       (slug, theme, title, description, icon, category, estimated_minutes, status, body, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(l.slug, l.theme, l.title, l.description, l.icon, l.category,
    l.estimatedMinutes, l.status, l.body, l.sortOrder ?? 0, now, now);
}

function rawInsertParcours(p) {
  const now = nowIso();
  db.prepare(
    `INSERT INTO parcours (slug, theme, title, description, icon, status, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(p.slug, p.theme, p.title, p.description, p.icon, p.status, p.sortOrder ?? 0, now, now);
}

function rawInsertGlossary(g) {
  const now = nowIso();
  db.prepare(
    `INSERT INTO glossary (slug, term, category, definition, example, aliases, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(g.slug, g.term, g.category, g.definition, g.example, g.aliases, g.sortOrder ?? 0, now, now);
}

function aliasesToStr(aliases) {
  if (Array.isArray(aliases)) return aliases.map((a) => String(a).trim()).filter(Boolean).join(', ') || null;
  if (typeof aliases === 'string') return aliases.trim() || null;
  return null;
}

function strToAliases(s) {
  if (!s) return [];
  return String(s).split(',').map((a) => a.trim()).filter(Boolean);
}

// =========================================================================
//  THÈMES
// =========================================================================

export function listThemes() {
  return db.prepare('SELECT * FROM themes ORDER BY sort_order, label').all()
    .map((t) => ({ id: t.id, label: t.label, short: t.short, icon: t.icon, color: t.color, description: t.description }));
}

export function upsertTheme(input) {
  const id = input.id ? slugify(input.id) : slugify(input.label);
  if (!id) throw httpError(400, 'Identifiant de thème invalide');
  const exists = db.prepare('SELECT 1 FROM themes WHERE id = ?').get(id);
  if (exists) {
    db.prepare('UPDATE themes SET label=?, short=?, icon=?, color=?, description=? WHERE id=?')
      .run(input.label, input.short ?? null, input.icon ?? null, input.color ?? null, input.description ?? null, id);
  } else {
    const n = db.prepare('SELECT COUNT(*) AS n FROM themes').get().n;
    db.prepare('INSERT INTO themes (id, label, short, icon, color, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, input.label, input.short ?? null, input.icon ?? null, input.color ?? null, input.description ?? null, n);
  }
  return db.prepare('SELECT * FROM themes WHERE id = ?').get(id);
}

export function deleteTheme(id) {
  db.prepare('DELETE FROM themes WHERE id = ?').run(id);
}

// =========================================================================
//  ACTIVITÉS
// =========================================================================

function rowToActivity(row, { withContent = true } = {}) {
  const base = {
    slug: row.slug, type: row.type, theme: row.theme, title: row.title,
    description: row.description, icon: row.icon, level: row.level,
    estimatedMinutes: row.estimated_minutes, timeLimitSeconds: row.time_limit_seconds,
    status: row.status, sortOrder: row.sort_order,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
  if (!withContent) return base;
  let content = {};
  try { content = JSON.parse(row.content || '{}'); } catch { /* ignore */ }
  return { ...base, ...content };
}

function activityLength(content, type) {
  return content.questions?.length || content.steps?.length || content.challenges?.length || null;
}

export function listActivityMeta({ includeDrafts = false } = {}) {
  const rows = db.prepare(
    `SELECT * FROM activities ${includeDrafts ? '' : "WHERE status = 'published'"}
     ORDER BY sort_order, title`
  ).all();
  return rows.map((r) => {
    let content = {};
    try { content = JSON.parse(r.content || '{}'); } catch { /* ignore */ }
    return {
      slug: r.slug, type: r.type, theme: r.theme, title: r.title,
      description: r.description, icon: r.icon, level: r.level,
      estimatedMinutes: r.estimated_minutes, timeLimitSeconds: r.time_limit_seconds,
      status: r.status, length: activityLength(content, r.type),
    };
  });
}

export function getActivity(slug, { includeDrafts = false } = {}) {
  const row = db.prepare(
    `SELECT * FROM activities WHERE slug = ? ${includeDrafts ? '' : "AND status = 'published'"}`
  ).get(slug);
  return row ? rowToActivity(row) : null;
}

const ACTIVITY_TYPES = new Set(['quiz', 'escape', 'enigma', 'counter']);

export function createActivity(input) {
  if (!input.title) throw httpError(400, 'Le titre est obligatoire');
  if (!ACTIVITY_TYPES.has(input.type)) throw httpError(400, 'Type d\'activité invalide');
  const exists = (s) => !!db.prepare('SELECT 1 FROM activities WHERE slug = ?').get(s);
  const slug = uniqueSlug(input.slug || input.title, exists);
  const n = db.prepare('SELECT COUNT(*) AS n FROM activities').get().n;
  rawInsertActivity({
    slug, type: input.type, theme: input.theme ?? null, title: input.title,
    description: input.description ?? null, icon: input.icon ?? null, level: input.level ?? null,
    estimatedMinutes: toIntOrNull(input.estimatedMinutes), timeLimitSeconds: toIntOrNull(input.timeLimitSeconds),
    status: input.status === 'draft' ? 'draft' : 'published', sortOrder: n,
    content: input.content || {},
  });
  return getActivity(slug, { includeDrafts: true });
}

export function updateActivity(slug, input) {
  const row = db.prepare('SELECT * FROM activities WHERE slug = ?').get(slug);
  if (!row) throw httpError(404, 'Activité introuvable');
  let content;
  try { content = JSON.parse(row.content || '{}'); } catch { content = {}; }
  if (input.content && typeof input.content === 'object') content = input.content;
  db.prepare(
    `UPDATE activities SET
       type=?, theme=?, title=?, description=?, icon=?, level=?,
       estimated_minutes=?, time_limit_seconds=?, status=?, content=?, updated_at=?
     WHERE slug=?`
  ).run(
    input.type && ACTIVITY_TYPES.has(input.type) ? input.type : row.type,
    input.theme ?? row.theme,
    input.title ?? row.title,
    input.description ?? row.description,
    input.icon ?? row.icon,
    input.level ?? row.level,
    input.estimatedMinutes !== undefined ? toIntOrNull(input.estimatedMinutes) : row.estimated_minutes,
    input.timeLimitSeconds !== undefined ? toIntOrNull(input.timeLimitSeconds) : row.time_limit_seconds,
    input.status ? (input.status === 'draft' ? 'draft' : 'published') : row.status,
    JSON.stringify(content),
    nowIso(),
    slug
  );
  return getActivity(slug, { includeDrafts: true });
}

export function deleteActivity(slug) {
  db.prepare('DELETE FROM activities WHERE slug = ?').run(slug);
  db.prepare("DELETE FROM parcours_items WHERE kind='activity' AND ref_slug=?").run(slug);
}

export function duplicateActivity(slug) {
  const src = db.prepare('SELECT * FROM activities WHERE slug = ?').get(slug);
  if (!src) throw httpError(404, 'Activité introuvable');
  const exists = (s) => !!db.prepare('SELECT 1 FROM activities WHERE slug = ?').get(s);
  const newSlug = uniqueSlug(src.slug + '-copie', exists);
  const n = db.prepare('SELECT COUNT(*) AS n FROM activities').get().n;
  rawInsertActivity({
    slug: newSlug, type: src.type, theme: src.theme, title: src.title + ' (copie)',
    description: src.description, icon: src.icon, level: src.level,
    estimatedMinutes: src.estimated_minutes, timeLimitSeconds: src.time_limit_seconds,
    status: 'draft', sortOrder: n, content: JSON.parse(src.content || '{}'),
  });
  return getActivity(newSlug, { includeDrafts: true });
}

// =========================================================================
//  LEÇONS / TUTOS
// =========================================================================

function rowToLesson(row) {
  return {
    slug: row.slug, theme: row.theme, title: row.title, description: row.description,
    icon: row.icon, category: row.category, estimatedMinutes: row.estimated_minutes,
    status: row.status, body: row.body, sortOrder: row.sort_order,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

export function listLessonMeta({ includeDrafts = false } = {}) {
  return db.prepare(
    `SELECT slug, theme, title, description, icon, category, estimated_minutes, status, sort_order
     FROM lessons ${includeDrafts ? '' : "WHERE status = 'published'"}
     ORDER BY sort_order, title`
  ).all().map((r) => ({
    slug: r.slug, theme: r.theme, title: r.title, description: r.description,
    icon: r.icon, category: r.category, estimatedMinutes: r.estimated_minutes, status: r.status,
  }));
}

export function getLesson(slug, { includeDrafts = false } = {}) {
  const row = db.prepare(
    `SELECT * FROM lessons WHERE slug = ? ${includeDrafts ? '' : "AND status = 'published'"}`
  ).get(slug);
  return row ? rowToLesson(row) : null;
}

export function createLesson(input) {
  if (!input.title) throw httpError(400, 'Le titre est obligatoire');
  const exists = (s) => !!db.prepare('SELECT 1 FROM lessons WHERE slug = ?').get(s);
  const slug = uniqueSlug(input.slug || input.title, exists);
  const n = db.prepare('SELECT COUNT(*) AS n FROM lessons').get().n;
  rawInsertLesson({
    slug, theme: input.theme ?? null, title: input.title, description: input.description ?? null,
    icon: input.icon ?? null, category: input.category || 'lecon',
    estimatedMinutes: toIntOrNull(input.estimatedMinutes),
    status: input.status === 'draft' ? 'draft' : 'published', body: input.body ?? '', sortOrder: n,
  });
  return getLesson(slug, { includeDrafts: true });
}

export function updateLesson(slug, input) {
  const row = db.prepare('SELECT * FROM lessons WHERE slug = ?').get(slug);
  if (!row) throw httpError(404, 'Leçon introuvable');
  db.prepare(
    `UPDATE lessons SET theme=?, title=?, description=?, icon=?, category=?, estimated_minutes=?, status=?, body=?, updated_at=?
     WHERE slug=?`
  ).run(
    input.theme ?? row.theme, input.title ?? row.title, input.description ?? row.description,
    input.icon ?? row.icon, input.category ?? row.category,
    input.estimatedMinutes !== undefined ? toIntOrNull(input.estimatedMinutes) : row.estimated_minutes,
    input.status ? (input.status === 'draft' ? 'draft' : 'published') : row.status,
    input.body ?? row.body, nowIso(), slug
  );
  return getLesson(slug, { includeDrafts: true });
}

export function deleteLesson(slug) {
  db.prepare('DELETE FROM lessons WHERE slug = ?').run(slug);
  db.prepare("DELETE FROM parcours_items WHERE kind='lesson' AND ref_slug=?").run(slug);
}

// =========================================================================
//  PARCOURS
// =========================================================================

function resolveItems(parcoursSlug, { includeDrafts = false } = {}) {
  const items = db.prepare(
    'SELECT * FROM parcours_items WHERE parcours_slug = ? ORDER BY position, id'
  ).all(parcoursSlug);
  return items.map((it) => {
    let ref = null;
    if (it.kind === 'activity') {
      const a = db.prepare('SELECT slug, title, icon, type, theme, status FROM activities WHERE slug = ?').get(it.ref_slug);
      if (a) ref = { slug: a.slug, title: a.title, icon: a.icon, type: a.type, theme: a.theme, status: a.status };
    } else if (it.kind === 'lesson') {
      const l = db.prepare('SELECT slug, title, icon, category, theme, status FROM lessons WHERE slug = ?').get(it.ref_slug);
      if (l) ref = { slug: l.slug, title: l.title, icon: l.icon, category: l.category, theme: l.theme, status: l.status };
    }
    return { kind: it.kind, refSlug: it.ref_slug, missing: !ref, ...(ref || {}) };
  }).filter((it) => includeDrafts || (!it.missing && it.status === 'published'));
}

export function listParcoursMeta({ includeDrafts = false } = {}) {
  const rows = db.prepare(
    `SELECT * FROM parcours ${includeDrafts ? '' : "WHERE status = 'published'"} ORDER BY sort_order, title`
  ).all();
  return rows.map((p) => ({
    slug: p.slug, theme: p.theme, title: p.title, description: p.description,
    icon: p.icon, status: p.status,
    steps: db.prepare('SELECT COUNT(*) AS n FROM parcours_items WHERE parcours_slug = ?').get(p.slug).n,
  }));
}

export function getParcours(slug, { includeDrafts = false } = {}) {
  const p = db.prepare(
    `SELECT * FROM parcours WHERE slug = ? ${includeDrafts ? '' : "AND status = 'published'"}`
  ).get(slug);
  if (!p) return null;
  return {
    slug: p.slug, theme: p.theme, title: p.title, description: p.description,
    icon: p.icon, status: p.status, createdAt: p.created_at, updatedAt: p.updated_at,
    items: resolveItems(slug, { includeDrafts }),
  };
}

export function createParcours(input) {
  if (!input.title) throw httpError(400, 'Le titre est obligatoire');
  const exists = (s) => !!db.prepare('SELECT 1 FROM parcours WHERE slug = ?').get(s);
  const slug = uniqueSlug(input.slug || input.title, exists);
  const n = db.prepare('SELECT COUNT(*) AS n FROM parcours').get().n;
  rawInsertParcours({
    slug, theme: input.theme ?? null, title: input.title, description: input.description ?? null,
    icon: input.icon ?? null, status: input.status === 'draft' ? 'draft' : 'published', sortOrder: n,
  });
  if (Array.isArray(input.items)) setParcoursItems(slug, input.items);
  return getParcours(slug, { includeDrafts: true });
}

export function updateParcours(slug, input) {
  const row = db.prepare('SELECT * FROM parcours WHERE slug = ?').get(slug);
  if (!row) throw httpError(404, 'Parcours introuvable');
  db.prepare(
    'UPDATE parcours SET theme=?, title=?, description=?, icon=?, status=?, updated_at=? WHERE slug=?'
  ).run(
    input.theme ?? row.theme, input.title ?? row.title, input.description ?? row.description,
    input.icon ?? row.icon, input.status ? (input.status === 'draft' ? 'draft' : 'published') : row.status,
    nowIso(), slug
  );
  if (Array.isArray(input.items)) setParcoursItems(slug, input.items);
  return getParcours(slug, { includeDrafts: true });
}

function setParcoursItems(slug, items) {
  db.prepare('DELETE FROM parcours_items WHERE parcours_slug = ?').run(slug);
  const ins = db.prepare('INSERT INTO parcours_items (parcours_slug, position, kind, ref_slug) VALUES (?, ?, ?, ?)');
  items.forEach((it, pos) => {
    const kind = it.kind === 'lesson' ? 'lesson' : 'activity';
    const ref = it.refSlug || it.ref;
    if (ref) ins.run(slug, pos, kind, ref);
  });
}

export function deleteParcours(slug) {
  db.prepare('DELETE FROM parcours WHERE slug = ?').run(slug);
}

// =========================================================================
//  GLOSSAIRE
// =========================================================================

function rowToTerm(row) {
  return {
    slug: row.slug, term: row.term, category: row.category, definition: row.definition,
    example: row.example, aliases: strToAliases(row.aliases),
    sortOrder: row.sort_order, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

export function listGlossary() {
  return db.prepare('SELECT * FROM glossary').all()
    .map(rowToTerm)
    .sort((a, b) => a.term.localeCompare(b.term, 'fr', { sensitivity: 'base' }));
}

// Charge utile publique : termes + métadonnées des catégories.
export function getGlossaryPayload() {
  return { categories: GLOSSARY_CATEGORIES, terms: listGlossary() };
}

export function getTerm(slug) {
  const row = db.prepare('SELECT * FROM glossary WHERE slug = ?').get(slug);
  return row ? rowToTerm(row) : null;
}

export function createTerm(input) {
  if (!input.term || !String(input.term).trim()) throw httpError(400, 'Le terme est obligatoire');
  if (!input.definition || !String(input.definition).trim()) throw httpError(400, 'La définition est obligatoire');
  const exists = (s) => !!db.prepare('SELECT 1 FROM glossary WHERE slug = ?').get(s);
  const slug = uniqueSlug(input.slug || input.term, exists);
  const n = db.prepare('SELECT COUNT(*) AS n FROM glossary').get().n;
  rawInsertGlossary({
    slug, term: input.term, category: input.category ?? null, definition: input.definition,
    example: input.example ?? null, aliases: aliasesToStr(input.aliases), sortOrder: n,
  });
  return getTerm(slug);
}

export function updateTerm(slug, input) {
  const row = db.prepare('SELECT * FROM glossary WHERE slug = ?').get(slug);
  if (!row) throw httpError(404, 'Terme introuvable');
  db.prepare(
    `UPDATE glossary SET term=?, category=?, definition=?, example=?, aliases=?, updated_at=? WHERE slug=?`
  ).run(
    input.term ?? row.term, input.category ?? row.category, input.definition ?? row.definition,
    input.example ?? row.example,
    input.aliases !== undefined ? aliasesToStr(input.aliases) : row.aliases,
    nowIso(), slug
  );
  return getTerm(slug);
}

export function deleteTerm(slug) {
  db.prepare('DELETE FROM glossary WHERE slug = ?').run(slug);
}

function upsertTermRaw(t) {
  const exists = db.prepare('SELECT 1 FROM glossary WHERE slug = ?').get(t.slug);
  if (exists) {
    db.prepare('UPDATE glossary SET term=?, category=?, definition=?, example=?, aliases=?, updated_at=? WHERE slug=?')
      .run(t.term, t.category ?? null, t.definition, t.example ?? null, aliasesToStr(t.aliases), nowIso(), t.slug);
  } else {
    const n = db.prepare('SELECT COUNT(*) AS n FROM glossary').get().n;
    rawInsertGlossary({
      slug: t.slug, term: t.term, category: t.category ?? null, definition: t.definition,
      example: t.example ?? null, aliases: aliasesToStr(t.aliases), sortOrder: n,
    });
  }
}

// =========================================================================
//  IMPORT / EXPORT (sauvegarde et partage de packs de contenu)
// =========================================================================

// Exporte tout le contenu (y compris brouillons) au format « pack » : un objet
// JSON ré-importable, sans aucune donnée d'apprenant.
export function exportContent() {
  const themes = db.prepare('SELECT * FROM themes ORDER BY sort_order, label').all()
    .map((t) => ({ id: t.id, label: t.label, short: t.short, icon: t.icon, color: t.color, description: t.description }));

  const activities = db.prepare('SELECT * FROM activities ORDER BY sort_order, title').all()
    .map((r) => {
      const a = rowToActivity(r);
      delete a.createdAt; delete a.updatedAt; delete a.sortOrder;
      return a;
    });

  const lessons = db.prepare('SELECT * FROM lessons ORDER BY sort_order, title').all()
    .map((r) => {
      const l = rowToLesson(r);
      delete l.createdAt; delete l.updatedAt; delete l.sortOrder;
      return l;
    });

  const parcours = db.prepare('SELECT * FROM parcours ORDER BY sort_order, title').all()
    .map((p) => ({
      slug: p.slug, theme: p.theme, title: p.title, description: p.description,
      icon: p.icon, status: p.status,
      items: db.prepare('SELECT kind, ref_slug FROM parcours_items WHERE parcours_slug = ? ORDER BY position, id')
        .all(p.slug).map((it) => ({ kind: it.kind, ref: it.ref_slug })),
    }));

  const glossary = listGlossary().map((t) => ({
    slug: t.slug, term: t.term, category: t.category,
    definition: t.definition, example: t.example, aliases: t.aliases,
  }));

  return { version: 1, exportedAt: nowIso(), themes, activities, lessons, parcours, glossary, settings: getSettings() };
}

function upsertActivityRaw(a) {
  const content = splitActivity(a);
  const status = a.status === 'draft' ? 'draft' : 'published';
  const exists = db.prepare('SELECT 1 FROM activities WHERE slug = ?').get(a.slug);
  if (exists) {
    db.prepare(
      `UPDATE activities SET type=?, theme=?, title=?, description=?, icon=?, level=?,
         estimated_minutes=?, time_limit_seconds=?, status=?, content=?, updated_at=? WHERE slug=?`
    ).run(a.type, a.theme ?? null, a.title, a.description ?? null, a.icon ?? null, a.level ?? null,
      toIntOrNull(a.estimatedMinutes), toIntOrNull(a.timeLimitSeconds), status, JSON.stringify(content), nowIso(), a.slug);
  } else {
    const n = db.prepare('SELECT COUNT(*) AS n FROM activities').get().n;
    rawInsertActivity({
      slug: a.slug, type: a.type, theme: a.theme ?? null, title: a.title,
      description: a.description ?? null, icon: a.icon ?? null, level: a.level ?? null,
      estimatedMinutes: toIntOrNull(a.estimatedMinutes), timeLimitSeconds: toIntOrNull(a.timeLimitSeconds),
      status, sortOrder: n, content,
    });
  }
}

function upsertLessonRaw(l) {
  const status = l.status === 'draft' ? 'draft' : 'published';
  const exists = db.prepare('SELECT 1 FROM lessons WHERE slug = ?').get(l.slug);
  if (exists) {
    db.prepare(
      `UPDATE lessons SET theme=?, title=?, description=?, icon=?, category=?, estimated_minutes=?, status=?, body=?, updated_at=? WHERE slug=?`
    ).run(l.theme ?? null, l.title, l.description ?? null, l.icon ?? null, l.category || 'lecon',
      toIntOrNull(l.estimatedMinutes), status, l.body ?? '', nowIso(), l.slug);
  } else {
    const n = db.prepare('SELECT COUNT(*) AS n FROM lessons').get().n;
    rawInsertLesson({
      slug: l.slug, theme: l.theme ?? null, title: l.title, description: l.description ?? null,
      icon: l.icon ?? null, category: l.category || 'lecon', estimatedMinutes: toIntOrNull(l.estimatedMinutes),
      status, body: l.body ?? '', sortOrder: n,
    });
  }
}

function upsertParcoursRaw(p) {
  const status = p.status === 'draft' ? 'draft' : 'published';
  const exists = db.prepare('SELECT 1 FROM parcours WHERE slug = ?').get(p.slug);
  if (exists) {
    db.prepare('UPDATE parcours SET theme=?, title=?, description=?, icon=?, status=?, updated_at=? WHERE slug=?')
      .run(p.theme ?? null, p.title, p.description ?? null, p.icon ?? null, status, nowIso(), p.slug);
  } else {
    const n = db.prepare('SELECT COUNT(*) AS n FROM parcours').get().n;
    rawInsertParcours({
      slug: p.slug, theme: p.theme ?? null, title: p.title, description: p.description ?? null,
      icon: p.icon ?? null, status, sortOrder: n,
    });
  }
  if (Array.isArray(p.items)) setParcoursItems(p.slug, p.items);
}

// Importe un pack de contenu. mode « merge » (défaut) : ajoute/met à jour par
// slug, sans toucher au reste. mode « replace » : efface d'abord tout le
// contenu (mais jamais les apprenants ni leurs résultats).
export function importContent(bundle, { mode = 'merge' } = {}) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw httpError(400, 'Fichier d\'import invalide : un objet JSON est attendu.');
  }
  const themes = Array.isArray(bundle.themes) ? bundle.themes : [];
  const activities = Array.isArray(bundle.activities) ? bundle.activities : [];
  const lessons = Array.isArray(bundle.lessons) ? bundle.lessons : [];
  const parcoursList = Array.isArray(bundle.parcours) ? bundle.parcours : [];
  const glossary = Array.isArray(bundle.glossary) ? bundle.glossary : [];
  const hasSettings = bundle.settings && typeof bundle.settings === 'object' && Object.keys(bundle.settings).length > 0;
  if (!themes.length && !activities.length && !lessons.length && !parcoursList.length && !glossary.length && !hasSettings) {
    throw httpError(400, 'Aucun contenu à importer (clés attendues : themes, activities, lessons, parcours, glossary, settings).');
  }

  const counts = { themes: 0, activities: 0, lessons: 0, parcours: 0, glossary: 0 };
  db.exec('BEGIN');
  try {
    if (mode === 'replace') {
      db.exec('DELETE FROM parcours_items; DELETE FROM parcours; DELETE FROM lessons; DELETE FROM activities; DELETE FROM themes; DELETE FROM glossary;');
    }
    for (const t of themes) {
      if (!t || (!t.id && !t.label)) continue;
      upsertTheme(t); counts.themes++;
    }
    for (const a of activities) {
      if (!a || !a.slug || !ACTIVITY_TYPES.has(a.type) || !a.title) continue;
      upsertActivityRaw(a); counts.activities++;
    }
    for (const l of lessons) {
      if (!l || !l.slug || !l.title) continue;
      upsertLessonRaw(l); counts.lessons++;
    }
    for (const p of parcoursList) {
      if (!p || !p.slug || !p.title) continue;
      upsertParcoursRaw(p); counts.parcours++;
    }
    for (const t of glossary) {
      if (!t || !t.slug || !t.term || !t.definition) continue;
      upsertTermRaw(t); counts.glossary++;
    }
    if (bundle.settings && typeof bundle.settings === 'object') updateSettings(bundle.settings);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return counts;
}

// --- Divers ---------------------------------------------------------------

export function getPublicCatalog() {
  return {
    themes: listThemes(),
    activities: listActivityMeta(),
    lessons: listLessonMeta(),
    parcours: listParcoursMeta(),
  };
}

function toIntOrNull(v) {
  if (v === '' || v == null) return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

seedFromFiles();
