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
import { requireAdmin, checkAdminKey } from './lib/auth.js';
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
  });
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

function numOrNull(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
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
