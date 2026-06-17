// Moteur de compteur / simulateur.
// Chaque entrée contribue au résultat à hauteur de (valeur × facteur).
// Le résultat est classé dans un palier (tier) assorti d'un message et de
// conseils.

import { el, clear } from '../ui.js';
import { activityHeader, resultScreen } from './common.js';

export function render(activity, ctx) {
  const inputs = activity.inputs || [];
  const container = el('div', { class: 'stack' });
  const startTime = Date.now();
  let finished = false;
  const values = Object.fromEntries(inputs.map((i) => [i.id, i.default ?? i.min ?? 0]));

  function computeTotal() {
    return inputs.reduce((sum, i) => sum + (Number(values[i.id]) || 0) * (i.factor || 0), 0);
  }

  function tierFor(total) {
    const tiers = activity.tiers || [];
    for (const t of tiers) if (t.max == null || total <= t.max) return t;
    return tiers[tiers.length - 1] || { label: 'Résultat', message: '' };
  }

  const liveValue = el('span', { class: 'big-number' }, '0');
  const liveUnit = el('div', { class: 'unit' }, activity.unit || '');

  function refreshLive() {
    liveValue.textContent = Math.round(computeTotal()).toLocaleString('fr-FR');
  }

  function inputRow(i) {
    const valueTag = el('span', { class: 'range-value' }, formatVal(values[i.id], i));
    const slider = el('input', {
      type: 'range',
      min: i.min ?? 0,
      max: i.max ?? 100,
      step: i.step ?? 1,
      value: values[i.id],
      'aria-label': i.label,
      oninput: (e) => {
        values[i.id] = Number(e.target.value);
        valueTag.textContent = formatVal(values[i.id], i);
        refreshLive();
      },
    });
    return el('div', { class: 'counter-input' }, [
      el('label', {}, i.label),
      i.help ? el('p', { class: 'help' }, i.help) : null,
      el('div', { class: 'range-row' }, [slider, valueTag]),
    ]);
  }

  function showResult() {
    if (finished) return;
    finished = true;
    ctx.stopTimer?.();
    const total = Math.round(computeTotal());
    const tier = tierFor(total);
    ctx.track('simulation_run', { total, values: { ...values } });
    ctx.complete({
      score: null,
      maxScore: null,
      durationMs: Date.now() - startTime,
      details: { total, unit: activity.unit, tier: tier.label, values: { ...values } },
    });

    const extra = el('div', { class: 'stack' }, [
      el('div', { class: 'counter-result' }, [
        el('div', { class: 'big-number' }, total.toLocaleString('fr-FR')),
        el('div', { class: 'unit' }, activity.unit || ''),
        el('p', { style: { marginBottom: 0, fontWeight: 700 } }, tier.label),
        el('p', { class: 'lead', style: { marginTop: '0.3rem' } }, tier.message || ''),
      ]),
      equivalenceLine(total),
      tipsBlock(),
    ]);

    clear(container);
    container.append(resultScreen(ctx, {
      emoji: '🧮',
      title: 'Ton bilan du jour',
      passed: false,
      lines: [],
      extra,
    }));
  }

  function equivalenceLine(total) {
    const eq = activity.equivalence;
    if (!eq || !eq.gramsPerUnit) return null;
    const amount = total / eq.gramsPerUnit;
    const rounded = amount >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10;
    return el('p', { class: 'center muted' },
      `${eq.icon || '≈'} Soit l'équivalent d'environ ${rounded.toLocaleString('fr-FR')} ${eq.label}.`);
  }

  function tipsBlock() {
    if (!activity.tips || !activity.tips.length) return null;
    return el('div', { class: 'tips info-card' }, [
      el('strong', {}, '🌱 Des pistes pour réduire ce chiffre :'),
      el('ul', {}, activity.tips.map((t) => el('li', {}, t))),
    ]);
  }

  if (ctx.expose) ctx.expose({ timeUp: showResult });
  refreshLive();
  container.append(
    activityHeader(activity, ctx),
    activity.intro ? el('p', { class: 'lead' }, activity.intro) : null,
    el('div', {}, inputs.map(inputRow)),
    el('div', { class: 'counter-result' }, [
      el('p', { style: { margin: 0, fontWeight: 700 } }, 'Estimation en direct :'),
      liveValue,
      liveUnit,
    ]),
    el('div', { class: 'actions-row', style: { justifyContent: 'center' } }, [
      el('button', { class: 'btn lg', onclick: showResult }, '📊 Voir mon bilan détaillé'),
    ]),
  );
  return container;
}

function formatVal(value, input) {
  const v = Number(value);
  const str = Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ',');
  return str;
}
