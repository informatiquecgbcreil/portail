// Tableau de bord formateur. Authentification par mot de passe (envoyé via
// l'en-tête x-admin-key). Toutes les données sont rattachées à des codes
// anonymes : aucune donnée personnelle n'est manipulée.

import { el, clear, mount, toast, formatDateTime, formatDuration } from '/js/ui.js';

const KEY_STORE = 'portail.adminKey';
let adminKey = sessionStorage.getItem(KEY_STORE) || null;
let themeById = {};

const EVENT_LABEL = {
  learner_created: 'A obtenu son code',
  activity_started: 'A ouvert une activité',
  activity_completed: 'A terminé une activité',
  question_answered: 'A répondu à une question',
  challenge_answered: 'A répondu à un défi',
  step_unlocked: 'A déverrouillé une étape',
  step_failed_attempt: 'Tentative incorrecte (escape)',
  hint_used: 'A utilisé un indice',
  simulation_run: 'A lancé une simulation',
};

async function adminFetch(path) {
  const res = await fetch(path, { headers: { 'x-admin-key': adminKey } });
  if (res.status === 401) { logout(); throw new Error('Session expirée'); }
  if (!res.ok) throw new Error(`Erreur ${res.status}`);
  return res.json();
}

// ---------- Connexion ----------

function renderLogin() {
  document.getElementById('logout').hidden = true;
  const input = el('input', { type: 'password', placeholder: 'Mot de passe', 'aria-label': 'Mot de passe formateur' });
  const submit = async () => {
    btn.disabled = true;
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: input.value }),
      });
      if (!res.ok) throw new Error('bad');
      adminKey = input.value;
      sessionStorage.setItem(KEY_STORE, adminKey);
      renderDashboard();
    } catch {
      btn.disabled = false;
      toast('Mot de passe incorrect');
      input.select();
    }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  const btn = el('button', { class: 'btn lg', onclick: submit }, 'Se connecter');

  mount(el('div', { class: 'onboard stack center' }, [
    el('div', { class: 'hero-emoji', 'aria-hidden': 'true' }, '🔐'),
    el('h1', {}, 'Espace formateur'),
    el('p', { class: 'lead' }, 'Saisis le mot de passe pour accéder au suivi des apprenants.'),
    el('div', { class: 'field', style: { maxWidth: '320px', margin: '0 auto' } }, [
      el('label', {}, 'Mot de passe'), input,
    ]),
    btn,
  ]));
  input.focus();
}

function logout() {
  adminKey = null;
  sessionStorage.removeItem(KEY_STORE);
  renderLogin();
}

// ---------- Tableau de bord ----------

async function renderDashboard() {
  document.getElementById('logout').hidden = false;
  mount(el('p', { class: 'empty-state' }, 'Chargement…'));
  let overview, learnersData;
  try {
    [overview, learnersData] = await Promise.all([
      adminFetch('/api/admin/overview'),
      adminFetch('/api/admin/learners'),
    ]);
  } catch (err) {
    if (adminKey) mount(el('p', { class: 'empty-state' }, 'Erreur de chargement : ' + err.message));
    return;
  }
  themeById = Object.fromEntries((overview.themes || []).map((t) => [t.id, t]));

  const g = overview.global || {};
  const stats = el('div', { class: 'grid-2' }, [
    statCard(g.learners ?? 0, 'Apprenants'),
    statCard(g.attempts ?? 0, 'Activités jouées'),
    statCard(g.avg_pct != null ? g.avg_pct + '%' : '—', 'Score moyen global'),
    statCard(g.events ?? 0, 'Interactions suivies'),
  ]);

  mount(el('div', { class: 'stack' }, [
    el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' } }, [
      el('h1', { style: { margin: 0 } }, 'Vue d\'ensemble'),
      el('button', { class: 'btn secondary', onclick: exportCsv }, '⬇️ Exporter le suivi (CSV)'),
    ]),
    stats,
    el('h2', { class: 'section-title' }, '🎯 Statistiques par activité'),
    activityTable(overview.activities || []),
    el('h2', { class: 'section-title' }, '👥 Apprenants'),
    learnersTable(learnersData.learners || []),
  ]));
}

function statCard(num, label) {
  return el('div', { class: 'stat-card' }, [
    el('div', { class: 'num' }, String(num)),
    el('div', { class: 'lbl' }, label),
  ]);
}

function themeLabel(id) {
  const t = themeById[id];
  return t ? `${t.icon} ${t.short || t.label}` : (id || '—');
}

function activityTable(rows) {
  if (!rows.length) return el('p', { class: 'empty-state' }, 'Aucune activité jouée pour le moment.');
  return el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
    el('thead', {}, el('tr', {}, [
      el('th', {}, 'Activité'), el('th', {}, 'Thème'),
      el('th', { class: 'center' }, 'Parties'), el('th', { class: 'center' }, 'Apprenants'),
      el('th', { class: 'center' }, 'Score moyen'), el('th', { class: 'center' }, 'Durée moy.'),
    ])),
    el('tbody', {}, rows.map((r) => el('tr', {}, [
      el('td', {}, r.activity),
      el('td', {}, themeLabel(r.theme)),
      el('td', { class: 'center' }, String(r.attempts)),
      el('td', { class: 'center' }, String(r.learners)),
      el('td', { class: 'center' }, r.avg_pct != null ? r.avg_pct + '%' : '—'),
      el('td', { class: 'center' }, r.avg_seconds != null ? r.avg_seconds + ' s' : '—'),
    ]))),
  ]));
}

