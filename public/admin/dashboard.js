// Onglet « Tableau de bord » : statistiques globales, suivi par activité,
// liste des apprenants, détail par apprenant et export CSV.

import { el, clear, toast, formatDateTime, formatDuration } from '/js/ui.js';
import { adminFetch, state } from './core.js';

const EVENT_LABEL = {
  learner_created: 'A obtenu son code', activity_started: 'A ouvert une activité',
  activity_completed: 'A terminé une activité', question_answered: 'A répondu à une question',
  challenge_answered: 'A répondu à un défi', step_unlocked: 'A déverrouillé une étape',
  step_failed_attempt: 'Tentative incorrecte', hint_used: 'A utilisé un indice',
  simulation_run: 'A lancé une simulation', lesson_opened: 'A ouvert une leçon',
  lesson_completed: 'A terminé une leçon',
};

let host;
export function render() { host = el('div'); showOverview(); return host; }

function themeLabel(id) {
  const t = state.themes.find((x) => x.id === id);
  return t ? `${t.icon} ${t.short || t.label}` : (id || '—');
}
function statCard(num, label) {
  return el('div', { class: 'stat-card' }, [el('div', { class: 'num' }, String(num)), el('div', { class: 'lbl' }, label)]);
}

async function showOverview() {
  clear(host);
  host.append(el('p', { class: 'empty-state' }, 'Chargement…'));
  let overview, learners, insights;
  try {
    [overview, learners, insights] = await Promise.all([
      adminFetch('GET', '/api/admin/overview'),
      adminFetch('GET', '/api/admin/learners'),
      adminFetch('GET', '/api/admin/insights'),
    ]);
  } catch (e) { clear(host); host.append(el('p', { class: 'empty-state' }, 'Erreur : ' + e.message)); return; }

  const g = overview.global || {};
  const activities = overview.activities || [];
  const byTheme = overview.byTheme || [];
  const maxTheme = Math.max(1, ...byTheme.map((t) => t.attempts));

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [
      el('h2', { style: { margin: 0, flex: 1 } }, 'Bilan & suivi'),
      el('button', { class: 'btn ghost no-print', onclick: () => window.print() }, '🖨️ Imprimer le bilan'),
      el('button', { class: 'btn secondary no-print', onclick: exportCsv }, '⬇️ Suivi (CSV)'),
      el('button', { class: 'btn secondary no-print', onclick: () => exportActivitiesCsv(activities) }, '⬇️ Bilan activités (CSV)'),
    ]),
    el('p', { class: 'muted' }, `Bilan généré le ${formatDateTime(new Date().toISOString())}.`),
    el('div', { class: 'grid-2' }, [
      statCard(g.learners ?? 0, 'Apprenants'),
      statCard(g.attempts ?? 0, 'Activités jouées'),
      statCard(g.avg_pct != null ? g.avg_pct + '%' : '—', 'Score moyen global'),
      statCard(g.events ?? 0, 'Interactions suivies'),
    ]),

    el('h2', { class: 'section-title' }, '📅 Activité des 30 derniers jours'),
    dailyChart(overview.daily || []),

    el('div', { class: 'chart-2' }, [
      el('div', {}, [
        el('h2', { class: 'section-title' }, '🎯 Score moyen par activité'),
        hBars(activities.filter((a) => a.avg_pct != null).slice(0, 10).map((a) => ({
          label: a.activity, value: a.avg_pct, max: 100, suffix: '%',
          color: a.avg_pct >= 70 ? '#16a34a' : a.avg_pct >= 50 ? '#f59e0b' : '#ef4444',
        }))),
      ]),
      el('div', {}, [
        el('h2', { class: 'section-title' }, '🗂️ Parties par thème'),
        hBars(byTheme.map((t) => ({ label: themeLabel(t.theme), value: t.attempts, max: maxTheme, color: '#4f46e5' }))),
      ]),
    ]),

    el('h2', { class: 'section-title' }, '❗ Questions les plus ratées'),
    failedQuestions(insights.questions || []),

    el('h2', { class: 'section-title' }, '🎯 Statistiques par activité'),
    activityTable(activities),

    el('h2', { class: 'section-title no-print' }, '👥 Apprenants'),
    el('div', { class: 'no-print' }, learnersTable(learners.learners || [])),
  ]));
}

// --- Graphiques (HTML/CSS, sans dépendance) --------------------------------

