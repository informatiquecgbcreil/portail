// Orchestrateur de l'application : identité anonyme, routeur, catalogue,
// profil et suivi. Aucune dépendance externe.

import { api } from './api.js';
import { getStoredCode, setStoredCode, clearStoredCode } from './identity.js';
import { el, mount, toast, confetti } from './ui.js';
import * as quiz from './engines/quiz.js';
import * as escape from './engines/escape.js';
import * as enigma from './engines/enigma.js';
import * as counter from './engines/counter.js';

const engines = { quiz, escape, enigma, counter };

const TYPE_LABEL = {
  quiz: 'Quiz', escape: 'Escape game', enigma: 'Défis', counter: 'Simulateur',
};

const app = {
  code: null,
  catalog: null,            // { themes, activities }
  themeById: {},
  doneByActivity: {},       // slug -> { attempts, bestPct, lastAt }
  activeFilter: 'all',

  themeOf(id) { return this.themeById[id] || { id, label: id, icon: '•', color: '#64748b' }; },

  // Enregistre un événement de suivi (sans bloquer le jeu).
  track(type, opts = {}) {
    if (!this.code) return;
    api.sendEvent({
      code: this.code,
      type,
      activity: opts.activity ?? null,
      theme: opts.theme ?? null,
      data: opts.data ?? null,
    }).catch((err) => console.warn('[track] échec :', err.message));
  },

  // Enregistre une tentative terminée.
  async completeActivity(activity, result) {
    const pct = result.maxScore ? Math.round((100 * result.score) / result.maxScore) : null;
    try {
      await api.sendAttempt({
        code: this.code,
        activity: activity.slug,
        activityType: activity.type,
        theme: activity.theme,
        score: result.score ?? null,
        maxScore: result.maxScore ?? null,
        durationMs: result.durationMs ?? null,
        details: result.details ?? null,
      });
    } catch (err) {
      console.warn('[attempt] échec :', err.message);
      toast('⚠️ Progression non enregistrée (connexion ?)');
    }
    const prev = this.doneByActivity[activity.slug] || { attempts: 0, bestPct: null };
    this.doneByActivity[activity.slug] = {
      attempts: prev.attempts + 1,
      bestPct: pct == null ? prev.bestPct : Math.max(prev.bestPct ?? 0, pct),
      lastAt: new Date().toISOString(),
    };
  },
};

// =====================================================================
//  Démarrage
// =====================================================================

async function boot() {
  document.getElementById('identity-chip').addEventListener('click', () => {
    location.hash = '#/profil';
  });
  window.addEventListener('hashchange', render);

  try {
    app.catalog = await api.getCatalog();
  } catch {
    app.catalog = { themes: [], activities: [] };
  }
  app.themeById = Object.fromEntries((app.catalog.themes || []).map((t) => [t.id, t]));

  app.code = getStoredCode();
  if (app.code) {
    try {
      const data = await api.resumeLearner(app.code);
      indexAttempts(data.attempts || []);
    } catch (err) {
      if (err.status === 404) { clearStoredCode(); app.code = null; }
    }
  }

  updateIdentityChip();
  render();
}

function indexAttempts(attempts) {
  app.doneByActivity = {};
  for (const a of attempts) {
    const pct = a.maxScore ? Math.round((100 * a.score) / a.maxScore) : null;
    const prev = app.doneByActivity[a.activity] || { attempts: 0, bestPct: null };
    app.doneByActivity[a.activity] = {
      attempts: prev.attempts + 1,
      bestPct: pct == null ? prev.bestPct : Math.max(prev.bestPct ?? 0, pct),
      lastAt: a.finishedAt,
    };
  }
}

function updateIdentityChip() {
  const chip = document.getElementById('identity-chip');
  if (app.code) { chip.hidden = false; chip.textContent = app.code; }
  else { chip.hidden = true; }
}

// =====================================================================
//  Routeur
// =====================================================================

function currentRoute() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const parts = hash.split('/').filter(Boolean);
  if (parts[0] === 'profil') return { name: 'profil' };
  if (parts[0] === 'activite' && parts[1]) return { name: 'activity', slug: decodeURIComponent(parts[1]) };
  return { name: 'home' };
}