function learnersTable(rows) {
  if (!rows.length) return el('p', { class: 'empty-state' }, 'Aucun apprenant pour le moment.');
  return el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
    el('thead', {}, el('tr', {}, [
      el('th', {}, 'Code anonyme'),
      el('th', { class: 'center' }, 'Activités'), el('th', { class: 'center' }, 'Parties'),
      el('th', { class: 'center' }, 'Score moyen'), el('th', {}, 'Dernière activité'),
    ])),
    el('tbody', {}, rows.map((r) => el('tr', {
      style: { cursor: 'pointer' },
      onclick: () => renderLearner(r.code),
    }, [
      el('td', {}, el('strong', { class: 'mono' }, r.code)),
      el('td', { class: 'center' }, String(r.activities_done)),
      el('td', { class: 'center' }, String(r.attempts)),
      el('td', { class: 'center' }, r.avg_pct != null ? r.avg_pct + '%' : '—'),
      el('td', {}, formatDateTime(r.last_seen)),
    ]))),
  ]));
}

// ---------- Détail d'un apprenant ----------

async function renderLearner(code) {
  mount(el('p', { class: 'empty-state' }, 'Chargement…'));
  let data;
  try { data = await adminFetch(`/api/admin/learners/${encodeURIComponent(code)}`); }
  catch (err) { mount(el('p', { class: 'empty-state' }, 'Erreur : ' + err.message)); return; }

  const attempts = data.attempts || [];
  const events = data.events || [];

  const attemptsTable = attempts.length
    ? el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
        el('thead', {}, el('tr', {}, [
          el('th', {}, 'Activité'), el('th', {}, 'Thème'),
          el('th', { class: 'center' }, 'Score'), el('th', { class: 'center' }, 'Durée'),
          el('th', {}, 'Terminée le'),
        ])),
        el('tbody', {}, attempts.map((a) => el('tr', {}, [
          el('td', {}, a.activity),
          el('td', {}, themeLabel(a.theme)),
          el('td', { class: 'center' },
            a.maxScore ? `${a.score}/${a.maxScore} (${Math.round((100 * a.score) / a.maxScore)}%)`
              : (a.details?.total != null ? `${a.details.total} ${a.details.unit || ''}` : '—')),
          el('td', { class: 'center' }, formatDuration(a.durationMs)),
          el('td', {}, formatDateTime(a.finishedAt)),
        ]))),
      ]))
    : el('p', { class: 'empty-state' }, 'Aucune activité terminée.');

  const timeline = el('ul', { class: 'stack', style: { listStyle: 'none', padding: 0 } },
    events.map((e) => el('li', { class: 'info-card', style: { margin: 0 } }, [
      el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' } }, [
        el('strong', {}, EVENT_LABEL[e.type] || e.type),
        el('span', { class: 'muted' }, formatDateTime(e.createdAt)),
      ]),
      el('div', { class: 'muted', style: { fontSize: '0.85rem' } },
        [e.activity, e.data ? summarizeData(e.data) : null].filter(Boolean).join(' · ')),
    ])));

  mount(el('div', { class: 'stack' }, [
    el('button', { class: 'back-link', onclick: renderDashboard }, '← Tous les apprenants'),
    el('h1', {}, ['Apprenant ', el('span', { class: 'mono' }, code)]),
    el('p', { class: 'muted' }, `Code créé le ${formatDateTime(data.learner.created_at)} · vu pour la dernière fois le ${formatDateTime(data.learner.last_seen)}.`),
    el('h2', { class: 'section-title' }, '🎮 Activités réalisées'),
    attemptsTable,
    el('h2', { class: 'section-title' }, '🕑 Journal d\'activité récent'),
    events.length ? timeline : el('p', { class: 'empty-state' }, 'Aucune interaction enregistrée.'),
  ]));
}

function summarizeData(data) {
  if (typeof data !== 'object' || data == null) return String(data);
  if (data.correct != null) return data.correct ? '✅ correct' : '❌ incorrect';
  if (data.total != null) return `${data.total}`;
  if (data.score != null) return `score ${data.score}${data.maxScore ? '/' + data.maxScore : ''}`;
  return '';
}

// ---------- Export CSV ----------

async function exportCsv() {
  try {
    const res = await fetch('/api/admin/export.csv', { headers: { 'x-admin-key': adminKey } });
    if (!res.ok) throw new Error('export');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: 'suivi-apprenants.csv' });
    document.body.append(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast('Export téléchargé ✅');
  } catch { toast('Échec de l\'export'); }
}

// ---------- Démarrage ----------

document.getElementById('logout').addEventListener('click', logout);
if (adminKey) renderDashboard(); else renderLogin();
