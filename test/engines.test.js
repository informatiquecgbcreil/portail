// Tests headless des moteurs d'activités (logique de jeu et de scoring),
// à l'aide du mini-DOM de test/dom-shim.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { installDom, buttons, inputs, findButton, click } from './dom-shim.js';

installDom();

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (f) => JSON.parse(readFileSync(join(root, 'data', 'activities', f), 'utf8'));

const quiz = await import('../public/js/engines/quiz.js');
const enigma = await import('../public/js/engines/enigma.js');
const escape = await import('../public/js/engines/escape.js');
const counter = await import('../public/js/engines/counter.js');

function mockCtx() {
  const calls = { events: [], completed: null };
  return {
    calls,
    theme: { label: 'Test', icon: '🎯', color: '#000' },
    confetti() {},
    track(type, data) { calls.events.push({ type, data }); },
    complete(result) { calls.completed = result; return Promise.resolve(); },
    goHome() {},
    restart() {},
  };
}

test('quiz : toutes bonnes réponses → score maximal', () => {
  const activity = load('quiz-cybersecurite.json');
  const ctx = mockCtx();
  const view = quiz.render(activity, ctx);

  for (const q of activity.questions) {
    const correct = q.choices.find((c) => c.id === q.answer).text;
    const choice = buttons(view).find((b) => b.textContent.includes(correct));
    click(choice);
    click(findButton(view, /suivante|résultat/i));
  }

  assert.ok(ctx.calls.completed, 'complete() doit être appelé');
  assert.equal(ctx.calls.completed.score, activity.questions.length);
  assert.equal(ctx.calls.completed.maxScore, activity.questions.length);
  assert.equal(ctx.calls.completed.details.passed, true);
});

test('quiz : toutes mauvaises réponses → score nul', () => {
  const activity = load('quiz-emi-infox.json');
  const ctx = mockCtx();
  const view = quiz.render(activity, ctx);

  for (const q of activity.questions) {
    const wrong = q.choices.find((c) => c.id !== q.answer).text;
    click(buttons(view).find((b) => b.textContent.includes(wrong)));
    click(findButton(view, /suivante|résultat/i));
  }
  assert.equal(ctx.calls.completed.score, 0);
});

test('énigmes : tous les formats résolus → score maximal', () => {
  const activity = load('enigmes-developpement-durable.json');
  const ctx = mockCtx();
  const view = enigma.render(activity, ctx);

  for (const c of activity.challenges) {
    if (c.format === 'truefalse') {
      click(findButton(view, c.answer ? /Vrai/ : /Faux/));
    } else if (c.format === 'choice') {
      const correct = c.choices.find((ch) => ch.id === c.answer).text;
      click(buttons(view).find((b) => b.textContent.includes(correct)));
    } else {
      inputs(view)[0].value = c.answer;
      click(findButton(view, /Valider/));
    }
    click(findButton(view, /suivant|résultat/i));
  }
  assert.equal(ctx.calls.completed.score, activity.challenges.length);
});

test('escape : toutes les étapes déverrouillées sans indice → score plein', () => {
  const activity = load('escape-phishing.json');
  const ctx = mockCtx();
  const view = escape.render(activity, ctx);

  click(findButton(view, /Entrer/));

  for (const step of activity.steps) {
    const p = step.puzzle;
    if (p.type === 'choice') {
      const correct = p.choices.find((c) => c.id === p.solution).text;
      click(buttons(view).find((b) => b.textContent.includes(correct)));
    } else {
      inputs(view)[0].value = p.solution;
      click(findButton(view, /Déverrouiller/));
    }
    click(findButton(view, /suivante|Terminer/));
  }

  assert.ok(ctx.calls.completed, 'la mission doit se terminer');
  assert.equal(ctx.calls.completed.maxScore, activity.steps.length);
  assert.equal(ctx.calls.completed.score, activity.steps.length, 'plein score sans indice ni erreur');
  assert.equal(ctx.calls.completed.details.hintsUsed, 0);
});

test('compteur : produit un total et un bilan', () => {
  const activity = load('simulateur-empreinte-numerique.json');
  const ctx = mockCtx();
  const view = counter.render(activity, ctx);

  click(findButton(view, /bilan/i));

  assert.ok(ctx.calls.completed, 'complete() doit être appelé');
  assert.ok(ctx.calls.completed.details.total > 0, 'le total doit être positif');
  assert.ok(ctx.calls.completed.details.tier, 'un palier doit être déterminé');
});
