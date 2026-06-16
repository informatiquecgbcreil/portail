// Éléments d'interface partagés par les moteurs d'activités.

import { el } from '../ui.js';

// En-tête d'une activité (grande icône + titre + thème).
export function activityHeader(activity, ctx) {
  const theme = ctx.theme || {};
  return el('div', { class: 'activity-header' }, [
    el('div', { class: 'big-icon', 'aria-hidden': 'true' }, activity.icon || theme.icon || '🎯'),
    el('div', {}, [
      el('h1', {}, activity.title),
      el('span', { class: 'badge', style: { borderColor: theme.color, color: theme.color } },
        `${theme.icon || ''} ${theme.label || ''}`.trim()),
    ]),
  ]);
}

// Anneau de score (camembert) affichant un pourcentage.
export function scoreRing(pct, color = 'var(--primary)') {
  return el('div', {
    class: 'score-ring',
    style: { '--pct': String(pct), '--ring-color': color },
  }, `${pct}%`);
}

// Écran de résultat générique avec boutons « Recommencer » et « Retour ».
// options : { emoji, title, pct, color, lines:[...], passed:Boolean, extra:Node }
export function resultScreen(ctx, options = {}) {
  const { emoji = '🎉', title = 'Terminé !', pct = null, color, lines = [], passed = false, extra = null } = options;

  if (passed) ctx.confetti?.();

  return el('div', { class: 'result-screen stack' }, [
    el('div', { class: 'result-emoji', 'aria-hidden': 'true' }, emoji),
    el('h1', {}, title),
    pct != null ? scoreRing(pct, color) : null,
    ...lines.map((line) =>
      typeof line === 'string' ? el('p', { class: 'lead' }, line) : line),
    extra,
    el('div', { class: 'actions-row', style: { justifyContent: 'center' } }, [
      el('button', { class: 'btn', onclick: () => ctx.restart() }, '🔄 Recommencer'),
      el('button', { class: 'btn secondary', onclick: () => ctx.goHome() }, '🏠 Autres activités'),
    ]),
  ]);
}

// Message d'encouragement selon le pourcentage obtenu.
export function encouragement(pct) {
  if (pct >= 90) return { emoji: '🏆', text: 'Champion·ne ! Score quasi parfait.' };
  if (pct >= 70) return { emoji: '🎉', text: 'Bravo, c\'est réussi !' };
  if (pct >= 50) return { emoji: '👍', text: 'Pas mal ! Tu progresses bien.' };
  return { emoji: '💪', text: 'Courage, recommence pour t\'améliorer !' };
}
