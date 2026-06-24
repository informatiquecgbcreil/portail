// Espace formateur — shell : authentification, onglets et chargement des
// modules (tableau de bord + éditeurs de contenu).

import { el, mount, toast } from '/js/ui.js';
import { state, setUnauthorizedHandler } from './core.js';
import * as dashboard from './dashboard.js';
import * as atelier from './atelier.js';
import * as activities from './activities.js';
import * as lessons from './lessons.js';
import * as parcours from './parcours.js';
import * as themes from './themes.js';
import * as glossary from './glossary.js';
import * as appearance from './appearance.js';
import * as io from './io.js';

const KEY_STORE = 'portail.adminKey';
const TABS = [
  { id: 'dashboard', label: '📊 Tableau de bord', mod: dashboard },
  { id: 'atelier', label: '🎫 Atelier', mod: atelier },
  { id: 'activities', label: '🎮 Activités', mod: activities },
  { id: 'lessons', label: '📚 Leçons & tutos', mod: lessons },
  { id: 'parcours', label: '🛤️ Parcours', mod: parcours },
  { id: 'glossary', label: '📖 Glossaire', mod: glossary },
  { id: 'themes', label: '🎨 Thèmes', mod: themes },
  { id: 'appearance', label: '🖌️ Apparence', mod: appearance },
  { id: 'io', label: '🔁 Import / Export', mod: io },
];
let activeTab = 'dashboard';

setUnauthorizedHandler(logout);

// --- Connexion -------------------------------------------------------------

function renderLogin() {
  document.getElementById('logout').hidden = true;
  const input = el('input', { type: 'password', placeholder: 'Mot de passe', 'aria-label': 'Mot de passe formateur' });
  const submit = async () => {
    btn.disabled = true;
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: input.value }),
      });
      if (!res.ok) throw new Error('bad');
      state.key = input.value;
      sessionStorage.setItem(KEY_STORE, state.key);
      enter();
    } catch { btn.disabled = false; toast('Mot de passe incorrect'); input.select(); }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  const btn = el('button', { class: 'btn lg', onclick: submit }, 'Se connecter');
  mount(el('div', { class: 'onboard stack center' }, [
    el('div', { class: 'hero-emoji', 'aria-hidden': 'true' }, '🔐'),
    el('h1', {}, 'Espace formateur'),
    el('p', { class: 'lead' }, 'Saisis le mot de passe pour gérer le contenu et suivre les apprenants.'),
    el('div', { class: 'field', style: { maxWidth: '320px', margin: '0 auto' } }, [el('label', {}, 'Mot de passe'), input]),
    btn,
  ]));
  input.focus();
}

function logout() {
  state.key = null;
  sessionStorage.removeItem(KEY_STORE);
  renderLogin();
}

// --- Shell à onglets -------------------------------------------------------

async function enter() {
  // Charge les thèmes (partagés par tous les éditeurs).
  try {
    const res = await fetch('/api/admin/themes', { headers: { 'x-admin-key': state.key } });
    if (res.status === 401) return logout();
    if (res.ok) state.themes = (await res.json()).themes || [];
  } catch { /* ignore */ }
  activeTab = 'dashboard';
  renderShell();
}

function renderShell() {
  const tabsBar = el('div', { class: 'admin-tabs' }, TABS.map((t) =>
    el('button', { class: 'admin-tab' + (t.id === activeTab ? ' active' : ''), onclick: () => { activeTab = t.id; renderShell(); } }, t.label)));
  const tab = TABS.find((t) => t.id === activeTab);
  const content = tab.mod.render();
  mount(el('div', {}, [tabsBar, content]));
  document.getElementById('logout').hidden = false;
}

// --- Démarrage -------------------------------------------------------------

document.getElementById('logout').addEventListener('click', logout);
state.key = sessionStorage.getItem(KEY_STORE);
if (state.key) enter(); else renderLogin();
