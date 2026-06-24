// Orchestrateur de l'application : identité anonyme, routeur, catalogue,
// activités (avec chronomètre), leçons, parcours et profil. Sans dépendance.

import { api } from './api.js';
import { getStoredCode, setStoredCode, clearStoredCode } from './identity.js';
import { el, clear, mount, toast, confetti, normalizeText, listenButton, canSpeak, speak } from './ui.js';
import { UNITS, TIERS, EXAMPLES, toOctets, sizeTier, bestUnit, formatNumber, humanizeOctets } from './lib/filesize.js';
import { initA11y } from './a11y.js';
import { strength, generatePassphrase } from './lib/password.js';
import { QUESTIONS as SCAM_Q, assess as assessScam, ADVICE as SCAM_ADVICE, REPORT as SCAM_REPORT } from './lib/scam.js';
import { DEMARCHES, SAFETY as DEMARCHES_SAFETY } from './lib/demarches.js';
import * as quiz from './engines/quiz.js';
import * as escape from './engines/escape.js';
import * as enigma from './engines/enigma.js';
import * as counter from './engines/counter.js';
import * as lesson from './engines/lesson.js';

const engines = { quiz, escape, enigma, counter };

const TYPE_LABEL = { quiz: 'Quiz', escape: 'Escape game', enigma: 'Défis', counter: 'Simulateur' };
const CAT_LABEL = { lecon: { t: 'Leçon', i: '📖' }, tuto: { t: 'Tuto', i: '🛠️' }, ressource: { t: 'Ressource', i: '🔗' } };

const app = {
  code: null,
  catalog: { themes: [], activities: [], lessons: [], parcours: [] },
  settings: {},
  themeById: {},
  doneByActivity: {},       // slug -> { attempts, bestPct, lastAt }
  activeFilter: 'all',
  activeParcours: null,     // parcours en cours de suivi
  timer: null,

  themeOf(id) { return this.themeById[id] || { id, label: id || 'Général', icon: '•', color: '#64748b' }; },

  track(type, opts = {}) {
    if (!this.code) return;
    api.sendEvent({
      code: this.code, type,
      activity: opts.activity ?? null, theme: opts.theme ?? null, data: opts.data ?? null,
    }).catch((err) => console.warn('[track]', err.message));
  },

  async completeActivity(activity, result) {
    const pct = result.maxScore ? Math.round((100 * result.score) / result.maxScore) : null;
    try {
      await api.sendAttempt({
        code: this.code, activity: activity.slug, activityType: activity.type, theme: activity.theme,
        score: result.score ?? null, maxScore: result.maxScore ?? null,
        durationMs: result.durationMs ?? null, details: result.details ?? null, startedAt: result.startedAt ?? null,
      });
    } catch (err) { console.warn('[attempt]', err.message); toast('⚠️ Progression non enregistrée'); }
    this.markDone(activity.slug, pct);
  },

  async completeLesson(lesson) {
    try {
      await api.sendAttempt({
        code: this.code, activity: lesson.slug, activityType: 'lesson', theme: lesson.theme,
        score: null, maxScore: null, details: { category: lesson.category },
      });
      this.track('lesson_completed', { activity: lesson.slug, theme: lesson.theme });
    } catch (err) { console.warn('[lesson]', err.message); }
    this.markDone(lesson.slug, null);
    toast('Leçon terminée ✅');
  },

  markDone(slug, pct) {
    const prev = this.doneByActivity[slug] || { attempts: 0, bestPct: null };
    this.doneByActivity[slug] = {
      attempts: prev.attempts + 1,
      bestPct: pct == null ? prev.bestPct : Math.max(prev.bestPct ?? 0, pct),
      lastAt: new Date().toISOString(),
    };
  },

  clearTimer() { if (this.timer) { clearInterval(this.timer); this.timer = null; } },
};

// =====================================================================
//  Démarrage
// =====================================================================

async function boot() {
  registerServiceWorker();
  document.getElementById('identity-chip').addEventListener('click', () => { location.hash = '#/profil'; });
  window.addEventListener('hashchange', render);
  initA11y();

  try { app.settings = await api.getSettings(); } catch { app.settings = {}; }
  applySettings(app.settings);

  try { app.catalog = await api.getCatalog(); } catch { /* garde le catalogue vide */ }
  app.themeById = Object.fromEntries((app.catalog.themes || []).map((t) => [t.id, t]));

  // Code transmis par l'URL (ex. QR code d'atelier) : ?code=Renard-Bleu-742
  const urlCode = new URLSearchParams(location.search).get('code');
  if (urlCode) {
    try {
      const data = await api.resumeLearner(urlCode.trim());
      app.code = data.code; setStoredCode(data.code); indexAttempts(data.attempts || []);
      history.replaceState(null, '', location.pathname + location.hash);
    } catch { /* code invalide : on ignore */ }
  }
  if (!app.code) {
    app.code = getStoredCode();
    if (app.code) {
      try { indexAttempts((await api.resumeLearner(app.code)).attempts || []); }
      catch (err) { if (err.status === 404) { clearStoredCode(); app.code = null; } }
    }
  }
  updateIdentityChip();
  render();
}

// --- Service worker (hors-ligne) & installation -----------------------------

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
  }
}

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; showInstallBar(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; document.getElementById('install-bar')?.remove(); });

function showInstallBar() {
  if (!deferredInstall || localStorage.getItem('portail.installDismissed') || document.getElementById('install-bar')) return;
  const bar = el('div', { id: 'install-bar', class: 'install-bar' }, [
    el('span', {}, '📲 Installer l\'application pour un accès rapide, même hors-ligne.'),
    el('span', { class: 'spacer' }),
    el('button', { class: 'btn', type: 'button', onclick: async () => {
      bar.remove();
      try { deferredInstall.prompt(); await deferredInstall.userChoice; } catch { /* ignore */ }
      deferredInstall = null;
    } }, 'Installer'),
    el('button', { class: 'btn ghost', type: 'button', onclick: () => { localStorage.setItem('portail.installDismissed', '1'); bar.remove(); } }, 'Plus tard'),
  ]);
  document.body.append(bar);
}

// --- Personnalisation (apparence / accueil) ---------------------------------

function applySettings(s = {}) {
  document.title = `${s.siteName || 'Le Portail des apprenants'} — Apprendre en s'amusant`;
  const strong = document.querySelector('.brand-text strong');
  const small = document.querySelector('.brand-text small');
  const logo = document.querySelector('.brand-logo');
  if (strong && s.siteName) strong.textContent = s.siteName;
  if (small && s.tagline) small.textContent = s.tagline;
  if (logo) {
    if (s.logoDataUrl) {
      logo.textContent = '';
      logo.append(el('img', { src: s.logoDataUrl, alt: '', class: 'brand-logo-img' }));
      document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', s.logoDataUrl);
      document.querySelector('link[rel="icon"]')?.setAttribute('href', s.logoDataUrl);
    } else if (s.brandEmoji) {
      logo.textContent = s.brandEmoji;
    }
  }

  if (s.primaryColor && /^#[0-9a-fA-F]{6}$/.test(s.primaryColor)) {
    const root = document.documentElement.style;
    root.setProperty('--primary', s.primaryColor);
    root.setProperty('--primary-dark', s.primaryColor);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.primaryColor);
  }

  renderAnnouncement(s.announcement);

  if (s.footerNote) {
    const f = document.querySelector('.site-footer');
    if (f && !f.querySelector('.footer-note')) f.append(el('p', { class: 'footer-note muted' }, s.footerNote));
  }
}

