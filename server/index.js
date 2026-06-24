// Serveur HTTP du portail — Node natif, sans framework ni dépendance.
//
//   node server/index.js     (ou: npm start)
//
// Sert l'API JSON (apprenants anonymes, suivi, et gestion complète du contenu
// côté formateur) ainsi que les fichiers statiques du dossier public/.

import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize } from 'node:path';

import { config } from './lib/config.js';
import {
  sendJson, notFound, badRequest, serverError, readJsonBody, serveStatic,
} from './lib/http.js';
import { requireAdmin, checkAdminKey, requireIntegration } from './lib/auth.js';
import * as store from './db.js';
import * as content from './content.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, '..', 'public');

// --- Routeur très simple -------------------------------------------------

const routes = [];
const route = (method, pattern, handler) =>
  routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });

function matchRoute(method, pathname) {
  const segments = pathname.split('/').filter(Boolean);
  for (const r of routes) {
    if (r.method !== method) continue;
    if (r.parts.length !== segments.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < r.parts.length; i++) {
      const p = r.parts[i];
      if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(segments[i]);
      else if (p !== segments[i]) { ok = false; break; }
    }
    if (ok) return { handler: r.handler, params };
  }
  return null;
}

// Enveloppe les handlers admin : vérifie l'authentification d'abord.
const admin = (handler) => (req, res, extra) => {
  if (!requireAdmin(req, res)) return;
  return handler(req, res, extra);
};

// Enveloppe les handlers d'intégration (ERP) : jeton machine-à-machine.
const integration = (handler) => (req, res, extra) => {
  if (!requireIntegration(req, res)) return;
  return handler(req, res, extra);
};

// =====================================================================
//  Routes publiques (apprenants)
// =====================================================================

route('GET', '/api/health', (req, res) => sendJson(res, 200, { ok: true }));

route('GET', '/api/catalog', (req, res) => sendJson(res, 200, content.getPublicCatalog()));

route('GET', '/api/activities/:slug', (req, res, { params }) => {
  const a = content.getActivity(params.slug);
  if (!a) return notFound(res, 'Activité introuvable');
  sendJson(res, 200, a);
});

route('GET', '/api/lessons/:slug', (req, res, { params }) => {
  const l = content.getLesson(params.slug);
  if (!l) return notFound(res, 'Leçon introuvable');
  sendJson(res, 200, l);
});

route('GET', '/api/parcours/:slug', (req, res, { params }) => {
  const p = content.getParcours(params.slug);
  if (!p) return notFound(res, 'Parcours introuvable');
  sendJson(res, 200, p);
});

route('GET', '/api/glossary', (req, res) => sendJson(res, 200, content.getGlossaryPayload()));

route('GET', '/api/settings', (req, res) => sendJson(res, 200, content.getSettings()));

route('POST', '/api/learners', async (req, res) => {
  const body = await readJsonBody(req);
  const theme = typeof body.theme === 'string' ? body.theme : null;
  const learner = store.createLearner(theme);
  store.recordEvent({ code: learner.code, type: 'learner_created', theme });
  sendJson(res, 201, { code: learner.code, theme: learner.theme, createdAt: learner.created_at });
});

route('GET', '/api/learners/:code', (req, res, { params }) => {
  const learner = store.getLearner(params.code);
  if (!learner) return notFound(res, 'Code inconnu');
  store.touchLearner(learner.code);
  const attempts = store.getAttemptsByLearner(learner.code).map(serializeAttempt);
  sendJson(res, 200, {
    code: learner.code, theme: learner.theme, createdAt: learner.created_at, attempts,
  });
});

route('POST', '/api/events', async (req, res) => {
  const body = await readJsonBody(req);
  if (!body.code || !store.learnerExists(body.code)) return badRequest(res, 'Code apprenant invalide');
  if (!body.type || typeof body.type !== 'string') return badRequest(res, 'Type d\'événement requis');
  store.touchLearner(body.code);
  store.recordEvent({
    code: body.code, activity: body.activity ?? null, theme: body.theme ?? null,
    type: body.type, data: body.data ?? null,
  });
  sendJson(res, 201, { ok: true });
});

