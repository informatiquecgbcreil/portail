// Réglages d'accessibilité : taille du texte et fort contraste, mémorisés
// sur l'appareil. Un petit bouton flottant « ♿ » ouvre le panneau.

import { el } from './ui.js';

const KEY = 'portail.a11y';
const SIZES = ['', 'a11y-lg', 'a11y-xl']; // normal, grand, très grand

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

function apply(s) {
  const root = document.documentElement;
  root.classList.remove('a11y-lg', 'a11y-xl');
  if (s.size && SIZES.includes(s.size)) root.classList.add(s.size);
  root.classList.toggle('a11y-contrast', !!s.contrast);
}

export function initA11y() {
  const state = load();
  apply(state);

  const sizeLabel = () => `Texte : ${['normal', 'grand', 'très grand'][SIZES.indexOf(state.size || '')] || 'normal'}`;
  const sizeText = el('span', { class: 'a11y-size-label' }, sizeLabel());

  const setSize = (delta) => {
    let i = SIZES.indexOf(state.size || '');
    i = Math.max(0, Math.min(SIZES.length - 1, i + delta));
    state.size = SIZES[i];
    apply(state); save(state); sizeText.textContent = sizeLabel();
  };

  const contrastBtn = el('button', { class: 'btn secondary', type: 'button' },
    state.contrast ? '◑ Contraste : activé' : '◐ Contraste élevé');
  contrastBtn.addEventListener('click', () => {
    state.contrast = !state.contrast;
    apply(state); save(state);
    contrastBtn.textContent = state.contrast ? '◑ Contraste : activé' : '◐ Contraste élevé';
  });

  const panel = el('div', { class: 'a11y-panel', hidden: true, role: 'dialog', 'aria-label': 'Réglages d\'accessibilité' }, [
    el('p', { class: 'a11y-title' }, '♿ Accessibilité'),
    el('div', { class: 'a11y-row' }, [
      el('button', { class: 'btn secondary', type: 'button', 'aria-label': 'Réduire le texte', onclick: () => setSize(-1) }, 'A−'),
      sizeText,
      el('button', { class: 'btn secondary', type: 'button', 'aria-label': 'Agrandir le texte', onclick: () => setSize(1) }, 'A+'),
    ]),
    contrastBtn,
    el('p', { class: 'a11y-hint muted' }, 'Réglages mémorisés sur cet appareil.'),
  ]);

  const fab = el('button', { class: 'a11y-fab', type: 'button', 'aria-expanded': 'false', 'aria-label': 'Accessibilité', title: 'Accessibilité' }, '♿');
  fab.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    fab.setAttribute('aria-expanded', String(open));
  });

  document.body.append(el('div', { class: 'a11y-widget' }, [panel, fab]));
}