function hBars(rows) {
  if (!rows.length) return el('p', { class: 'empty-state' }, 'Pas encore de données.');
  return el('div', { class: 'hchart' }, rows.map((r) => el('div', { class: 'chart-row' }, [
    el('span', { class: 'chart-label', title: r.label }, r.label),
    el('span', { class: 'chart-track' },
      el('span', { class: 'chart-fill', style: { width: Math.round((100 * r.value) / (r.max || 1)) + '%', background: r.color || '#4f46e5' } })),
    el('span', { class: 'chart-val' }, r.value + (r.suffix || '')),
  ])));
}

function dailyChart(daily) {
  const byDay = Object.fromEntries((daily || []).map((d) => [d.day, d.n]));
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const key = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    days.push({ key, n: byDay[key] || 0 });
  }
  const total = days.reduce((s, d) => s + d.n, 0);
  if (total === 0) return el('p', { class: 'empty-state' }, 'Pas encore de parties sur la période.');
  const max = Math.max(1, ...days.map((d) => d.n));
  const fmt = (k) => k.slice(8, 10) + '/' + k.slice(5, 7);
  return el('div', {}, [
    el('div', { class: 'vchart' }, days.map((d) => el('span', {
      class: 'vbar', title: `${fmt(d.key)} : ${d.n} partie(s)`,
      style: { height: Math.max(2, Math.round((100 * d.n) / max)) + '%', opacity: d.n ? 1 : 0.25 },
    }))),
    el('p', { class: 'muted', style: { display: 'flex', justifyContent: 'space-between' } }, [
      el('span', {}, fmt(days[0].key)), el('span', {}, `${total} partie(s)`), el('span', {}, fmt(days[29].key)),
    ]),
  ]);
}

function failedQuestions(rows) {
  const top = (rows || []).filter((r) => r.total >= 2 && r.fails > 0).slice(0, 10);
  if (!top.length) return el('p', { class: 'empty-state' }, 'Pas encore assez de réponses pour repérer des points difficiles.');
  return el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
    el('thead', {}, el('tr', {}, ['Question', 'Activité', 'Échecs', '% raté'].map((h, i) => el('th', { class: i >= 2 ? 'center' : '' }, h)))),
    el('tbody', {}, top.map((r) => el('tr', {}, [
      el('td', {}, truncate(r.questionText, 90)),
      el('td', { class: 'muted' }, r.activityTitle),
      el('td', { class: 'center' }, `${r.fails}/${r.total}`),
      el('td', { class: 'center' }, el('strong', { style: { color: r.failPct >= 50 ? '#ef4444' : r.failPct >= 30 ? '#f59e0b' : '#16a34a' } }, r.failPct + '%')),
    ]))),
  ]));
}

function truncate(s, n) { s = s || ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; }

function exportActivitiesCsv(rows) {
  const header = ['activite', 'type', 'theme', 'parties', 'apprenants', 'score_moyen_pct', 'duree_moy_s'];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push([r.activity, r.activity_type || '', r.theme || '', r.attempts, r.learners, r.avg_pct ?? '', r.avg_seconds ?? ''].map(csvCell).join(','));
  }
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: 'bilan-activites.csv' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Bilan activités téléchargé ✅');
}
function csvCell(v) { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

function activityTable(rows) {
  if (!rows.length) return el('p', { class: 'empty-state' }, 'Aucune activité jouée pour le moment.');
  return el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
    el('thead', {}, el('tr', {}, ['Activité', 'Thème', 'Parties', 'Apprenants', 'Score moyen', 'Durée moy.'].map((h, i) =>
      el('th', { class: i >= 2 ? 'center' : '' }, h)))),
    el('tbody', {}, rows.map((r) => el('tr', {}, [
      el('td', {}, r.activity), el('td', {}, themeLabel(r.theme)),
      el('td', { class: 'center' }, String(r.attempts)), el('td', { class: 'center' }, String(r.learners)),
      el('td', { class: 'center' }, r.avg_pct != null ? r.avg_pct + '%' : '—'),
      el('td', { class: 'center' }, r.avg_seconds != null ? r.avg_seconds + ' s' : '—'),
    ]))),
  ]));
}