route('POST', '/api/attempts', async (req, res) => {
  const body = await readJsonBody(req);
  if (!body.code || !store.learnerExists(body.code)) return badRequest(res, 'Code apprenant invalide');
  if (!body.activity) return badRequest(res, 'Activité requise');
  store.touchLearner(body.code);
  store.recordAttempt({
    code: body.code, activity: body.activity, activityType: body.activityType ?? null,
    theme: body.theme ?? null, score: numOrNull(body.score), maxScore: numOrNull(body.maxScore),
    durationMs: numOrNull(body.durationMs), details: body.details ?? null, startedAt: body.startedAt ?? null,
  });
  store.recordEvent({
    code: body.code, activity: body.activity, theme: body.theme ?? null,
    type: 'activity_completed', data: { score: body.score, maxScore: body.maxScore },
  });
  sendJson(res, 201, { ok: true });
});

// =====================================================================
//  Routes admin — suivi
// =====================================================================

route('POST', '/api/admin/login', async (req, res) => {
  const body = await readJsonBody(req);
  if (!checkAdminKey(body.password)) return sendJson(res, 401, { error: 'Mot de passe incorrect' });
  sendJson(res, 200, { ok: true });
});

route('GET', '/api/admin/overview', admin((req, res) => {
  sendJson(res, 200, {
    global: store.getGlobalStats(),
    activities: store.getActivityStats(),
    themes: content.listThemes(),
    daily: store.getDailyActivity(30),
    byTheme: store.getThemeStats(),
  });
}));

// Questions les plus ratées (enrichies avec le libellé de la question).
route('GET', '/api/admin/insights', admin((req, res) => {
  const cache = new Map(); // slug -> activité (ou null)
  const getAct = (slug) => {
    if (!cache.has(slug)) cache.set(slug, content.getActivity(slug, { includeDrafts: true }));
    return cache.get(slug);
  };
  const rows = store.getQuestionStats().map((s) => {
    const a = getAct(s.activity);
    const q = a && Array.isArray(a.questions) ? a.questions.find((x) => x.id === s.question) : null;
    const fails = s.total - s.correct;
    return {
      activity: s.activity, activityTitle: a ? a.title : s.activity,
      question: s.question, questionText: q ? q.text : s.question,
      total: s.total, correct: s.correct, fails,
      failPct: s.total ? Math.round((100 * fails) / s.total) : 0,
    };
  }).sort((a, b) => (b.failPct - a.failPct) || (b.fails - a.fails));
  sendJson(res, 200, { questions: rows });
}));

route('GET', '/api/admin/learners', admin((req, res) => {
  sendJson(res, 200, { learners: store.listLearnersWithSummary() });
}));

route('GET', '/api/admin/learners/:code', admin((req, res, { params }) => {
  const learner = store.getLearner(params.code);
  if (!learner) return notFound(res, 'Code inconnu');
  sendJson(res, 200, {
    learner,
    attempts: store.getAttemptsByLearner(learner.code).map(serializeAttempt),
    events: store.getEventsByLearner(learner.code).map(serializeEvent),
  });
}));

// Génération de codes en lot (kit ateliers)
route('POST', '/api/admin/learners/batch', admin(async (req, res) => {
  const body = await readJsonBody(req);
  let count = parseInt(body.count, 10);
  if (!Number.isFinite(count)) count = 0;
  count = Math.max(1, Math.min(200, count));
  const theme = typeof body.theme === 'string' && body.theme ? body.theme : null;
  const codes = [];
  for (let i = 0; i < count; i++) {
    const learner = store.createLearner(theme);
    store.recordEvent({ code: learner.code, type: 'learner_created', theme, data: { batch: true } });
    codes.push(learner.code);
  }
  sendJson(res, 201, { codes });
}));

route('GET', '/api/admin/export.csv', admin((req, res) => {
  const rows = store.getAllAttempts();
  const header = ['code', 'activite', 'type', 'theme', 'score', 'max_score', 'pourcentage', 'duree_s', 'termine_le'];
  const lines = [header.join(',')];
  for (const r of rows) {
    const pct = r.max_score > 0 ? Math.round((100 * r.score) / r.max_score) : '';
    lines.push([
      r.learner_code, r.activity, r.activity_type || '', r.theme || '',
      r.score ?? '', r.max_score ?? '', pct,
      r.duration_ms != null ? Math.round(r.duration_ms / 1000) : '', r.finished_at,
    ].map(csvCell).join(','));
  }
  const csv = '﻿' + lines.join('\r\n');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="suivi-apprenants.csv"',
    'Cache-Control': 'no-store',
  });
  res.end(csv);
}));

