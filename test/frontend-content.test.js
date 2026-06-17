// Tests headless : rendu Markdown, moteur de leçon, et déclenchement du
// chronomètre (timeUp) sur un moteur d'activité.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, buttons, findButton, click } from './dom-shim.js';
import { renderMarkdown } from '../public/js/lib/markdown.js';

installDom();
const lesson = await import('../public/js/engines/lesson.js');
const quiz = await import('../public/js/engines/quiz.js');

test('markdown : titres, gras, listes, liens, échappement', () => {
  assert.match(renderMarkdown('# Titre'), /<h2>Titre<\/h2>/);
  assert.match(renderMarkdown('## Sous-titre'), /<h3>Sous-titre<\/h3>/);
  assert.match(renderMarkdown('Un mot **gras** ici'), /<strong>gras<\/strong>/);
  assert.match(renderMarkdown('- a\n- b'), /<ul><li>a<\/li><li>b<\/li><\/ul>/);
  assert.match(renderMarkdown('[lien](https://exemple.fr)'), /<a href="https:\/\/exemple\.fr"/);
  assert.match(renderMarkdown('<script>alert(1)</script>'), /&lt;script&gt;/);
});

test('markdown : neutralise les URL dangereuses', () => {
  assert.match(renderMarkdown('[x](javascript:alert(1))'), /href="#"/);
});

test('leçon : rendu et bouton « j\'ai lu » déclenche complete()', () => {
  let completed = false;
  const ctx = { theme: { label: 'T', icon: '📘', color: '#000' }, track() {}, complete() { completed = true; } };
  const view = lesson.render({ title: 'Ma leçon', category: 'tuto', body: '# Salut\n\nTexte.', theme: 'x' }, ctx);
  const btn = findButton(view, /lu/i);
  assert.ok(btn, 'le bouton « j\'ai lu » existe');
  click(btn);
  assert.equal(completed, true);
});

test('chronomètre : timeUp finalise l\'activité avec le score partiel', () => {
  const activity = {
    type: 'quiz', title: 'Q', theme: 'emi',
    questions: [
      { id: 'q1', text: '1', choices: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], answer: 'a', explanation: '' },
      { id: 'q2', text: '2', choices: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], answer: 'a', explanation: '' },
      { id: 'q3', text: '3', choices: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], answer: 'a', explanation: '' },
    ],
  };
  let exposed = null, completed = null, timerStopped = false;
  const ctx = {
    theme: { label: 'T', icon: '🎯', color: '#000' }, confetti() {},
    track() {}, complete(r) { completed = r; }, goHome() {}, restart() {},
    expose(api) { exposed = api; }, stopTimer() { timerStopped = true; },
  };
  const view = quiz.render(activity, ctx);
  assert.ok(exposed && typeof exposed.timeUp === 'function', 'le moteur expose timeUp');

  // Répond correctement à la 1re question seulement
  const q = activity.questions[0];
  click(buttons(view).find((b) => b.textContent.includes('A')));

  // Le temps s'écoule : on force la fin
  exposed.timeUp();
  assert.ok(completed, 'complete() appelé par timeUp');
  assert.equal(completed.score, 1, 'score partiel (1 bonne réponse)');
  assert.equal(completed.maxScore, 3);
  assert.equal(timerStopped, true, 'stopTimer() appelé');

  // Un second appel ne doit pas refinaliser
  completed = null;
  exposed.timeUp();
  assert.equal(completed, null, 'pas de double finalisation');
});