function learnersTable(rows) {
  if (!rows.length) return el('p', { class: 'empty-state' }, 'Aucun apprenant pour le moment.');
  const hasExt = rows.some((r) => r.external_id);
  return el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
    el('thead', {}, el('tr', {}, [
      el('th', {}, 'Code anonyme'),
      hasExt ? el('th', {}, 'Réf. ERP') : null,
      el('th', { class: 'center' }, 'Activités'),
      el('th', { class: 'center' }, 'Parties'), el('th', { class: 'center' }, 'Score moyen'), el('th', {}, 'Dernière activité'),
    ])),
    el('tbody', {}, rows.map((r) => el('tr', { style: { cursor: 'pointer' }, onclick: () => showLearner(r.code) }, [
      el('td', {}, el('strong', { class: 'mono' }, r.code)),
      hasExt ? el('td', { class: 'mono muted' }, r.external_id || '—') : null,
      el('td', { class: 'center' }, String(r.activities_done)), el('td', { class: 'center' }, String(r.attempts)),
      el('td', { class: 'center' }, r.avg_pct != null ? r.avg_pct + '%' : '—'),
      el('td', {}, formatDateTime(r.last_seen)),
    ]))),
  ]));
}

async function showLearner(code) {
  clear(host);
  host.append(el('p', { class: 'empty-state' }, 'Chargement…'));
  let data;
  try { data = await adminFetch('GET', `/api/admin/learners/${encodeURIComponent(code)}`); }
  catch (e) { clear(host); host.append(el('p', { class: 'empty-state' }, 'Erreur : ' + e.message)); return; }

  const attempts = data.attempts || [], events = data.events || [];
  const attemptsTable = attempts.length
    ? el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
        el('thead', {}, el('tr', {}, ['Activité', 'Thème', 'Score', 'Durée', 'Terminée le'].map((h, i) =>
          el('th', { class: i === 2 || i === 3 ? 'center' : '' }, h)))),
        el('tbody', {}, attempts.map((a) => el('tr', {}, [
          el('td', {}, a.activity), el('td', {}, themeLabel(a.theme)),
          el('td', { class: 'center' }, a.maxScore ? `${a.score}/${a.maxScore} (${Math.round((100 * a.score) / a.maxScore)}%)`
            : (a.details?.total != null ? `${a.details.total} ${a.details.unit || ''}` : '✓')),
          el('td', { class: 'center' }, formatDuration(a.durationMs)), el('td', {}, formatDateTime(a.finishedAt)),
        ]))),
      ]))
    : el('p', { class: 'empty-state' }, 'Aucune activité terminée.');

  const timeline = el('ul', { class: 'stack', style: { listStyle: 'none', padding: 0 } }, events.map((e) =>
    el('li', { class: 'info-card', style: { margin: 0 } }, [
      el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' } }, [
        el('strong', {}, EVENT_LABEL[e.type] || e.type), el('span', { class: 'muted' }, formatDateTime(e.createdAt)),
      ]),
      el('div', { class: 'muted', style: { fontSize: '0.85rem' } }, [e.activity, summarize(e.data)].filter(Boolean).join(' · ')),
    ])));

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('button', { class: 'back-link', onclick: showOverview }, '← Tous les apprenants'),
    el('h2', {}, ['Apprenant ', el('span', { class: 'mono' }, code)]),
    el('p', { class: 'muted' }, `Créé le ${formatDateTime(data.learner.created_at)} · vu le ${formatDateTime(data.learner.last_seen)}.`
      + (data.learner.external_id ? ` · Réf. ERP : ${data.learner.external_id}` : '')),
    el('h2', { class: 'section-title' }, '🎮 Activités réalisées'), attemptsTable,
    el('h2', { class: 'section-title' }, '🕑 Journal récent'),
    events.length ? timeline : el('p', { class: 'empty-state' }, 'Aucune interaction.'),
  ]));
}

function summarize(data) {
  if (data == null || typeof data !== 'object') return data ?? '';
  if (data.correct != null) return data.correct ? '✅' : '❌';
  if (data.total != null) return `${data.total}`;
  if (data.score != null) return `score ${data.score}${data.maxScore ? '/' + data.maxScore : ''}`;
  return '';
}

async function exportCsv() {
  try {
    const res = await fetch('/api/admin/export.csv', { headers: { 'x-admin-key': state.key } });
    if (!res.ok) throw new Error('export');
    const url = URL.createObjectURL(await res.blob());
    const a = el('a', { href: url, download: 'suivi-apprenants.csv' });
    document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast('Export téléchargé ✅');
  } catch { toast('Échec de l\'export'); }
}