// =====================================================================
//  Routes admin — gestion du contenu (CRUD)
// =====================================================================

// Activités
route('GET', '/api/admin/activities', admin((req, res) =>
  sendJson(res, 200, { activities: content.listActivityMeta({ includeDrafts: true }) })));
route('GET', '/api/admin/activities/:slug', admin((req, res, { params }) => {
  const a = content.getActivity(params.slug, { includeDrafts: true });
  if (!a) return notFound(res, 'Activité introuvable');
  sendJson(res, 200, a);
}));
route('POST', '/api/admin/activities', admin(async (req, res) =>
  sendJson(res, 201, content.createActivity(await readJsonBody(req)))));
route('PUT', '/api/admin/activities/:slug', admin(async (req, res, { params }) =>
  sendJson(res, 200, content.updateActivity(params.slug, await readJsonBody(req)))));
route('DELETE', '/api/admin/activities/:slug', admin((req, res, { params }) => {
  content.deleteActivity(params.slug); sendJson(res, 200, { ok: true });
}));
route('POST', '/api/admin/activities/:slug/duplicate', admin((req, res, { params }) =>
  sendJson(res, 201, content.duplicateActivity(params.slug))));

// Leçons / tutos
route('GET', '/api/admin/lessons', admin((req, res) =>
  sendJson(res, 200, { lessons: content.listLessonMeta({ includeDrafts: true }) })));
route('GET', '/api/admin/lessons/:slug', admin((req, res, { params }) => {
  const l = content.getLesson(params.slug, { includeDrafts: true });
  if (!l) return notFound(res, 'Leçon introuvable');
  sendJson(res, 200, l);
}));
route('POST', '/api/admin/lessons', admin(async (req, res) =>
  sendJson(res, 201, content.createLesson(await readJsonBody(req)))));
route('PUT', '/api/admin/lessons/:slug', admin(async (req, res, { params }) =>
  sendJson(res, 200, content.updateLesson(params.slug, await readJsonBody(req)))));
route('DELETE', '/api/admin/lessons/:slug', admin((req, res, { params }) => {
  content.deleteLesson(params.slug); sendJson(res, 200, { ok: true });
}));

// Parcours
route('GET', '/api/admin/parcours', admin((req, res) =>
  sendJson(res, 200, { parcours: content.listParcoursMeta({ includeDrafts: true }) })));
route('GET', '/api/admin/parcours/:slug', admin((req, res, { params }) => {
  const p = content.getParcours(params.slug, { includeDrafts: true });
  if (!p) return notFound(res, 'Parcours introuvable');
  sendJson(res, 200, p);
}));
route('POST', '/api/admin/parcours', admin(async (req, res) =>
  sendJson(res, 201, content.createParcours(await readJsonBody(req)))));
route('PUT', '/api/admin/parcours/:slug', admin(async (req, res, { params }) =>
  sendJson(res, 200, content.updateParcours(params.slug, await readJsonBody(req)))));
route('DELETE', '/api/admin/parcours/:slug', admin((req, res, { params }) => {
  content.deleteParcours(params.slug); sendJson(res, 200, { ok: true });
}));

// Thèmes
route('GET', '/api/admin/themes', admin((req, res) =>
  sendJson(res, 200, { themes: content.listThemes() })));
route('POST', '/api/admin/themes', admin(async (req, res) =>
  sendJson(res, 201, content.upsertTheme(await readJsonBody(req)))));
route('PUT', '/api/admin/themes/:id', admin(async (req, res, { params }) => {
  const body = await readJsonBody(req);
  sendJson(res, 200, content.upsertTheme({ ...body, id: params.id }));
}));
route('DELETE', '/api/admin/themes/:id', admin((req, res, { params }) => {
  content.deleteTheme(params.id); sendJson(res, 200, { ok: true });
}));

// Glossaire
route('GET', '/api/admin/glossary', admin((req, res) =>
  sendJson(res, 200, content.getGlossaryPayload())));
route('POST', '/api/admin/glossary', admin(async (req, res) =>
  sendJson(res, 201, content.createTerm(await readJsonBody(req)))));
route('PUT', '/api/admin/glossary/:slug', admin(async (req, res, { params }) =>
  sendJson(res, 200, content.updateTerm(params.slug, await readJsonBody(req)))));
route('DELETE', '/api/admin/glossary/:slug', admin((req, res, { params }) => {
  content.deleteTerm(params.slug); sendJson(res, 200, { ok: true });
}));