function setActiveNav(name) {
  document.querySelectorAll('.nav-link').forEach((l) => {
    l.classList.toggle('is-active', l.dataset.nav === name);
  });
}

async function render() {
  if (!app.code) { renderOnboarding(); setActiveNav(null); return; }

  const route = currentRoute();
  if (route.name === 'profil') { renderProfile(); setActiveNav('profil'); return; }
  if (route.name === 'activity') { await renderActivity(route.slug); setActiveNav('home'); return; }
  renderHome();
  setActiveNav('home');
}

// =====================================================================
//  Onboarding (création / reprise de code anonyme)
// =====================================================================

function renderOnboarding() {
  const box = el('div', { class: 'onboard stack' }, [
    el('div', { class: 'hero-emoji', 'aria-hidden': 'true' }, '🦊'),
    el('h1', {}, 'Bienvenue sur le Portail des apprenants !'),
    el('p', { class: 'lead' },
      "Ici, on apprend en s'amusant. Pas besoin de nom, d'email ni de mot de passe : "
      + 'ta progression sera rattachée à un petit code rigolo, connu de toi seul.'),
    el('div', { class: 'info-card' }, [
      el('strong', {}, '🔒 Confidentialité totale'),
      el('p', { style: { margin: '0.4rem 0 0' } },
        "Aucune donnée personnelle n'est collectée. Ton code anonyme (ex. « Renard-Bleu-742 ») "
        + 'te permet de retrouver tes scores sur cet appareil.'),
    ]),
    el('button', { class: 'btn lg', onclick: handleCreate }, "🚀 C'est parti, créer mon code"),
    el('div', { class: 'center muted', style: { margin: '0.6rem 0' } }, '— ou —'),
    el('button', { class: 'btn secondary', onclick: showResume }, "J'ai déjà un code"),
    el('div', { id: 'resume-zone' }),
  ]);
  mount(box);
}

async function handleCreate(ev) {
  const btn = ev.currentTarget;
  btn.disabled = true;
  btn.textContent = 'Création…';
  try {
    const { code } = await api.createLearner(null);
    app.code = code;
    setStoredCode(code);
    app.doneByActivity = {};
    updateIdentityChip();
    renderCodeReveal(code);
  } catch {
    toast('Impossible de créer le code. Réessaie.');
    btn.disabled = false;
    btn.textContent = "🚀 C'est parti, créer mon code";
  }
}

function renderCodeReveal(code) {
  const box = el('div', { class: 'onboard stack center' }, [
    el('div', { class: 'hero-emoji', 'aria-hidden': 'true' }, '🎉'),
    el('h1', {}, 'Voici ton code anonyme'),
    el('p', { class: 'lead' }, 'Note-le quelque part : il te permettra de retrouver ta progression.'),
    el('div', { class: 'code-display' }, code),
    el('div', {}, [
      el('button', { class: 'btn secondary', onclick: () => copyCode(code) }, '📋 Copier mon code'),
    ]),
    el('div', { class: 'info-card' }, [
      el('p', { style: { margin: 0 } },
        '💡 Astuce : sur cet appareil, ton code est mémorisé automatiquement. '
        + "Sur un autre appareil, saisis-le via « J'ai déjà un code »."),
    ]),
    el('button', { class: 'btn lg', onclick: () => { location.hash = '#/'; render(); } },
      'Découvrir les activités →'),
  ]);
  mount(box);
}