function renderAnnouncement(text) {
  document.getElementById('app-banner')?.remove();
  if (!text || !text.trim()) return;
  if (sessionStorage.getItem('portail.bannerDismissed') === text) return;
  const banner = el('div', { id: 'app-banner', class: 'app-banner', role: 'status' }, [
    el('span', { class: 'ab-text' }, text),
    el('button', { class: 'ab-close', type: 'button', 'aria-label': 'Fermer l\'annonce',
      onclick: () => { sessionStorage.setItem('portail.bannerDismissed', text); banner.remove(); } }, '✕'),
  ]);
  document.querySelector('.site-header')?.insertAdjacentElement('afterend', banner);
}

function welcomeCard() {
  const s = app.settings || {};
  if (!s.welcomeTitle && !s.welcomeText) return null;
  return el('div', { class: 'welcome-card' }, [
    s.welcomeTitle ? el('h2', { style: { marginTop: 0 } }, s.welcomeTitle) : null,
    s.welcomeText ? el('p', { style: { marginBottom: 0 } }, s.welcomeText) : null,
  ]);
}

function indexAttempts(attempts) {
  app.doneByActivity = {};
  for (const a of attempts) {
    const pct = a.maxScore ? Math.round((100 * a.score) / a.maxScore) : null;
    app.markDone(a.activity, pct);
    if (pct == null) app.doneByActivity[a.activity].bestPct = null;
  }
}

function updateIdentityChip() {
  const chip = document.getElementById('identity-chip');
  if (app.code) { chip.hidden = false; chip.textContent = app.code; } else { chip.hidden = true; }
}

// =====================================================================
//  Routeur
// =====================================================================

function currentRoute() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const parts = hash.split('/').filter(Boolean);
  if (parts[0] === 'glossaire') return { name: 'glossaire' };
  if (parts[0] === 'outils') return { name: 'outils' };
  if (parts[0] === 'convertisseur') return { name: 'convertisseur' };
  if (parts[0] === 'mot-de-passe') return { name: 'motdepasse' };
  if (parts[0] === 'arnaque') return { name: 'arnaque' };
  if (parts[0] === 'demarches') return { name: 'demarches' };
  if (parts[0] === 'presenter') return { name: 'presenter', slug: parts[1] ? decodeURIComponent(parts[1]) : null };
  if (parts[0] === 'profil') return { name: 'profil' };
  if (parts[0] === 'activite' && parts[1]) return { name: 'activity', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'lecon' && parts[1]) return { name: 'lesson', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'parcours' && parts[1]) return { name: 'parcours', slug: decodeURIComponent(parts[1]) };
  return { name: 'home' };
}

function setActiveNav(name) {
  document.querySelectorAll('.nav-link').forEach((l) => l.classList.toggle('is-active', l.dataset.nav === name));
}

async function render() {
  app.clearTimer();
  if (app._prKey) { window.removeEventListener('keydown', app._prKey); app._prKey = null; }
  const route = currentRoute();
  document.body.classList.toggle('mode-presenter', route.name === 'presenter');
  // Mode présentation (vidéoprojecteur) : outil formateur, sans code.
  if (route.name === 'presenter') { await renderPresenter(route.slug); setActiveNav(null); return; }
  // Ressources et outils : accessibles même sans code.
  if (route.name === 'glossaire') { await renderGlossary(); setActiveNav('glossaire'); return; }
  if (route.name === 'outils') { renderToolsHub(); setActiveNav('outils'); return; }
  if (route.name === 'convertisseur') { renderConverter(); setActiveNav('outils'); return; }
  if (route.name === 'motdepasse') { renderPasswordTool(); setActiveNav('outils'); return; }
  if (route.name === 'arnaque') { renderScamTool(); setActiveNav('outils'); return; }
  if (route.name === 'demarches') { renderDemarches(); setActiveNav('outils'); return; }
  if (!app.code) { renderOnboarding(); setActiveNav(null); return; }
  if (route.name === 'profil') { renderProfile(); setActiveNav('profil'); return; }
  if (route.name === 'activity') { await renderActivity(route.slug); setActiveNav('home'); return; }
  if (route.name === 'lesson') { await renderLesson(route.slug); setActiveNav('home'); return; }
  if (route.name === 'parcours') { await renderParcours(route.slug); setActiveNav('home'); return; }
  renderHome(); setActiveNav('home');
}

// =====================================================================
//  Onboarding
// =====================================================================

function renderOnboarding() {
  mount(el('div', { class: 'onboard stack' }, [
    welcomeCard(),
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
    el('p', { class: 'center muted', style: { marginTop: '1.4rem' } }, [
      'Un mot du numérique vous intimide ? ',
      el('a', { href: '#/glossaire' }, '📖 Feuilletez le glossaire'),
      ' (sans inscription).',
    ]),
  ]));
}

async function handleCreate(ev) {
  const btn = ev.currentTarget;
  btn.disabled = true; btn.textContent = 'Création…';
  try {
    const { code } = await api.createLearner(null);
    app.code = code; setStoredCode(code); app.doneByActivity = {};
    updateIdentityChip(); renderCodeReveal(code);
  } catch {
    toast('Impossible de créer le code. Réessaie.');
    btn.disabled = false; btn.textContent = "🚀 C'est parti, créer mon code";
  }
}

function renderCodeReveal(code) {
  mount(el('div', { class: 'onboard stack center' }, [
    el('div', { class: 'hero-emoji', 'aria-hidden': 'true' }, '🎉'),
    el('h1', {}, 'Voici ton code anonyme'),
    el('p', { class: 'lead' }, 'Note-le quelque part : il te permettra de retrouver ta progression.'),
    el('div', { class: 'code-display' }, code),
    el('div', {}, [el('button', { class: 'btn secondary', onclick: () => copyCode(code) }, '📋 Copier mon code')]),
    el('div', { class: 'info-card' }, [
      el('p', { style: { margin: 0 } },
        '💡 Sur cet appareil, ton code est mémorisé automatiquement. '
        + "Sur un autre appareil, saisis-le via « J'ai déjà un code »."),
    ]),
    el('button', { class: 'btn lg', onclick: () => { location.hash = '#/'; render(); } }, 'Découvrir les activités →'),
  ]));
}

