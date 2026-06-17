// Moteur de défis / énigmes courtes.
// Formats pris en charge : truefalse, choice, text.

import { el, clear, normalizeText } from '../ui.js';
import { activityHeader, resultScreen, encouragement } from './common.js';

const KEYS = ['A', 'B', 'C', 'D', 'E'];

export function render(activity, ctx) {
  const challenges = activity.challenges || [];
  const container = el('div', { class: 'stack' });
  const startTime = Date.now();

  let index = 0;
  let score = 0;
  let finished = false;
  const results = [];

  function progress() {
    return el('div', {}, [
      el('div', { class: 'progress' },
        el('span', { style: { width: `${(index / challenges.length) * 100}%` } })),
      el('p', { class: 'progress-label' },
        `Défi ${index + 1} sur ${challenges.length} · Réussis : ${score}`),
    ]);
  }

  function renderChallenge() {
    const c = challenges[index];
    clear(container);
    const feedbackZone = el('div');
    let answered = false;

    function resolve(isCorrect, pickedLabel) {
      if (answered) return;
      answered = true;
      if (isCorrect) score++;
      results.push({ id: c.id, correct: isCorrect });
      ctx.track('challenge_answered', { challenge: c.id, correct: isCorrect, format: c.format });

      feedbackZone.append(el('div', { class: `feedback ${isCorrect ? 'good' : 'bad'}` }, [
        el('strong', {}, isCorrect ? '✅ Exact !' : '❌ Raté…'),
        el('span', {}, c.explanation || ''),
      ]));
      const last = index === challenges.length - 1;
      feedbackZone.append(el('div', { class: 'actions-row' }, [
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn', onclick: next }, last ? '🏁 Mon résultat' : 'Défi suivant →'),
      ]));
      feedbackZone.querySelector('button').focus();
    }

    let prompt, body;

    if (c.format === 'truefalse') {
      prompt = c.statement;
      body = el('div', { class: 'actions-row' }, [
        el('button', { class: 'btn', style: { background: 'var(--success)' }, onclick: () => markTF(true) }, '✔ Vrai'),
        el('button', { class: 'btn', style: { background: 'var(--danger)' }, onclick: () => markTF(false) }, '✘ Faux'),
      ]);
      function markTF(value) {
        if (answered) return;
        const correct = value === c.answer;
        body.querySelectorAll('button').forEach((b) => (b.disabled = true));
        resolve(correct);
      }
    } else if (c.format === 'choice') {
      prompt = c.question;
      const choices = el('div', { class: 'choices' });
      const buttons = [];
      c.choices.forEach((choice, i) => {
        const btn = el('button', { class: 'choice', type: 'button', onclick: () => markChoice(choice.id) }, [
          el('span', { class: 'choice-key', 'aria-hidden': 'true' }, KEYS[i] || '•'),
          el('span', {}, choice.text),
        ]);
        buttons.push({ id: choice.id, btn });
        choices.append(btn);
      });
      body = choices;
      function markChoice(id) {
        if (answered) return;
        const correct = id === c.answer;
        buttons.forEach(({ id: bid, btn }) => {
          btn.disabled = true;
          if (bid === c.answer) btn.classList.add('correct');
          else if (bid === id) btn.classList.add('wrong');
        });
        resolve(correct);
      }
    } else { // text
      prompt = c.question;
      const accepted = (c.accept || [c.answer]).map(normalizeText);
      const input = el('input', { type: 'text', placeholder: 'Ta réponse…', autocomplete: 'off', 'aria-label': 'Réponse' });
      const check = () => {
        if (answered) return;
        const ok = accepted.includes(normalizeText(input.value));
        input.disabled = true;
        submit.disabled = true;
        if (!ok && c.answer) {
          feedbackZone.append(el('p', { class: 'muted' }, `Réponse attendue : « ${c.answer} »`));
        }
        resolve(ok);
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
      const submit = el('button', { class: 'btn', onclick: check }, 'Valider');
      body = el('div', { class: 'text-answer' }, [input, submit]);
    }

    container.append(
      activityHeader(activity, ctx),
      progress(),
      el('div', { class: 'question' }, el('p', { class: 'question-text' }, prompt)),
      body,
      feedbackZone,
    );
  }

  function next() {
    index++;
    if (index < challenges.length) renderChallenge();
    else finish();
  }

  function finish() {
    if (finished) return;
    finished = true;
    ctx.stopTimer?.();
    const pct = Math.round((100 * score) / challenges.length);
    const passed = pct >= 70;
    ctx.complete({
      score,
      maxScore: challenges.length,
      durationMs: Date.now() - startTime,
      details: { results },
    });
    const enc = encouragement(pct);
    clear(container);
    container.append(resultScreen(ctx, {
      emoji: enc.emoji,
      title: enc.text,
      pct,
      color: passed ? 'var(--success)' : 'var(--primary)',
      passed,
      lines: [el('p', { class: 'lead' }, `${score} défi(s) réussi(s) sur ${challenges.length}.`)],
    }));
  }

  if (ctx.expose) ctx.expose({ timeUp: finish });
  renderChallenge();
  return container;
}