function showResume() {
  const zone = document.getElementById('resume-zone');
  if (!zone || zone.dataset.open) return;
  zone.dataset.open = '1';
  const input = el('input', {
    type: 'text', placeholder: 'Ex. Renard-Bleu-742', autocomplete: 'off',
    'aria-label': 'Mon code anonyme',
  });
  const submit = async () => {
    const value = input.value.trim();
    if (!value) return;
    submitBtn.disabled = true;
    try {
      const data = await api.resumeLearner(value);
      app.code = data.code;
      setStoredCode(data.code);
      indexAttempts(data.attempts || []);
      updateIdentityChip();
      toast('Bon retour, ' + data.code + ' !');
      location.hash = '#/'; render();
    } catch (err) {
      submitBtn.disabled = false;
      toast(err.status === 404 ? 'Ce code est inconnu.' : 'Erreur, réessaie.');
    }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  const submitBtn = el('button', { class: 'btn', onclick: submit }, 'Valider');
  zone.append(el('div', { class: 'field', style: { marginTop: '1rem' } }, [
    el('label', {}, 'Saisis ton code'),
    el('div', { class: 'text-answer' }, [input, submitBtn]),
  ]));
  input.focus();
}

function copyCode(code) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(code).then(() => toast('Code copié ✅'), () => toast(code));
  } else { toast(code); }
}

// =====================================================================
//  Catalogue (accueil)
// =====================================================================

function renderHome() {
  const activities = app.catalog.activities || [];
  const themes = app.catalog.themes || [];

  const filters = el('div', { class: 'theme-filters' });
  filters.append(makePill('all', { icon: '🌈', label: 'Tout', color: '#4f46e5' }));
  for (const t of themes) filters.append(makePill(t.id, t));

  const grid = el('div', { class: 'activity-grid' });
  const list = activities.filter((a) => app.activeFilter === 'all' || a.theme === app.activeFilter);
  if (!list.length) {
    grid.append(el('p', { class: 'empty-state' }, 'Aucune activité dans cette thématique pour le moment.'));
  }
  for (const a of list) grid.append(activityCard(a));

  mount(el('div', { class: 'stack' }, [
    el('h1', {}, 'Choisis ton activité 🎮'),
    el('p', { class: 'lead' },
      "Des quiz, des escape games, des défis et des simulateurs pour apprendre en t'amusant."),
    filters,
    grid,
  ]));
}

function makePill(id, theme) {
  const pressed = app.activeFilter === id;
  return el('button', {
    class: 'theme-pill',
    'aria-pressed': String(pressed),
    style: { '--pill-color': theme.color },
    onclick: () => { app.activeFilter = id; renderHome(); },
  }, [el('span', { 'aria-hidden': 'true' }, theme.icon), theme.short || theme.label]);
}

function activityCard(a) {
  const theme = app.themeOf(a.theme);
  const done = app.doneByActivity[a.slug];
  const meta = el('div', { class: 'card-meta' }, [
    el('span', { class: 'badge' }, [el('span', { class: 'type-tag', style: { color: theme.color } }, TYPE_LABEL[a.type] || a.type)]),
    el('span', { class: 'badge' }, `${theme.icon} ${theme.short || theme.label}`),
    a.estimatedMinutes ? el('span', { class: 'badge' }, `⏱️ ${a.estimatedMinutes} min`) : null,
    a.level ? el('span', { class: 'badge' }, a.level) : null,
  ]);
  return el('a', {
    class: 'activity-card',
    href: `#/activite/${encodeURIComponent(a.slug)}`,
    style: { '--accent': theme.color },
  }, [
    el('div', { class: 'card-icon', 'aria-hidden': 'true' }, a.icon || theme.icon),
    el('h3', {}, a.title),
    el('p', {}, a.description || ''),
    meta,
    done ? el('div', { class: 'card-done' },
      done.bestPct != null
        ? `✓ Déjà fait — meilleur score ${done.bestPct}%`
        : '✓ Déjà exploré') : null,
  ]);
}

// =====================================================================
//  Page d'une activité
// =====================================================================