// Apparence / accueil (personnalisation)
route('GET', '/api/admin/settings', admin((req, res) => sendJson(res, 200, content.getSettings())));
route('PUT', '/api/admin/settings', admin(async (req, res) =>
  sendJson(res, 200, content.updateSettings(await readJsonBody(req, 3 * 1024 * 1024)))));

// Import / Export de contenu (packs réutilisables, sans données d'apprenant)
route('GET', '/api/admin/export', admin((req, res) =>
  sendJson(res, 200, content.exportContent())));
route('POST', '/api/admin/import', admin(async (req, res) => {
  const body = await readJsonBody(req, 8 * 1024 * 1024);
  const mode = body && body.mode === 'replace' ? 'replace' : 'merge';
  const bundle = body && typeof body.bundle === 'object' && body.bundle ? body.bundle : body;
  sendJson(res, 200, { ok: true, counts: content.importContent(bundle, { mode }) });
}));

// =====================================================================
//  Routes d'intégration (ERP) — API machine-à-machine (jeton dédié)
// =====================================================================

// Vérifier le jeton / la disponibilité.
route('GET', '/api/integration/ping', integration((req, res) =>
  sendJson(res, 200, { ok: true, service: 'portail', time: new Date().toISOString() })));

// Créer (ou retrouver) un code anonyme rattaché à une référence externe.
// Idempotent sur externalId : un même externalId renvoie toujours le même code.
route('POST', '/api/integration/learners', integration(async (req, res) => {
  const body = await readJsonBody(req);
  const externalId = body.externalId != null && body.externalId !== '' ? String(body.externalId) : null;
  const theme = typeof body.theme === 'string' ? body.theme : null;
  let learner = externalId ? store.getLearnerByExternalId(externalId) : null;
  let created = false;
  if (!learner) {
    learner = store.createLearner(theme, externalId);
    created = true;
    store.recordEvent({ code: learner.code, type: 'learner_created', theme, data: { via: 'integration' } });
  }
  sendJson(res, created ? 201 : 200, {
    created, code: learner.code, externalId: learner.external_id,
    theme: learner.theme, createdAt: learner.created_at,
  });
}));

// Liste des apprenants (résumé) — pour synchronisation.
route('GET', '/api/integration/learners', integration((req, res) =>
  sendJson(res, 200, { learners: store.listLearnersWithSummary().map(serializeIntegLearner) })));

// Détail d'un apprenant par sa référence externe (avec ses tentatives).
route('GET', '/api/integration/learners/:externalId', integration((req, res, { params }) => {
  const learner = store.getLearnerByExternalId(params.externalId);
  if (!learner) return notFound(res, 'Référence externe inconnue');
  const attempts = store.getAttemptsByLearner(learner.code).map(serializeAttempt)
    .map((a) => ({ ...a, pct: a.maxScore > 0 ? Math.round((100 * a.score) / a.maxScore) : null }));
  const scored = attempts.filter((a) => a.maxScore);
  const avg = scored.length ? Math.round(scored.reduce((s, a) => s + (100 * a.score) / a.maxScore, 0) / scored.length) : null;
  sendJson(res, 200, {
    externalId: learner.external_id, code: learner.code, theme: learner.theme,
    createdAt: learner.created_at, lastSeen: learner.last_seen,
    summary: { attempts: attempts.length, activitiesDone: new Set(attempts.map((a) => a.activity)).size, averagePct: avg },
    attempts,
  });
}));

// Flux des tentatives terminées (incrémental via ?since=ISO) — cœur de la
// synchronisation des statistiques vers l'ERP.
route('GET', '/api/integration/attempts', integration((req, res, { url }) => {
  const since = url.searchParams.get('since') || null;
  const rows = store.getAttemptsSince(since).map(serializeIntegAttempt);
  sendJson(res, 200, { since, count: rows.length, generatedAt: new Date().toISOString(), attempts: rows });
}));

// =====================================================================
//  Sérialisation & utilitaires
// =====================================================================

function parseMaybeJson(value) {
  if (value == null) return null;
  try { return JSON.parse(value); } catch { return value; }
}

function serializeAttempt(a) {
  return {
    id: a.id, activity: a.activity, activityType: a.activity_type, theme: a.theme,
    score: a.score, maxScore: a.max_score, durationMs: a.duration_ms,
    details: parseMaybeJson(a.details), startedAt: a.started_at, finishedAt: a.finished_at,
  };
}

