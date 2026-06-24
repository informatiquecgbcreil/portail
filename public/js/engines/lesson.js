// Moteur de leçon / tuto : affiche un contenu Markdown.

import { el, listenButton } from '../ui.js';
import { renderMarkdown } from '../lib/markdown.js';

const CATEGORY = {
  lecon: { label: 'Leçon', icon: '📖' },
  tuto: { label: 'Tuto', icon: '🛠️' },
  ressource: { label: 'Ressource', icon: '🔗' },
};

export function render(lesson, ctx) {
  const theme = ctx.theme || {};
  const cat = CATEGORY[lesson.category] || CATEGORY.lecon;
  let done = false;

  const doneBtn = el('button', { class: 'btn lg', onclick: () => {
    if (done) return;
    done = true;
    ctx.complete?.();
    doneBtn.textContent = '✅ Leçon terminée — bravo !';
    doneBtn.disabled = true;
  } }, '✅ J\'ai lu cette leçon');

  const body = el('article', { class: 'lesson-body', html: renderMarkdown(lesson.body) });

  const tools = el('div', { class: 'doc-tools no-print' }, [
    listenButton(() => `${lesson.title}. ${body.textContent}`),
    el('button', { class: 'btn ghost', type: 'button', onclick: () => window.print() }, '🖨️ Imprimer'),
  ]);

  return el('div', { class: 'stack' }, [
    el('div', { class: 'activity-header' }, [
      el('div', { class: 'big-icon', 'aria-hidden': 'true' }, lesson.icon || cat.icon),
      el('div', {}, [
        el('h1', {}, lesson.title),
        el('div', { class: 'card-meta' }, [
          el('span', { class: 'badge', style: { borderColor: theme.color, color: theme.color } },
            `${theme.icon || ''} ${theme.label || ''}`.trim() || 'Général'),
          el('span', { class: 'badge' }, `${cat.icon} ${cat.label}`),
          lesson.estimatedMinutes ? el('span', { class: 'badge' }, `⏱️ ${lesson.estimatedMinutes} min`) : null,
        ]),
      ]),
    ]),
    lesson.description ? el('p', { class: 'lead' }, lesson.description) : null,
    tools,
    body,
    el('div', { class: 'actions-row no-print', style: { justifyContent: 'center' } }, [doneBtn]),
  ]);
}