async function renderActivity(slug) {
  mount(el('p', { class: 'empty-state' }, 'Chargement…'));
  let activity;
  try {
    activity = await api.getActivity(slug);
  } catch {
    mount(el('div', { class: 'stack' }, [
      el('p', { class: 'empty-state' }, 'Activité introuvable.'),
      el('a', { class: 'btn secondary', href: '#/' }, '← Retour aux activités'),
    ]));
    return;
  }

  const engine = engines[activity.type];
  if (!engine || typeof engine.render !== 'function') {
    mount(el('p', { class: 'empty-state' }, `Type d'activité non pris en charge : ${activity.type}`));
    return;
  }

  const ctx = {
    app,
    confetti,
    theme: app.themeOf(activity.theme),
    track: (type, data) => app.track(type, { activity: activity.slug, theme: activity.theme, data }),
    complete: (result) => app.completeActivity(activity, result),
    goHome: () => { location.hash = '#/'; },
    restart: () => renderActivity(slug),
  };

  app.track('activity_started', { activity: activity.slug, theme: activity.theme });
  const node = engine.render(activity, ctx);
  mount(el('div', {}, [
    el('a', { class: 'back-link', href: '#/' }, '← Toutes les activités'),
    node,
  ]));
}

// =====================================================================
//  Profil de l'apprenant
// =====================================================================

async function renderProfile() {
  mount(el('p', { class: 'empty-state' }, 'Chargement de ta progression…'));
  let attempts = [];
  try {
    const data = await api.resumeLearner(app.code);
    attempts = data.attempts || [];
    indexAttempts(attempts);
  } catch { /* hors ligne : on affiche le cache local */ }

  const total = app.catalog.activities.length;
  const doneCount = Object.keys(app.doneByActivity).length;
  const avg = attempts.length
    ? Math.round(attempts.filter((a) => a.maxScore).reduce((s, a, _, arr) =>
        s + (100 * a.score) / a.maxScore / arr.length, 0))
    : null;

  const rows = app.catalog.activities.map((act) => {
    const d = app.doneByActivity[act.slug];
    const theme = app.themeOf(act.theme);
    return el('tr', {}, [
      el('td', {}, [
        el('a', { href: `#/activite/${encodeURIComponent(act.slug)}` },
          `${act.icon || theme.icon} ${act.title}`),
      ]),
      el('td', {}, theme.short || theme.label),
      el('td', { class: 'center' }, d ? (d.bestPct != null ? `${d.bestPct}%` : '✓') : '—'),
      el('td', { class: 'center' }, d ? String(d.attempts) : '—'),
    ]);
  });

  mount(el('div', { class: 'stack' }, [
    el('h1', {}, 'Mon profil'),
    el('div', { class: 'info-card' }, [
      el('p', { style: { margin: '0 0 0.4rem' } }, 'Ton code anonyme :'),
      el('div', { class: 'code-display' }, app.code),
      el('div', { class: 'actions-row' }, [
        el('button', { class: 'btn secondary', onclick: () => copyCode(app.code) }, '📋 Copier'),
        el('button', { class: 'btn ghost', onclick: handleForget },
          '🚪 Oublier ce code sur cet appareil'),
      ]),
      el('p', { class: 'muted', style: { marginBottom: 0 } },
        '⚠️ Conserve bien ce code : il est la seule clé vers ta progression. Personne ne pourra te le redonner.'),
    ]),
    el('div', { class: 'grid-2' }, [
      statCard(`${doneCount}/${total}`, 'Activités commencées'),
      statCard(avg != null ? `${avg}%` : '—', 'Score moyen'),
      statCard(String(attempts.length), 'Parties jouées'),
    ]),
    el('h2', { class: 'section-title' }, '📊 Le détail par activité'),
    el('div', { class: 'table-wrap' }, [
      el('table', { class: 'data' }, [
        el('thead', {}, el('tr', {}, [
          el('th', {}, 'Activité'), el('th', {}, 'Thème'),
          el('th', { class: 'center' }, 'Meilleur score'), el('th', { class: 'center' }, 'Parties'),
        ])),
        el('tbody', {}, rows),
      ]),
    ]),
  ]));
}

function statCard(num, label) {
  return el('div', { class: 'stat-card' }, [
    el('div', { class: 'num' }, num),
    el('div', { class: 'lbl' }, label),
  ]);
}

function handleForget() {
  if (!confirm('Oublier ce code sur cet appareil ? Tu pourras le ressaisir plus tard s\'il est bien noté.')) return;
  clearStoredCode();
  app.code = null;
  app.doneByActivity = {};
  updateIdentityChip();
  location.hash = '#/';
  render();
}

boot();