function showResume() {
  const zone = document.getElementById('resume-zone');
  if (!zone || zone.dataset.open) return;
  zone.dataset.open = '1';
  const input = el('input', { type: 'text', placeholder: 'Ex. Renard-Bleu-742', autocomplete: 'off', 'aria-label': 'Mon code anonyme' });
  const submit = async () => {
    const value = input.value.trim();
    if (!value) return;
    submitBtn.disabled = true;
    try {
      const data = await api.resumeLearner(value);
      app.code = data.code; setStoredCode(data.code); indexAttempts(data.attempts || []);
      updateIdentityChip(); toast('Bon retour, ' + data.code + ' !');
      location.hash = '#/'; render();
    } catch (err) { submitBtn.disabled = false; toast(err.status === 404 ? 'Ce code est inconnu.' : 'Erreur, réessaie.'); }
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
  if (navigator.clipboard) navigator.clipboard.writeText(code).then(() => toast('Code copié ✅'), () => toast(code));
  else toast(code);
}

// =====================================================================
//  Accueil (catalogue)
// =====================================================================

function renderHome() {
  app.activeParcours = null;
  const themes = app.catalog.themes || [];
  const filterOf = (x) => app.activeFilter === 'all' || x.theme === app.activeFilter;

  const filters = el('div', { class: 'theme-filters' });
  filters.append(makePill('all', { icon: '🌈', label: 'Tout', short: 'Tout', color: '#4f46e5' }));
  for (const t of themes) filters.append(makePill(t.id, t));

  const parcours = (app.catalog.parcours || []).filter(filterOf);
  const activities = (app.catalog.activities || []).filter(filterOf);
  const lessons = (app.catalog.lessons || []).filter(filterOf);

  const sections = [];
  if (parcours.length) {
    sections.push(el('h2', { class: 'section-title' }, '🛤️ Parcours guidés'));
    sections.push(el('div', { class: 'activity-grid' }, parcours.map(parcoursCard)));
  }
  sections.push(el('h2', { class: 'section-title' }, '🎮 Activités'));
  sections.push(activities.length
    ? el('div', { class: 'activity-grid' }, activities.map(activityCard))
    : el('p', { class: 'empty-state' }, 'Aucune activité dans cette thématique.'));
  if (lessons.length) {
    sections.push(el('h2', { class: 'section-title' }, '📚 Leçons & tutos'));
    sections.push(el('div', { class: 'activity-grid' }, lessons.map(lessonCard)));
  }

  mount(el('div', { class: 'stack' }, [
    welcomeCard(),
    el('h1', {}, 'Choisis ton aventure 🎮'),
    el('p', { class: 'lead' }, "Parcours, quiz, escape games, défis, simulateurs et leçons pour apprendre en t'amusant."),
    el('div', { class: 'tools-callouts' }, [
      el('a', { class: 'glossary-callout', href: '#/glossaire' }, [
        el('span', { class: 'gc-icon', 'aria-hidden': 'true' }, '📖'),
        el('span', { class: 'gc-text' }, [
          el('strong', {}, 'Un mot vous échappe ?'),
          ' Le glossaire : tous les termes du numérique, simplement.',
        ]),
        el('span', { class: 'gc-go', 'aria-hidden': 'true' }, '→'),
      ]),
      el('a', { class: 'glossary-callout', href: '#/outils' }, [
        el('span', { class: 'gc-icon', 'aria-hidden': 'true' }, '🧰'),
        el('span', { class: 'gc-text' }, [
          el('strong', {}, 'Besoin d\'un coup de main ?'),
          ' Les outils : poids des fichiers, mot de passe, arnaques, démarches.',
        ]),
        el('span', { class: 'gc-go', 'aria-hidden': 'true' }, '→'),
      ]),
    ]),
    filters, ...sections,
  ]));
}

function makePill(id, theme) {
  const pressed = app.activeFilter === id;
  return el('button', {
    class: 'theme-pill', 'aria-pressed': String(pressed),
    style: { '--pill-color': theme.color },
    onclick: () => { app.activeFilter = id; renderHome(); },
  }, [el('span', { 'aria-hidden': 'true' }, theme.icon), theme.short || theme.label]);
}

function activityCard(a) {
  const theme = app.themeOf(a.theme);
  const done = app.doneByActivity[a.slug];
  return el('a', {
    class: 'activity-card', href: `#/activite/${encodeURIComponent(a.slug)}`, style: { '--accent': theme.color },
  }, [
    el('div', { class: 'card-icon', 'aria-hidden': 'true' }, a.icon || theme.icon),
    el('h3', {}, a.title),
    el('p', {}, a.description || ''),
    el('div', { class: 'card-meta' }, [
      el('span', { class: 'badge' }, [el('span', { class: 'type-tag', style: { color: theme.color } }, TYPE_LABEL[a.type] || a.type)]),
      el('span', { class: 'badge' }, `${theme.icon} ${theme.short || theme.label}`),
      a.timeLimitSeconds ? el('span', { class: 'badge' }, `⏱️ chrono ${Math.round(a.timeLimitSeconds / 60)} min`) : null,
      a.estimatedMinutes ? el('span', { class: 'badge' }, `~${a.estimatedMinutes} min`) : null,
    ]),
    done ? el('div', { class: 'card-done' }, done.bestPct != null ? `✓ Déjà fait — record ${done.bestPct}%` : '✓ Déjà fait') : null,
  ]);
}

function lessonCard(l) {
  const theme = app.themeOf(l.theme);
  const cat = CAT_LABEL[l.category] || CAT_LABEL.lecon;
  const done = app.doneByActivity[l.slug];
  return el('a', {
    class: 'activity-card', href: `#/lecon/${encodeURIComponent(l.slug)}`, style: { '--accent': theme.color },
  }, [
    el('div', { class: 'card-icon', 'aria-hidden': 'true' }, l.icon || cat.i),
    el('h3', {}, l.title),
    el('p', {}, l.description || ''),
    el('div', { class: 'card-meta' }, [
      el('span', { class: 'badge' }, `${cat.i} ${cat.t}`),
      el('span', { class: 'badge' }, `${theme.icon} ${theme.short || theme.label}`),
      l.estimatedMinutes ? el('span', { class: 'badge' }, `~${l.estimatedMinutes} min`) : null,
    ]),
    done ? el('div', { class: 'card-done' }, '✓ Lu') : null,
  ]);
}

function parcoursCard(p) {
  const theme = app.themeOf(p.theme);
  return el('a', {
    class: 'activity-card parcours-card', href: `#/parcours/${encodeURIComponent(p.slug)}`, style: { '--accent': theme.color },
  }, [
    el('div', { class: 'card-icon', 'aria-hidden': 'true' }, p.icon || '🛤️'),
    el('h3', {}, p.title),
    el('p', {}, p.description || ''),
    el('div', { class: 'card-meta' }, [
      el('span', { class: 'badge', style: { color: theme.color } }, 'Parcours guidé'),
      el('span', { class: 'badge' }, `${theme.icon} ${theme.short || theme.label}`),
      el('span', { class: 'badge' }, `${p.steps} étape${p.steps > 1 ? 's' : ''}`),
    ]),
  ]);
}

// =====================================================================
//  Navigation de parcours (bandeau sur les pages membres)
// =====================================================================

function itemHash(it) { return (it.kind === 'lesson' ? '#/lecon/' : '#/activite/') + encodeURIComponent(it.slug); }
function inParcours(slug) { return app.activeParcours && app.activeParcours.items.some((it) => it.slug === slug); }
function backHash(slug) { return inParcours(slug) ? `#/parcours/${encodeURIComponent(app.activeParcours.slug)}` : '#/'; }

function parcoursNav(slug) {
  if (!inParcours(slug)) return null;
  const p = app.activeParcours;
  const idx = p.items.findIndex((it) => it.slug === slug);
  const prev = p.items[idx - 1], next = p.items[idx + 1];
  return el('div', { class: 'parcours-nav' }, [
    el('a', { class: 'pn-title', href: `#/parcours/${encodeURIComponent(p.slug)}` },
      `🛤️ ${p.title} · étape ${idx + 1}/${p.items.length}`),
    el('span', { class: 'spacer' }),
    prev ? el('a', { class: 'btn ghost', href: itemHash(prev) }, '←') : null,
    next ? el('a', { class: 'btn secondary', href: itemHash(next) }, 'Étape suivante →') : null,
  ]);
}

// =====================================================================
//  Page d'une activité (avec chronomètre)
// =====================================================================

function fmtTime(s) {
  s = Math.max(0, s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function startTimer(seconds, onExpire) {
  app.clearTimer();
  const badge = el('div', { class: 'timer-badge' }, `⏱️ ${fmtTime(seconds)}`);
  let remaining = seconds;
  app.timer = setInterval(() => {
    remaining--;
    badge.textContent = `⏱️ ${fmtTime(remaining)}`;
    if (remaining <= 10) badge.classList.add('urgent');
    if (remaining <= 0) {
      app.clearTimer();
      badge.classList.add('expired');
      badge.textContent = '⏰ Temps écoulé';
      toast('⏰ Temps écoulé !');
      onExpire();
    }
  }, 1000);
  return badge;
}

async function renderActivity(slug) {
  mount(el('p', { class: 'empty-state' }, 'Chargement…'));
  let activity;
  try { activity = await api.getActivity(slug); }
  catch {
    mount(el('div', { class: 'stack' }, [
      el('p', { class: 'empty-state' }, 'Activité introuvable.'),
      el('a', { class: 'btn secondary', href: '#/' }, '← Retour aux activités'),
    ]));
    return;
  }
  const engine = engines[activity.type];
  if (!engine) { mount(el('p', { class: 'empty-state' }, `Type non pris en charge : ${activity.type}`)); return; }

  const startedAt = new Date().toISOString();
  let exposed = {};
  const ctx = {
    app, confetti, theme: app.themeOf(activity.theme),
    track: (type, data) => app.track(type, { activity: activity.slug, theme: activity.theme, data }),
    complete: (result) => app.completeActivity(activity, { ...result, startedAt }),
    goHome: () => { location.hash = backHash(slug); },
    restart: () => renderActivity(slug),
    expose: (a) => { exposed = a; },
    stopTimer: () => app.clearTimer(),
  };
  app.track('activity_started', { activity: activity.slug, theme: activity.theme });

  const node = engine.render(activity, ctx);

  const topbar = el('div', { class: 'activity-topbar' }, [
    el('a', { class: 'back-link', href: backHash(slug) }, inParcours(slug) ? '← Parcours' : '← Toutes les activités'),
    el('span', { class: 'spacer' }),
  ]);
  if (activity.timeLimitSeconds > 0 && exposed.timeUp) {
    topbar.append(startTimer(activity.timeLimitSeconds, exposed.timeUp));
  }

  mount(el('div', {}, [parcoursNav(slug), topbar, node]));
}

// =====================================================================
//  Page d'une leçon
// =====================================================================

async function renderLesson(slug) {
  mount(el('p', { class: 'empty-state' }, 'Chargement…'));
  let l;
  try { l = await api.getLesson(slug); }
  catch {
    mount(el('div', { class: 'stack' }, [
      el('p', { class: 'empty-state' }, 'Leçon introuvable.'),
      el('a', { class: 'btn secondary', href: '#/' }, '← Retour'),
    ]));
    return;
  }
  const ctx = {
    theme: app.themeOf(l.theme),
    track: (type, data) => app.track(type, { activity: l.slug, theme: l.theme, data }),
    complete: () => app.completeLesson(l),
  };
  app.track('lesson_opened', { activity: l.slug, theme: l.theme });
  mount(el('div', {}, [
    parcoursNav(slug),
    el('div', { class: 'activity-topbar' }, [el('a', { class: 'back-link', href: backHash(slug) }, inParcours(slug) ? '← Parcours' : '← Retour')]),
    lesson.render(l, ctx),
  ]));
}

// =====================================================================
//  Page d'un parcours
// =====================================================================

async function renderParcours(slug) {
  mount(el('p', { class: 'empty-state' }, 'Chargement…'));
  let p;
  try { p = await api.getParcours(slug); }
  catch {
    mount(el('div', { class: 'stack' }, [
      el('p', { class: 'empty-state' }, 'Parcours introuvable.'),
      el('a', { class: 'btn secondary', href: '#/' }, '← Retour'),
    ]));
    return;
  }
  app.activeParcours = p;
  const theme = app.themeOf(p.theme);
  const total = p.items.length;
  const done = p.items.filter((it) => app.doneByActivity[it.slug]);
  const pct = total ? Math.round((100 * done.length) / total) : 0;
  const nextItem = p.items.find((it) => !app.doneByActivity[it.slug]) || p.items[0];

  const list = el('ol', { class: 'parcours-steps' }, p.items.map((it, i) => {
    const isDone = !!app.doneByActivity[it.slug];
    const t = app.themeOf(it.theme);
    const kindLabel = it.kind === 'lesson'
      ? (CAT_LABEL[it.category] || CAT_LABEL.lecon).t
      : (TYPE_LABEL[it.type] || 'Activité');
    return el('li', { class: 'parcours-step' + (isDone ? ' done' : '') }, [
      el('a', { class: 'pstep-link', href: itemHash(it) }, [
        el('span', { class: 'pstep-num' }, isDone ? '✓' : String(i + 1)),
        el('span', { class: 'pstep-icon', 'aria-hidden': 'true' }, it.icon || t.icon),
        el('span', { class: 'pstep-body' }, [
          el('strong', {}, it.title || it.refSlug),
          el('span', { class: 'muted', style: { fontSize: '0.85rem' } }, kindLabel + (isDone ? ' · terminé' : '')),
        ]),
        el('span', { class: 'pstep-go' }, '→'),
      ]),
    ]);
  }));

  mount(el('div', { class: 'stack' }, [
    el('a', { class: 'back-link', href: '#/' }, '← Toutes les aventures'),
    el('div', { class: 'activity-header' }, [
      el('div', { class: 'big-icon', 'aria-hidden': 'true' }, p.icon || '🛤️'),
      el('div', {}, [
        el('h1', {}, p.title),
        el('span', { class: 'badge', style: { borderColor: theme.color, color: theme.color } }, `${theme.icon} ${theme.label}`),
      ]),
    ]),
    p.description ? el('p', { class: 'lead' }, p.description) : null,
    el('div', { class: 'progress' }, el('span', { style: { width: pct + '%' } })),
    el('p', { class: 'progress-label' }, `${done.length} / ${total} étape(s) terminée(s) — ${pct}%`),
    el('div', { class: 'actions-row' }, [
      el('a', { class: 'btn lg', href: itemHash(nextItem) },
        done.length === 0 ? '🚀 Commencer le parcours' : done.length === total ? '🔁 Revoir le parcours' : '▶️ Continuer'),
    ]),
    list,
  ]));
}

// =====================================================================
//  Glossaire du numérique
// =====================================================================

const gloss = { categories: [], terms: [], q: '', mode: 'az', loaded: false };

async function renderGlossary() {
  app.activeParcours = null;
  if (!gloss.loaded) {
    mount(el('p', { class: 'empty-state' }, 'Chargement du glossaire…'));
    try {
      const data = await api.getGlossary();
      gloss.categories = data.categories || [];
      gloss.terms = data.terms || [];
      gloss.loaded = true;
    } catch {
      mount(el('div', { class: 'stack' }, [
        el('p', { class: 'empty-state' }, 'Glossaire indisponible pour le moment.'),
        el('a', { class: 'btn secondary', href: '#/' }, '← Retour'),
      ]));
      return;
    }
  }
  paintGlossary();
}

function catMeta(id) {
  return gloss.categories.find((c) => c.id === id) || { id, label: 'Autres', icon: '•', color: '#64748b' };
}

function termMatches(t, q) {
  if (!q) return true;
  const hay = normalizeText([t.term, t.definition, t.example, (t.aliases || []).join(' ')].join(' '));
  return q.split(' ').every((word) => hay.includes(word));
}

function firstLetter(term) {
  const n = normalizeText(term).toUpperCase();
  const c = n.charAt(0);
  return c >= 'A' && c <= 'Z' ? c : '#';
}

function glossaryTermCard(t) {
  const c = catMeta(t.category);
  const speaker = canSpeak()
    ? el('button', { class: 'gt-speak no-print', type: 'button', title: 'Écouter', 'aria-label': `Écouter la définition de ${t.term}`,
        onclick: () => speak(`${t.term}. ${t.definition}. ${t.example || ''}`) }, '🔊')
    : null;
  return el('article', { class: 'glossary-term', id: 'term-' + t.slug }, [
    el('div', { class: 'gt-head' }, [
      el('h3', {}, t.term),
      el('span', { class: 'gt-head-right' }, [speaker, el('span', { class: 'gt-cat', style: { '--cat': c.color } }, `${c.icon} ${c.label}`)]),
    ]),
    el('p', { class: 'gt-def' }, t.definition),
    t.example ? el('p', { class: 'gt-ex' }, [el('span', { class: 'gt-ex-icon', 'aria-hidden': 'true' }, '💡 '), t.example]) : null,
    (t.aliases && t.aliases.length)
      ? el('p', { class: 'gt-alias' }, [el('span', { class: 'muted' }, 'Aussi appelé : '), t.aliases.join(', ')])
      : null,
  ]);
}

function paintGlossary() {
  const input = el('input', {
    type: 'search', value: gloss.q, placeholder: 'Rechercher un mot (ex. cookie, cloud, RGPD…)',
    'aria-label': 'Rechercher un terme', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
  });
  const list = el('div', { class: 'glossary-list' });
  const alpha = el('div', { class: 'glossary-alpha' });
  const count = el('span', { class: 'glossary-count muted' });

  function build() {
    clear(list); clear(alpha);
    const q = normalizeText(gloss.q);
    const terms = gloss.terms.filter((t) => termMatches(t, q));
    count.textContent = `${terms.length} terme${terms.length > 1 ? 's' : ''}`;

    if (!terms.length) {
      alpha.hidden = true;
      list.append(el('p', { class: 'empty-state' }, `Aucun terme ne correspond à « ${gloss.q} ».`));
      return;
    }

    if (gloss.mode === 'az') {
      alpha.hidden = false;
      const groups = new Map();
      for (const t of terms) {
        const L = firstLetter(t.term);
        if (!groups.has(L)) groups.set(L, []);
        groups.get(L).push(t);
      }
      const letters = [...groups.keys()].sort();
      for (const L of letters) {
        alpha.append(el('button', {
          class: 'galpha-link', type: 'button',
          onclick: () => document.getElementById('glo-' + L)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        }, L));
      }
      for (const L of letters) {
        list.append(el('h2', { class: 'glossary-letter', id: 'glo-' + L }, L));
        list.append(el('div', { class: 'glossary-grid' }, groups.get(L).map(glossaryTermCard)));
      }
    } else {
      alpha.hidden = true;
      for (const c of gloss.categories) {
        const inCat = terms.filter((t) => t.category === c.id);
        if (!inCat.length) continue;
        list.append(el('h2', { class: 'glossary-letter glossary-cat', style: { '--cat': c.color } }, `${c.icon} ${c.label}`));
        list.append(el('div', { class: 'glossary-grid' }, inCat.map(glossaryTermCard)));
      }
      const known = new Set(gloss.categories.map((c) => c.id));
      const others = terms.filter((t) => !known.has(t.category));
      if (others.length) {
        list.append(el('h2', { class: 'glossary-letter' }, '• Autres'));
        list.append(el('div', { class: 'glossary-grid' }, others.map(glossaryTermCard)));
      }
    }
  }

  input.addEventListener('input', () => { gloss.q = input.value; build(); });

  const azBtn = el('button', { class: 'gtoggle', type: 'button', onclick: () => { gloss.mode = 'az'; setMode(); build(); } }, 'A → Z');
  const catBtn = el('button', { class: 'gtoggle', type: 'button', onclick: () => { gloss.mode = 'cat'; setMode(); build(); } }, 'Par thème');
  function setMode() {
    azBtn.classList.toggle('active', gloss.mode === 'az');
    catBtn.classList.toggle('active', gloss.mode === 'cat');
    azBtn.setAttribute('aria-pressed', String(gloss.mode === 'az'));
    catBtn.setAttribute('aria-pressed', String(gloss.mode === 'cat'));
  }
  setMode();

  mount(el('div', { class: 'stack glossary' }, [
    el('h1', {}, '📖 Le glossaire du numérique'),
    el('p', { class: 'lead' },
      "Tous les mots du numérique, expliqués simplement et avec des images du quotidien. "
      + "Pas de jargon : si un terme vous intimide, il est sûrement ici, sans piège."),
    el('div', { class: 'glossary-search no-print' }, [el('span', { class: 'gs-icon', 'aria-hidden': 'true' }, '🔎'), input]),
    el('div', { class: 'glossary-toolbar no-print' }, [
      el('div', { class: 'gtoggle-group', role: 'group', 'aria-label': "Mode d'affichage" }, [azBtn, catBtn]),
      count,
      el('button', { class: 'btn ghost', type: 'button', title: 'Imprimer la liste affichée', onclick: () => window.print() }, '🖨️ Imprimer'),
    ]),
    alpha,
    list,
  ]));
  build();
}

// =====================================================================
//  Convertisseur de poids de fichiers
// =====================================================================

function round2(n) { return Math.round(n * 100) / 100; }

function sizeScale(octets) {
  const active = sizeTier(octets);
  return el('div', { class: 'size-scale', role: 'img', 'aria-label': `Niveau : ${active.label}` },
    TIERS.map((t) => el('div', {
      class: 'scale-seg' + (t.id === active.id ? ' active' : ''), style: { '--tier': t.color },
    }, [
      el('span', { class: 'ss-label' }, t.label),
      el('span', { class: 'ss-range' }, t.range),
    ])));
}

function renderConverter() {
  app.activeParcours = null;

  const input = el('input', {
    type: 'number', min: '0', step: 'any', value: '1', inputmode: 'decimal',
    'aria-label': 'Valeur à convertir',
  });
  const unitSel = el('select', { 'aria-label': 'Unité de départ' },
    UNITS.map((u) => el('option', { value: u.id, selected: u.id === 'Go' }, u.id === 'o' ? 'octets' : `${u.id} (${u.label})`)));
  const out = el('div', { class: 'conv-result', 'aria-live': 'polite' });

  function update() {
    const octets = toOctets(input.value, unitSel.value);
    const tier = sizeTier(octets);
    clear(out);
    out.append(
      el('div', { class: 'conv-verdict', style: { '--tier': tier.color } }, [
        el('span', { class: 'cv-dot', 'aria-hidden': 'true' }),
        el('div', {}, [
          el('strong', {}, `${tier.label}`),
          el('span', {}, ` — ${humanizeOctets(octets)}`),
          el('p', { class: 'muted', style: { margin: '0.2rem 0 0' } }, tier.hint),
        ]),
      ]),
      sizeScale(octets),
      el('h3', { class: 'section-title', style: { fontSize: '1rem' } }, 'Équivalences'),
      el('div', { class: 'table-wrap' }, el('table', { class: 'data conv-table' },
        el('tbody', {}, UNITS.map((u) => el('tr', {}, [
          el('td', {}, u.id === 'o' ? 'octets' : `${u.label} (${u.id})`),
          el('td', { class: 'num-cell' }, formatNumber(octets / u.factor)),
        ]))))),
    );
  }
  input.addEventListener('input', update);
  unitSel.addEventListener('change', update);

  function setFrom(octets) {
    const u = bestUnit(octets);
    input.value = String(round2(octets / u.factor));
    unitSel.value = u.id;
    update();
    out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  const examples = el('div', { class: 'conv-examples' }, EXAMPLES.map((ex) => {
    const tier = sizeTier(ex.octets);
    return el('button', {
      class: 'conv-example', type: 'button', style: { '--tier': tier.color },
      onclick: () => setFrom(ex.octets),
    }, [
      el('span', { class: 'ce-icon', 'aria-hidden': 'true' }, ex.icon),
      el('span', { class: 'ce-label' }, ex.label),
      el('span', { class: 'ce-size' }, humanizeOctets(ex.octets)),
    ]);
  }));

  mount(el('div', { class: 'stack converter' }, [
    el('h1', {}, '🧮 Convertisseur de poids de fichiers'),
    el('p', { class: 'lead' },
      "Un fichier se mesure en octets. Mille octets font un kilo-octet (Ko), mille Ko un méga-octet (Mo), "
      + "mille Mo un giga-octet (Go)… Tapez une valeur : la conversion et le « niveau » s'affichent en direct."),

    el('div', { class: 'conv-card' }, [
      el('div', { class: 'conv-input-row' }, [
        el('div', { class: 'field', style: { margin: 0, flex: '1 1 140px' } }, [el('label', {}, 'Valeur'), input]),
        el('div', { class: 'field', style: { margin: 0, flex: '1 1 160px' } }, [el('label', {}, 'Unité'), unitSel]),
      ]),
      out,
    ]),

    el('h2', { class: 'section-title' }, '📦 Repères concrets (cliquez pour tester)'),
    examples,

    el('div', { class: 'info-card' }, [
      el('p', { style: { margin: 0 } },
        "💡 Bon à savoir : la plupart des messageries refusent les pièces jointes de plus de ~25 Mo. "
        + "Pour un fichier plus lourd, passez par un lien de partage (cloud)."),
    ]),
    el('p', { class: 'muted', style: { fontSize: '0.85rem' } },
      "Note : ici 1 Ko = 1000 octets (convention courante). Les appareils comptent parfois par 1024 ; "
      + "l'écart reste faible et ne change pas l'ordre de grandeur."),
    el('p', {}, el('a', { href: '#/glossaire' }, '📖 Voir aussi le glossaire du numérique')),
  ]));

  update();
}

// =====================================================================
//  Outils pratiques (hub + mot de passe + arnaque + démarches)
// =====================================================================

function toolCard(t) {
  return el('a', { class: 'activity-card', href: t.href, style: { '--accent': t.color } }, [
    el('div', { class: 'card-icon', 'aria-hidden': 'true' }, t.icon),
    el('h3', {}, t.title),
    el('p', {}, t.desc),
  ]);
}

function renderToolsHub() {
  app.activeParcours = null;
  const tools = [
    { href: '#/glossaire', icon: '📖', title: 'Glossaire du numérique', desc: 'Tous les mots du numérique, expliqués simplement et avec des images.', color: '#a855f7' },
    { href: '#/convertisseur', icon: '🧮', title: 'Poids des fichiers', desc: 'Convertir Ko, Mo, Go… et voir si un fichier est gros ou léger.', color: '#3b82f6' },
    { href: '#/mot-de-passe', icon: '🔑', title: 'Tester un mot de passe', desc: "Voir s'il est solide (rien n'est envoyé) et en générer un facile à retenir.", color: '#ef4444' },
    { href: '#/arnaque', icon: '🎣', title: 'Est-ce une arnaque ?', desc: 'Quelques questions pour démasquer un mail ou un SMS piégé.', color: '#f59e0b' },
    { href: '#/demarches', icon: '🏛️', title: 'Mes démarches en ligne', desc: 'Les vrais sites officiels : impôts, CAF, Ameli, ANTS…', color: '#14b8a6' },
  ];
  mount(el('div', { class: 'stack' }, [
    el('h1', {}, '🧰 Outils pratiques'),
    el('p', { class: 'lead' }, "Des petits outils du quotidien, simples et sûrs : rien de ce que tu saisis (texte, mot de passe…) n'est envoyé sur Internet."),
    el('div', { class: 'activity-grid' }, tools.map(toolCard)),
  ]));
}

function renderPasswordTool() {
  app.activeParcours = null;
  const input = el('input', {
    type: 'password', placeholder: 'Tape un mot de passe à tester…', 'aria-label': 'Mot de passe à tester',
    autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
  });
  const showBtn = el('button', { class: 'btn ghost', type: 'button', 'aria-label': 'Afficher ou masquer' }, '👁️');
  showBtn.addEventListener('click', () => { input.type = input.type === 'password' ? 'text' : 'password'; input.focus(); });

  const bar = el('span');
  const meter = el('div', { class: 'pw-meter', 'aria-hidden': 'true' }, bar);
  const label = el('strong', { class: 'pw-label' }, '—');
  const crack = el('p', { class: 'muted', style: { margin: '0.3rem 0 0' } }, '');
  const tips = el('ul', { class: 'pw-tips' });
  const WIDTHS = [12, 32, 56, 80, 100];

  function update() {
    const r = strength(input.value);
    bar.style.width = (input.value ? WIDTHS[r.score] : 0) + '%';
    bar.style.background = r.color;
    label.textContent = r.label;
    label.style.color = r.color;
    crack.textContent = r.crack;
    clear(tips);
    for (const t of r.tips) tips.append(el('li', {}, t));
  }
  input.addEventListener('input', update);

  const genOut = el('input', { type: 'text', readonly: true, class: 'pw-gen-out', 'aria-label': 'Phrase de passe générée', placeholder: '(clique sur Générer)' });
  const copyBtn = el('button', { class: 'btn secondary', type: 'button' }, '📋 Copier');
  copyBtn.addEventListener('click', () => {
    if (!genOut.value) return;
    if (navigator.clipboard) navigator.clipboard.writeText(genOut.value).then(() => toast('Copié ✅'), () => toast(genOut.value));
    else toast(genOut.value);
  });
  const genBtn = el('button', { class: 'btn', type: 'button' }, '🎲 Générer une phrase de passe');
  genBtn.addEventListener('click', () => { const p = generatePassphrase(4); genOut.value = p; input.type = 'text'; input.value = p; update(); });

  update();
  mount(el('div', { class: 'stack' }, [
    el('h1', {}, '🔑 Tester un mot de passe'),
    el('div', { class: 'info-card' }, [el('p', { style: { margin: 0 } }, "🔒 100 % privé : ton mot de passe reste sur ton appareil, il n'est jamais envoyé ni enregistré.")]),
    el('div', { class: 'conv-card' }, [
      el('div', { class: 'pw-input-row' }, [input, showBtn]),
      meter,
      el('p', { style: { margin: '0.4rem 0 0' } }, ['Niveau : ', label]),
      crack,
      tips,
    ]),
    el('h2', { class: 'section-title' }, '🎲 Besoin d\'un bon mot de passe ?'),
    el('p', {}, "Une « phrase de passe » faite de plusieurs mots est à la fois solide et facile à retenir."),
    el('div', { class: 'conv-card' }, [
      el('div', { class: 'pw-input-row' }, [genOut, copyBtn]),
      el('div', { style: { marginTop: '0.6rem' } }, [genBtn]),
    ]),
    el('p', {}, el('a', { href: '#/lecon/lecon-mot-de-passe' }, '📖 Voir la leçon « Créer un mot de passe vraiment solide »')),
  ]));
}

function renderScamTool() {
  app.activeParcours = null;
  const answers = {};
  const verdict = el('div', { class: 'scam-verdict' });

  function update() {
    const r = assessScam(answers);
    clear(verdict);
    verdict.append(el('div', { class: 'conv-verdict', style: { '--tier': r.color } }, [
      el('span', { class: 'cv-dot', 'aria-hidden': 'true' }),
      el('div', {}, [el('strong', {}, r.level), el('p', { class: 'muted', style: { margin: '0.2rem 0 0' } }, r.summary)]),
    ]));
  }

  const rows = SCAM_Q.map((q) => {
    const yes = el('button', { class: 'seg', type: 'button' }, 'Oui');
    const no = el('button', { class: 'seg', type: 'button' }, 'Non');
    const set = (v) => { answers[q.id] = v; yes.classList.toggle('on', v === true); no.classList.toggle('on', v === false); update(); };
    yes.addEventListener('click', () => set(true));
    no.addEventListener('click', () => set(false));
    return el('div', { class: 'scam-q' }, [el('p', {}, q.text), el('div', { class: 'seg-group' }, [yes, no])]);
  });

  update();
  mount(el('div', { class: 'stack' }, [
    el('h1', {}, '🎣 Est-ce une arnaque ?'),
    el('p', { class: 'lead' }, "Réponds à ces questions sur le message reçu (mail, SMS, appel). Le verdict se met à jour en direct. Rien n'est enregistré."),
    verdict,
    el('div', { class: 'stack' }, rows),
    el('div', { class: 'info-card' }, [el('strong', {}, 'Les bons réflexes'), el('ul', {}, SCAM_ADVICE.map((a) => el('li', {}, a)))]),
    el('div', { class: 'info-card' }, [
      el('strong', {}, 'Signaler / se faire aider'),
      el('ul', {}, SCAM_REPORT.map((r) => el('li', {}, r.url
        ? [el('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.label), ' — ' + r.detail]
        : `${r.label} — ${r.detail}`))),
    ]),
  ]));
}

function renderDemarches() {
  app.activeParcours = null;
  const groups = DEMARCHES.map((g) => el('section', { class: 'stack', style: { gap: '0.6rem' } }, [
    el('h2', { class: 'section-title' }, g.category),
    el('div', { class: 'activity-grid' }, g.items.map((it) =>
      el('a', { class: 'activity-card', href: it.url, target: '_blank', rel: 'noopener noreferrer', style: { '--accent': '#14b8a6' } }, [
        el('div', { class: 'card-icon', 'aria-hidden': 'true' }, it.icon),
        el('h3', {}, it.name),
        el('p', {}, it.desc),
        el('span', { class: 'card-done' }, '🔗 site officiel'),
      ]))),
  ]));
  mount(el('div', { class: 'stack' }, [
    el('h1', {}, '🏛️ Mes démarches en ligne'),
    el('p', { class: 'lead' }, "Les vrais sites officiels pour vos démarches. Ils s'ouvrent dans un nouvel onglet."),
    el('div', { class: 'info-card' }, [el('strong', {}, '🛡️ Pour rester en sécurité'), el('ul', {}, DEMARCHES_SAFETY.map((s) => el('li', {}, s)))]),
    ...groups,
  ]));
}

// =====================================================================
//  Mode présentation (vidéoprojecteur) — quiz & défis en groupe
// =====================================================================

function presenterError(msg) {
  return el('div', { class: 'stack center', style: { padding: '2rem' } }, [
    el('p', { class: 'empty-state' }, msg),
    el('a', { class: 'btn secondary', href: '#/presenter' }, '← Mode présentation'),
  ]);
}

function presenterSlides(activity) {
  if (activity.type === 'quiz') {
    return (activity.questions || []).map((q) => ({
      prompt: q.text, choices: q.choices || [], answerId: q.answer, explanation: q.explanation || '',
    }));
  }
  if (activity.type === 'enigma') {
    return (activity.challenges || []).map((c) => {
      if (c.format === 'truefalse') {
        return { prompt: c.statement, choices: [{ id: 'true', text: '✅ Vrai' }, { id: 'false', text: '❌ Faux' }], answerId: c.answer ? 'true' : 'false', explanation: c.explanation || '' };
      }
      if (c.format === 'text') {
        return { prompt: c.question, isText: true, answerText: c.answer, explanation: c.explanation || '' };
      }
      return { prompt: c.question, choices: c.choices || [], answerId: c.answer, explanation: c.explanation || '' };
    });
  }
  return [];
}

function renderPresenterHub() {
  const acts = (app.catalog.activities || []).filter((a) => a.type === 'quiz' || a.type === 'enigma');
  mount(el('div', { class: 'stack', style: { padding: '1.5rem', maxWidth: '1000px', margin: '0 auto' } }, [
    el('h1', {}, '▶️ Mode présentation'),
    el('p', { class: 'lead' }, 'Choisis un quiz ou un défi à projeter pour une animation en groupe : grandes questions, révélation des réponses au clic, navigation au clavier (→ ← Espace, F plein écran).'),
    acts.length
      ? el('div', { class: 'activity-grid' }, acts.map((a) => {
          const theme = app.themeOf(a.theme);
          return el('a', { class: 'activity-card', href: '#/presenter/' + encodeURIComponent(a.slug), style: { '--accent': theme.color } }, [
            el('div', { class: 'card-icon', 'aria-hidden': 'true' }, a.icon || theme.icon),
            el('h3', {}, a.title),
            el('p', {}, a.description || ''),
            el('div', { class: 'card-meta' }, [el('span', { class: 'badge' }, TYPE_LABEL[a.type] || a.type)]),
          ]);
        }))
      : el('p', { class: 'empty-state' }, 'Aucun quiz ou défi publié à présenter.'),
    el('p', {}, el('a', { class: 'btn secondary', href: '#/' }, '← Retour au portail')),
  ]));
}

async function renderPresenter(slug) {
  app.activeParcours = null;
  if (!slug) return renderPresenterHub();
  mount(el('p', { class: 'empty-state' }, 'Chargement…'));
  let activity;
  try { activity = await api.getActivity(slug); }
  catch { mount(presenterError('Activité introuvable.')); return; }
  const slides = presenterSlides(activity);
  if (!slides.length) { mount(presenterError('Cette activité ne peut pas être présentée (seuls les quiz et défis le sont).')); return; }
  runPresenter(activity, slides);
}

function runPresenter(activity, slides) {
  const theme = app.themeOf(activity.theme);
  const KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];
  let i = 0;
  let revealed = false;

  const toggleFs = () => {
    const node = document.querySelector('.presenter');
    if (!document.fullscreenElement) node?.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  };
  const prev = () => { if (i > 0) { i--; revealed = false; paint(); } };
  const next = () => { if (i < slides.length - 1) { i++; revealed = false; paint(); } };
  const toggleReveal = () => { revealed = !revealed; paint(); };
  const canReveal = () => !!(slides[i].choices || slides[i].isText);

  function paint() {
    const s = slides[i];
    const choices = el('div', { class: 'pr-choices' });
    (s.choices || []).forEach((c, k) => {
      const isAns = revealed && c.id === s.answerId;
      choices.append(el('div', { class: 'pr-choice' + (isAns ? ' correct' : '') }, [
        el('span', { class: 'pr-key', 'aria-hidden': 'true' }, KEYS[k] || '•'),
        el('span', { class: 'pr-choice-text' }, c.text),
        isAns ? el('span', { class: 'pr-check' }, '✓') : null,
      ]));
    });
    if (s.isText && revealed) {
      choices.append(el('div', { class: 'pr-choice correct' }, [el('span', {}, 'Réponse : '), el('strong', {}, s.answerText)]));
    }

    mount(el('div', { class: 'presenter', style: { '--accent': theme.color } }, [
      el('div', { class: 'pr-bar' }, [
        el('a', { class: 'btn ghost', href: '#/presenter' }, '✕ Quitter'),
        el('span', { class: 'pr-title' }, `${activity.icon || theme.icon} ${activity.title}`),
        el('span', { class: 'pr-count' }, `${i + 1} / ${slides.length}`),
        el('button', { class: 'btn ghost', type: 'button', onclick: toggleFs }, '⛶ Plein écran'),
      ]),
      el('div', { class: 'pr-stage' }, [
        el('div', { class: 'pr-prompt' }, s.prompt),
        choices,
        (revealed && s.explanation) ? el('div', { class: 'pr-explain' }, ['💡 ', s.explanation]) : null,
      ]),
      el('div', { class: 'pr-controls' }, [
        el('button', { class: 'btn secondary', type: 'button', disabled: i === 0, onclick: prev }, '← Précédent'),
        el('button', { class: 'btn lg', type: 'button', onclick: toggleReveal }, revealed ? '🙈 Masquer' : '👁️ Révéler la réponse'),
        el('button', { class: 'btn', type: 'button', disabled: i === slides.length - 1, onclick: next }, 'Suivante →'),
      ]),
      el('p', { class: 'pr-help muted' }, 'Clavier : → suivante · ← précédente · Espace révéler · F plein écran'),
    ]));
  }

  const onKey = (e) => {
    if (currentRoute().name !== 'presenter') { window.removeEventListener('keydown', onKey); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); if (!revealed && canReveal()) { revealed = true; paint(); } else next(); }
    else if (e.key === ' ') { e.preventDefault(); toggleReveal(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (e.key === 'f' || e.key === 'F') { toggleFs(); }
  };
  app._prKey = onKey;
  window.addEventListener('keydown', onKey);
  paint();
}

// =====================================================================
//  Profil
// =====================================================================

async function renderProfile() {
  app.activeParcours = null;
  mount(el('p', { class: 'empty-state' }, 'Chargement de ta progression…'));
  let attempts = [];
  try { const data = await api.resumeLearner(app.code); attempts = data.attempts || []; indexAttempts(attempts); }
  catch { /* hors ligne : cache local */ }

  const acts = app.catalog.activities || [];
  const doneCount = acts.filter((a) => app.doneByActivity[a.slug]).length;
  const scored = attempts.filter((a) => a.maxScore);
  const avg = scored.length ? Math.round(scored.reduce((s, a) => s + (100 * a.score) / a.maxScore, 0) / scored.length) : null;

  const rows = acts.map((act) => {
    const d = app.doneByActivity[act.slug];
    const theme = app.themeOf(act.theme);
    return el('tr', {}, [
      el('td', {}, [el('a', { href: `#/activite/${encodeURIComponent(act.slug)}` }, `${act.icon || theme.icon} ${act.title}`)]),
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
        el('button', { class: 'btn ghost', onclick: handleForget }, '🚪 Oublier ce code sur cet appareil'),
      ]),
      el('p', { class: 'muted', style: { marginBottom: 0 } },
        '⚠️ Conserve bien ce code : c\'est la seule clé vers ta progression.'),
    ]),
    el('div', { class: 'grid-2' }, [
      statCard(`${doneCount}/${acts.length}`, 'Activités faites'),
      statCard(avg != null ? `${avg}%` : '—', 'Score moyen'),
      statCard(String(attempts.length), 'Parties jouées'),
    ]),
    el('h2', { class: 'section-title' }, '📊 Détail par activité'),
    el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
      el('thead', {}, el('tr', {}, [
        el('th', {}, 'Activité'), el('th', {}, 'Thème'),
        el('th', { class: 'center' }, 'Record'), el('th', { class: 'center' }, 'Parties'),
      ])),
      el('tbody', {}, rows),
    ])),
  ]));
}

function statCard(num, label) {
  return el('div', { class: 'stat-card' }, [el('div', { class: 'num' }, num), el('div', { class: 'lbl' }, label)]);
}

function handleForget() {
  if (!confirm('Oublier ce code sur cet appareil ? Tu pourras le ressaisir plus tard s\'il est bien noté.')) return;
  clearStoredCode(); app.code = null; app.doneByActivity = {};
  updateIdentityChip(); location.hash = '#/'; render();
}

boot();
