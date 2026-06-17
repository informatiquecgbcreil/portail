// Moteur de quiz à choix unique.

import { el, clear } from '../ui.js';
import { activityHeader, resultScreen, encouragement } from './common.js';

const KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function render(activity, ctx) {
  const questions = activity.questions || [];
  const passScore = activity.passScore ?? 70;
  const container = el('div', { class: 'stack' });
  const startTime = Date.now();

  let index = 0;
  let score = 0;
  let finished = false;
  const answers = [];

  function progress() {
    return el('div', {}, [
      el('div', { class: 'progress' },
        el('span', { style: { width: `${(index / questions.length) * 100}%` } })),
      el('p', { class: 'progress-label' },
        `Question ${index + 1} sur ${questions.length} · Bonnes réponses : ${score}`),
    ]);
  }

  function renderQuestion() {
    const q = questions[index];
    clear(container);

    const choices = el('div', { class: 'choices' });
    const buttons = [];
    let answered = false;

    q.choices.forEach((choice, i) => {
      const btn = el('button', {
        class: 'choice',
        type: 'button',
        onclick: () => onChoose(choice.id),
      }, [
        el('span', { class: 'choice-key', 'aria-hidden': 'true' }, KEYS[i] || '•'),
        el('span', {}, choice.text),
      ]);
      buttons.push({ id: choice.id, btn });
      choices.append(btn);
    });

    const feedbackZone = el('div');

    function onChoose(choiceId) {
      if (answered) return;
      answered = true;
      const correct = choiceId === q.answer;
      if (correct) score++;
      answers.push({ id: q.id, choice: choiceId, correct });

      buttons.forEach(({ id, btn }) => {
        btn.disabled = true;
        if (id === q.answer) btn.classList.add('correct');
        else if (id === choiceId) btn.classList.add('wrong');
      });

      ctx.track('question_answered', { question: q.id, correct, choice: choiceId });

      feedbackZone.append(el('div', { class: `feedback ${correct ? 'good' : 'bad'}` }, [
        el('strong', {}, correct ? '✅ Bonne réponse !' : '❌ Pas tout à fait…'),
        el('span', {}, q.explanation || ''),
      ]));

      const last = index === questions.length - 1;
      feedbackZone.append(el('div', { class: 'actions-row' }, [
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn', onclick: next },
          last ? '🏁 Voir mon résultat' : 'Question suivante →'),
      ]));
      feedbackZone.querySelector('button').focus();
    }

    container.append(
      activityHeader(activity, ctx),
      progress(),
      el('div', { class: 'question' }, el('p', { class: 'question-text' }, q.text)),
      choices,
      feedbackZone,
    );
  }

  function next() {
    index++;
    if (index < questions.length) renderQuestion();
    else finish();
  }

  function finish() {
    if (finished) return;
    finished = true;
    ctx.stopTimer?.();
    const pct = Math.round((100 * score) / questions.length);
    const passed = pct >= passScore;
    ctx.complete({
      score,
      maxScore: questions.length,
      durationMs: Date.now() - startTime,
      details: { passScore, passed, answers },
    });
    const enc = encouragement(pct);
    clear(container);
    container.append(resultScreen(ctx, {
      emoji: enc.emoji,
      title: enc.text,
      pct,
      color: passed ? 'var(--success)' : 'var(--primary)',
      passed,
      lines: [
        el('p', { class: 'lead' },
          `Tu as obtenu ${score} bonne(s) réponse(s) sur ${questions.length}.`),
        passed
          ? el('span', { class: 'badge', style: { color: 'var(--success)', borderColor: 'var(--success)' } }, '🎯 Objectif atteint !')
          : el('span', { class: 'badge' }, `Objectif : ${passScore}% — retente ta chance !`),
      ],
    }));
  }

  if (ctx.expose) ctx.expose({ timeUp: finish });
  renderQuestion();
  return container;
}