function serializeEvent(e) {
  return {
    id: e.id, activity: e.activity, theme: e.theme, type: e.type,
    data: parseMaybeJson(e.data), createdAt: e.created_at,
  };
}

function serializeIntegLearner(r) {
  return {
    externalId: r.external_id, code: r.code, theme: r.theme,
    createdAt: r.created_at, lastSeen: r.last_seen,
    attempts: r.attempts, activitiesDone: r.activities_done, averagePct: r.avg_pct,
  };
}

function serializeIntegAttempt(a) {
  const pct = a.max_score > 0 ? Math.round((100 * a.score) / a.max_score) : null;
  return {
    id: a.id, externalId: a.external_id, code: a.learner_code,
    activity: a.activity, activityType: a.activity_type, theme: a.theme,
    score: a.score, maxScore: a.max_score, pct,
    durationMs: a.duration_ms, startedAt: a.started_at, finishedAt: a.finished_at,
  };
}

function numOrNull(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Manifest PWA construit à partir des réglages (nom, couleur, logo).
function serveManifest(res) {
  const s = content.getSettings();
  const icon = s.logoDataUrl
    ? { src: s.logoDataUrl, type: guessDataUrlType(s.logoDataUrl), sizes: 'any', purpose: 'any maskable' }
    : { src: '/icons/icon.svg', type: 'image/svg+xml', sizes: 'any', purpose: 'any maskable' };
  const manifest = {
    name: s.siteName || 'Le Portail des apprenants',
    short_name: (s.siteName || 'Portail').slice(0, 18),
    description: s.tagline || "Apprendre le numérique en s'amusant, sans données personnelles.",
    lang: 'fr', dir: 'ltr', start_url: '/', scope: '/',
    display: 'standalone', orientation: 'portrait-primary',
    background_color: '#0f172a',
    theme_color: /^#[0-9a-fA-F]{6}$/.test(s.primaryColor || '') ? s.primaryColor : '#0f172a',
    icons: [icon, { ...icon, purpose: 'any' }],
  };
  const body = JSON.stringify(manifest);
  res.writeHead(200, {
    'Content-Type': 'application/manifest+json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}

function guessDataUrlType(dataUrl) {
  const m = /^data:([^;,]+)/.exec(dataUrl || '');
  return m ? m[1] : 'image/png';
}

// =====================================================================
//  Service des fichiers statiques
// =====================================================================

async function handleStatic(req, res, pathname) {
  if (pathname === '/admin' || pathname === '/admin/') {
    if (await serveStatic(res, join(PUBLIC_DIR, 'admin', 'index.html'))) return true;
  }
  const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const candidate = join(PUBLIC_DIR, safePath);
  if (!candidate.startsWith(PUBLIC_DIR)) return false;
  if (pathname !== '/' && (await serveStatic(res, candidate))) return true;
  return serveStatic(res, join(PUBLIC_DIR, 'index.html'));
}

// =====================================================================
//  Serveur
// =====================================================================

const server = createServer(async (req, res) => {
  // En-têtes de sécurité par défaut, appliqués à toutes les réponses.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      const match = matchRoute(req.method, pathname);
      if (!match) return notFound(res, 'Route API inconnue');
      await match.handler(req, res, { params: match.params, url });
      return;
    }

    // Manifest PWA dynamique : reflète le nom et le logo de la structure.
    if (pathname === '/manifest.webmanifest' && (req.method === 'GET' || req.method === 'HEAD')) {
      return serveManifest(res);
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const served = await handleStatic(req, res, pathname);
      if (!served) notFound(res, 'Page introuvable');
      return;
    }

    notFound(res);
  } catch (err) {
    if (err.status) return sendJson(res, err.status, { error: err.message });
    if (err.message === 'JSON invalide' || err.message === 'Corps de requête trop volumineux') {
      return badRequest(res, err.message);
    }
    serverError(res, err);
  }
});

server.listen(config.port, () => {
  console.log(`\n  🌍  Portail apprenants démarré`);
  console.log(`      Application : http://localhost:${config.port}/`);
  console.log(`      Tableau de bord formateur : http://localhost:${config.port}/admin\n`);
});

// Arrêt propre (utile derrière un gestionnaire de processus comme Passenger).
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close(() => {
      try { store.db.close(); } catch { /* ignore */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
