// Moteur d'escape game / parcours : des étapes à déverrouiller une à une.
// Types d'énigme : choice, code, text.

import { el, clear, normalizeText } from '../ui.js';
import { activityHeader, resultScreen } from './common.js';

const KEYS = ['A', 'B', 'C', 'D', 'E'];

export function render(activity, ctx) {
  const steps = activity.steps || [];
  const container = el('div', { class: 'stack' });
  const startTime = Date.now();

  let index = 0;
  let points = 0;          // sur steps.length
  let totalHints = 0;
  let finished = false;
  const log = [];

  function intro() {
    return el('div', { class: 'escape-intro' }, [
      activityHeader(activity, ctx),
      activity.intro ? el('p', { class: 'lead' }, activity.intro) : null,
    ]);
  }

  function dots() {
    const row = el('div', { class: 'step-dots' });
    steps.forEach((_, i) => {
      const cls = i < index ? 'step-dot done' : i === index ? 'step-dot current' : 'step-dot';
      row.append(el('div', { class: cls }, i < index ? '✓' : String(i + 1)));
    });
    return row;
  }

  function renderStep() {
    const step = steps[index];
    const puzzle = step.puzzle || {};
    clear(container);

    let solved = false;
    let usedHint = false;
    let wrongTries = 0;

    const feedbackZone = el('div');
    const hintZone = el('div');

    function onSolved() {
      if (solved) return;
      solved = true;
      const gained = wrongTries === 0 && !usedHint ? 1 : 0.5;
      points += gained;
      log.push({ step: step.id, firstTry: wrongTries === 0, usedHint, wrongTries });
      ctx.track('step_unlocked', { step: step.id, usedHint, wrongTries });

      clear(feedbackZone);
      feedbackZone.append(el('div', { class: 'feedback good' }, [
        el('strong', {}, '🔓 Énigme résolue !'),
        el('span', {}, puzzle.success || 'Bien joué ! Tu peux continuer.'),
      ]));
      const last = index === steps.length - 1;
      feedbackZone.append(el('div', { class: 'actions-row' }, [
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn', onclick: next }, last ? '🏆 Terminer la mission' : 'Étape suivante →'),
      ]));
      feedbackZone.querySelector('button').focus();
    }

    function onWrong(message) {
      wrongTries++;
      ctx.track('step_failed_attempt', { step: step.id });
      clear(feedbackZone);
      feedbackZone.append(el('div', { class: 'feedback bad' }, [
        el('strong', {}, '🔒 Ce n\'est pas ça…'),
        el('span', {}, message || 'Observe bien les indices et réessaie.'),
      ]));
    }

    // Corps de l'énigme selon le type
    let body;
    if (puzzle.type === 'choice') {
      const choices = el('div', { class: 'choices' });
      (puzzle.choices || []).forEach((choice, i) => {
        const btn = el('button', { class: 'choice', type: 'button', onclick: () => {
          if (solved) return;
          if (choice.id === puzzle.solution) {
            btn.classList.add('correct');
            choices.querySelectorAll('button').forEach((b) => (b.disabled = true));
            onSolved();
          } else {
            btn.classList.add('wrong');
            btn.disabled = true;
            onWrong();
          }
        } }, [
          el('span', { class: 'choice-key', 'aria-hidden': 'true' }, KEYS[i] || '•'),
          el('span', {}, choice.text),
        ]);
        choices.append(btn);
      });
      body = choices;
    } else { // code / text
      const accepted = [puzzle.solution, ...(puzzle.accept || [])].map(normalizeText);
      const input = el('input', { type: 'text', placeholder: 'Saisis le code…', autocomplete: 'off', 'aria-label': 'Réponse' });
      const check = () => {
        if (solved) return;
        if (accepted.includes(normalizeText(input.value))) {
          input.disabled = true; submit.disabled = true;
          onSolved();
        } else {
          onWrong('Ce code ne fonctionne pas. Relis l\'indice.');
          input.select();
        }
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
      const submit = el('button', { class: 'btn', onclick: check }, '🔑 Déverrouiller');
      body = el('div', { class: 'text-answer' }, [input, submit]);
    }

    // Bouton d'indice
    const hintBtn = el('button', { class: 'btn ghost', type: 'button', onclick: () => {
      if (usedHint) return;
      usedHint = true;
      totalHints++;
      ctx.track('hint_used', { step: step.id });
      hintBtn.disabled = true;
      hintZone.append(el('div', { class: 'hint-box' }, `💡 Indice : ${puzzle.hint || 'Relis attentivement la scène.'}`));
    } }, '💡 Besoin d\'un indice ?');

    container.append(
      el('div', { class: 'escape-step' }, [
        dots(),
        el('h2', {}, step.title || `Étape ${index + 1}`),
        step.narrative ? el('div', { class: 'escape-narrative' }, step.narrative) : null,
        el('p', { class: 'question-text' }, puzzle.prompt || ''),
        body,
        puzzle.hint ? hintZone : null,
        puzzle.hint ? el('div', { style: { marginTop: '0.8rem' } }, hintBtn) : null,
        feedbackZone,
      ]),
    );
  }

  function next() {
    index++;
    if (index < steps.length) renderStep();
    else finish();
  }

  function finish() {
    if (finished) return;
    finished = true;
    ctx.stopTimer?.();
    const pct = Math.round((100 * points) / steps.length);
    ctx.complete({
      score: points,
      maxScore: steps.length,
      durationMs: Date.now() - startTime,
      details: { hintsUsed: totalHints, steps: log },
    });
    clear(container);
    container.append(resultScreen(ctx, {
      emoji: '🏆',
      title: 'Mission accomplie !',
      pct,
      color: 'var(--success)',
      passed: true,
      lines: [
        activity.outro ? el('p', { class: 'lead' }, activity.outro) : null,
        el('span', { class: 'badge' },
          totalHints === 0 ? '✨ Sans aucun indice, chapeau !' : `Indices utilisés : ${totalHints}`),
      ].filter(Boolean),
    }));
  }

  if (ctx.expose) ctx.expose({ timeUp: finish });
  // Première vue : intro puis bouton démarrer
  container.append(intro(), el('button', {
    class: 'btn lg', onclick: () => { clear(container); renderStep(); },
  }, '🚪 Entrer dans la première salle'));
  return container;
}
