// Onglet « Activités » : liste + éditeur complet (quiz, escape, défis,
// simulateur) avec repli « JSON avancé » pour une maîtrise totale.

import { el, clear, toast } from '/js/ui.js';
import {
  adminFetch, field, bindInput, bindNumber, bindTextarea, bindSelect,
  themeOptions, statusBadge, confirmDelete, moveControls, state,
} from './core.js';

const TYPE_LABEL = { quiz: 'Quiz', escape: 'Escape game', enigma: 'Défis', counter: 'Simulateur' };
const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];
const STATUS_OPTS = [{ value: 'published', label: 'Publié' }, { value: 'draft', label: 'Brouillon' }];

let host;
export function render() { host = el('div'); showList(); return host; }

// --- Liste -----------------------------------------------------------------

async function showList() {
  clear(host);
  host.append(el('p', { class: 'empty-state' }, 'Chargement…'));
  let data;
  try { data = await adminFetch('GET', '/api/admin/activities'); }
  catch (e) { clear(host); host.append(el('p', { class: 'empty-state' }, 'Erreur : ' + e.message)); return; }

  const typeSel = el('select', { 'aria-label': 'Type d\'activité' },
    Object.entries(TYPE_LABEL).map(([v, l]) => el('option', { value: v }, l)));

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [
      el('h2', { style: { margin: 0, flex: 1 } }, 'Activités'),
      typeSel,
      el('button', { class: 'btn', onclick: () => newActivity(typeSel.value) }, '＋ Créer'),
    ]),
    data.activities.length
      ? el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
          el('thead', {}, el('tr', {}, [
            el('th', {}, 'Titre'), el('th', {}, 'Type'), el('th', {}, 'Thème'),
            el('th', { class: 'center' }, 'Statut'), el('th', {}, 'Actions'),
          ])),
          el('tbody', {}, data.activities.map(rowFor)),
        ]))
      : el('p', { class: 'empty-state' }, 'Aucune activité. Créez-en une !'),
  ]));
}

function rowFor(a) {
  return el('tr', {}, [
    el('td', {}, [el('strong', {}, `${a.icon || ''} ${a.title}`)]),
    el('td', {}, TYPE_LABEL[a.type] || a.type),
    el('td', {}, themeName(a.theme)),
    el('td', { class: 'center' }, statusBadge(a.status)),
    el('td', {}, el('div', { style: { display: 'flex', gap: '0.3rem', flexWrap: 'wrap' } }, [
      el('button', { class: 'btn ghost', onclick: () => startEdit(a.slug) }, '✏️ Éditer'),
      (a.type === 'quiz' || a.type === 'enigma')
        ? el('button', { class: 'btn ghost', title: 'Mode présentation (vidéoprojecteur)', onclick: () => window.open('/#/presenter/' + encodeURIComponent(a.slug), '_blank') }, '▶️ Présenter')
        : null,
      el('button', { class: 'btn ghost', onclick: () => duplicate(a.slug) }, '⧉ Dupliquer'),
      el('button', { class: 'btn ghost danger', onclick: () => remove(a) }, '🗑️'),
    ])),
  ]);
}

function themeName(id) { const t = state.themes.find((x) => x.id === id); return t ? `${t.icon} ${t.short || t.label}` : '—'; }

async function duplicate(slug) {
  try { await adminFetch('POST', `/api/admin/activities/${encodeURIComponent(slug)}/duplicate`); toast('Copie créée (brouillon)'); showList(); }
  catch (e) { toast(e.message); }
}
async function remove(a) {
  if (!confirmDelete(`l'activité « ${a.title} »`)) return;
  try { await adminFetch('DELETE', `/api/admin/activities/${encodeURIComponent(a.slug)}`); toast('Activité supprimée'); showList(); }
  catch (e) { toast(e.message); }
}

// --- Création / édition ----------------------------------------------------

function emptyContent(type) {
  if (type === 'quiz') return { passScore: 70, questions: [] };
  if (type === 'escape') return { intro: '', outro: '', steps: [] };
  if (type === 'enigma') return { challenges: [] };
  if (type === 'counter') return { unit: '', intro: '', inputs: [], tiers: [], tips: [], equivalence: null };
  return {};
}

function newActivity(type) { editActivity({ type, title: '', theme: null, icon: '', description: '', level: '', estimatedMinutes: null, timeLimitSeconds: null, status: 'draft', ...emptyContent(type) }, true); }

async function startEdit(slug) {
  try { editActivity(await adminFetch('GET', `/api/admin/activities/${encodeURIComponent(slug)}`), false); }
  catch (e) { toast(e.message); }
}

function editActivity(a, isNew) {
  let advanced = false;
  let advancedText = '';

  function rerender() {
    clear(host);
    const common = el('div', { class: 'stack' }, [
      field('Titre *', bindInput(a, 'title', { label: 'Titre' })),
      el('div', { class: 'row-2' }, [
        field('Thème', bindSelect(a, 'theme', themeOptions())),
        field('Icône (emoji)', bindInput(a, 'icon', { placeholder: '🎯' })),
      ]),
      field('Description', bindTextarea(a, 'description', { rows: 2 })),
      el('div', { class: 'row-2' }, [
        field('Niveau', bindInput(a, 'level', { placeholder: 'Débutant' })),
        field('Durée estimée (min)', bindNumber(a, 'estimatedMinutes', { min: 0 })),
      ]),
      el('div', { class: 'row-2' }, [
        field('Chrono (secondes, 0 = aucun)', bindNumber(a, 'timeLimitSeconds', { min: 0 }), 'Limite de temps ; à 0 ou vide, pas de chronomètre.'),
        field('Statut', bindSelect(a, 'status', STATUS_OPTS)),
      ]),
    ]);

    const advToggle = el('label', { style: { display: 'flex', gap: '0.5rem', alignItems: 'center', margin: '1rem 0' } }, [
      el('input', { type: 'checkbox', checked: advanced, onchange: (e) => {
        advanced = e.target.checked;
        if (advanced) advancedText = JSON.stringify(extractContent(a), null, 2);
        else { try { Object.assign(a, JSON.parse(advancedText)); } catch { toast('JSON invalide, modifications avancées ignorées'); } }
        rerender();
      } }),
      el('strong', {}, '⚙️ Édition avancée (JSON brut du contenu)'),
    ]);

    const contentNode = advanced
      ? field('Contenu JSON', el('textarea', { class: 'code', rows: 18, oninput: (e) => { advancedText = e.target.value; } }, advancedText),
          'Structure interne de l\'activité. Pour experts.')
      : contentEditor(a, rerender);

    host.append(el('div', { class: 'stack' }, [
      el('button', { class: 'back-link', onclick: () => { if (confirm('Quitter sans enregistrer ?')) showList(); } }, '← Liste des activités'),
      el('h2', {}, [isNew ? 'Nouvelle activité — ' : 'Éditer — ', el('span', { class: 'badge' }, TYPE_LABEL[a.type] || a.type)]),
      common,
      advToggle,
      el('h3', { class: 'section-title' }, '🧩 Contenu'),
      contentNode,
      el('div', { class: 'admin-toolbar', style: { marginTop: '1.5rem' } }, [
        el('button', { class: 'btn lg', onclick: () => save(a, isNew, advanced, () => advancedText) }, '💾 Enregistrer'),
        el('button', { class: 'btn secondary', onclick: showList }, 'Annuler'),
      ]),
    ]));
  }
  rerender();
}

function extractContent(a) {
  if (a.type === 'quiz') return { passScore: a.passScore ?? 70, questions: a.questions || [] };
  if (a.type === 'escape') return { intro: a.intro || '', outro: a.outro || '', steps: a.steps || [] };
  if (a.type === 'enigma') return { challenges: a.challenges || [] };
  if (a.type === 'counter') return { unit: a.unit || '', intro: a.intro || '', inputs: a.inputs || [], tiers: a.tiers || [], tips: a.tips || [], equivalence: a.equivalence || null };
  return {};
}

async function save(a, isNew, advanced, getAdvancedText) {
  if (!a.title || !a.title.trim()) { toast('Le titre est obligatoire'); return; }
  let content;
  if (advanced) {
    try { content = JSON.parse(getAdvancedText()); }
    catch { toast('JSON du contenu invalide'); return; }
  } else { content = extractContent(a); }

  const payload = {
    type: a.type, theme: a.theme || null, title: a.title, description: a.description || null,
    icon: a.icon || null, level: a.level || null, estimatedMinutes: a.estimatedMinutes,
    timeLimitSeconds: a.timeLimitSeconds, status: a.status || 'published', content,
  };
  try {
    if (isNew) await adminFetch('POST', '/api/admin/activities', payload);
    else await adminFetch('PUT', `/api/admin/activities/${encodeURIComponent(a.slug)}`, payload);
    toast('Activité enregistrée ✅');
    showList();
  } catch (e) { toast('Erreur : ' + e.message); }
}

// --- Éditeurs de contenu par type -----------------------------------------

function card(title, controls, body) {
  return el('div', { class: 'editor-card' }, [
    el('div', { class: 'editor-card-head' }, [el('strong', {}, title), el('div', { style: { display: 'flex', gap: '0.3rem' } }, controls)]),
    body,
  ]);
}
function addBtn(label, onclick) { return el('button', { class: 'btn secondary', type: 'button', onclick }, label); }
function delBtn(onclick) { return el('button', { class: 'btn ghost danger', type: 'button', title: 'Supprimer', onclick }, '🗑️'); }

function contentEditor(a, rerender) {
  if (a.type === 'quiz') return quizEditor(a, rerender);
  if (a.type === 'enigma') return enigmaEditor(a, rerender);
  if (a.type === 'escape') return escapeEditor(a, rerender);
  if (a.type === 'counter') return counterEditor(a, rerender);
  return el('p', { class: 'muted' }, 'Type inconnu.');
}

// Choix avec sélection de la bonne réponse (radio). `holder[answerKey]` = id du bon choix.
function choiceEditor(choices, holder, answerKey, groupName, rerender) {
  return el('div', { class: 'stack' }, [
    ...choices.map((c, i) => el('div', { class: 'picked-item' }, [
      el('input', { type: 'radio', name: groupName, checked: holder[answerKey] === c.id, title: 'Bonne réponse',
        onchange: () => { holder[answerKey] = c.id; } }),
      bindInput(c, 'text', { label: 'Réponse', placeholder: 'Texte de la réponse' }),
      delBtn(() => { choices.splice(i, 1); rerender(); }),
    ])),
    addBtn('＋ Réponse', () => {
      const used = new Set(choices.map((c) => c.id));
      const id = LETTERS.find((l) => !used.has(l)) || String(choices.length);
      choices.push({ id, text: '' }); rerender();
    }),
    el('p', { class: 'hint' }, 'Cochez le bouton radio de la bonne réponse.'),
  ]);
}

function quizEditor(a, rerender) {
  a.questions ||= [];
  return el('div', {}, [
    field('Score de réussite (%)', bindNumber(a, 'passScore', { min: 0, max: 100 })),
    ...a.questions.map((q, i) => {
      q.choices ||= [];
      return card(`Question ${i + 1}`, [moveControls(a.questions, i, rerender), delBtn(() => { a.questions.splice(i, 1); rerender(); })],
        el('div', { class: 'stack' }, [
          field('Énoncé', bindTextarea(q, 'text', { rows: 2 })),
          field('Réponses', choiceEditor(q.choices, q, 'answer', 'q' + i, rerender)),
          field('Explication (affichée après réponse)', bindTextarea(q, 'explanation', { rows: 2 })),
        ]));
    }),
    addBtn('＋ Ajouter une question', () => { a.questions.push({ id: 'q' + (a.questions.length + 1), text: '', choices: [{ id: 'a', text: '' }, { id: 'b', text: '' }], answer: 'a', explanation: '' }); rerender(); }),
  ]);
}

function enigmaEditor(a, rerender) {
  a.challenges ||= [];
  return el('div', {}, [
    ...a.challenges.map((c, i) => {
      const fmtSel = el('select', { 'aria-label': 'Format', onchange: (e) => { c.format = e.target.value; rerender(); } },
        [['truefalse', 'Vrai / Faux'], ['choice', 'Choix multiple'], ['text', 'Réponse libre']].map(([v, l]) =>
          el('option', { value: v, selected: c.format === v }, l)));
      let specific;
      if (c.format === 'truefalse') {
        specific = el('div', { class: 'stack' }, [
          field('Affirmation', bindTextarea(c, 'statement', { rows: 2 })),
          field('Réponse correcte', el('select', { onchange: (e) => { c.answer = e.target.value === 'true'; } },
            [['true', 'Vrai'], ['false', 'Faux']].map(([v, l]) => el('option', { value: v, selected: String(!!c.answer) === v }, l)))),
        ]);
      } else if (c.format === 'choice') {
        c.choices ||= [];
        specific = el('div', { class: 'stack' }, [
          field('Question', bindTextarea(c, 'question', { rows: 2 })),
          field('Réponses', choiceEditor(c.choices, c, 'answer', 'c' + i, rerender)),
        ]);
      } else {
        specific = el('div', { class: 'stack' }, [
          field('Question', bindTextarea(c, 'question', { rows: 2 })),
          field('Réponse attendue', bindInput(c, 'answer')),
          field('Variantes acceptées (séparées par des virgules)',
            el('input', { value: (c.accept || []).join(', '), oninput: (e) => { c.accept = e.target.value.split(',').map((s) => s.trim()).filter(Boolean); } })),
        ]);
      }
      return card(`Défi ${i + 1}`, [moveControls(a.challenges, i, rerender), delBtn(() => { a.challenges.splice(i, 1); rerender(); })],
        el('div', { class: 'stack' }, [field('Format', fmtSel), specific, field('Explication', bindTextarea(c, 'explanation', { rows: 2 }))]));
    }),
    addBtn('＋ Ajouter un défi', () => { a.challenges.push({ id: 'c' + (a.challenges.length + 1), format: 'truefalse', statement: '', answer: true, explanation: '' }); rerender(); }),
  ]);
}

function escapeEditor(a, rerender) {
  a.steps ||= [];
  return el('div', {}, [
    field('Introduction', bindTextarea(a, 'intro', { rows: 3 })),
    ...a.steps.map((s, i) => {
      s.puzzle ||= { type: 'choice', prompt: '', choices: [], hint: '', success: '' };
      const p = s.puzzle;
      const typeSel = el('select', { 'aria-label': 'Type d\'énigme', onchange: (e) => { p.type = e.target.value; rerender(); } },
        [['choice', 'Choix multiple'], ['text', 'Réponse / code']].map(([v, l]) => el('option', { value: v, selected: (p.type === 'code' ? 'text' : p.type) === v }, l)));
      const puzzleSpecific = (p.type === 'choice')
        ? (p.choices ||= [], field('Réponses', choiceEditor(p.choices, p, 'solution', 's' + i, rerender)))
        : el('div', { class: 'stack' }, [
            field('Solution (code/mot attendu)', bindInput(p, 'solution')),
            field('Variantes acceptées (virgules)', el('input', { value: (p.accept || []).join(', '), oninput: (e) => { p.accept = e.target.value.split(',').map((x) => x.trim()).filter(Boolean); } })),
          ]);
      return card(`Étape ${i + 1}`, [moveControls(a.steps, i, rerender), delBtn(() => { a.steps.splice(i, 1); rerender(); })],
        el('div', { class: 'stack' }, [
          field('Titre de l\'étape', bindInput(s, 'title')),
          field('Mise en situation (récit)', bindTextarea(s, 'narrative', { rows: 2 })),
          field('Type d\'énigme', typeSel),
          field('Consigne / question', bindTextarea(p, 'prompt', { rows: 2 })),
          puzzleSpecific,
          field('Indice', bindInput(p, 'hint')),
          field('Message de réussite', bindTextarea(p, 'success', { rows: 2 })),
        ]));
    }),
    addBtn('＋ Ajouter une étape', () => { a.steps.push({ id: 's' + (a.steps.length + 1), title: '', narrative: '', puzzle: { type: 'choice', prompt: '', choices: [{ id: 'a', text: '' }, { id: 'b', text: '' }], solution: 'a', hint: '', success: '' } }); rerender(); }),
    field('Conclusion', bindTextarea(a, 'outro', { rows: 3 })),
  ]);
}

function counterEditor(a, rerender) {
  a.inputs ||= []; a.tiers ||= []; a.tips ||= []; a.equivalence ||= {};
  return el('div', {}, [
    field('Unité du résultat', bindInput(a, 'unit', { placeholder: 'g CO₂e / jour' })),
    field('Introduction', bindTextarea(a, 'intro', { rows: 3 })),
    el('h4', {}, 'Curseurs (entrées)'),
    ...a.inputs.map((inp, i) => card(`Entrée ${i + 1}`, [moveControls(a.inputs, i, rerender), delBtn(() => { a.inputs.splice(i, 1); rerender(); })],
      el('div', { class: 'stack' }, [
        field('Identifiant', bindInput(inp, 'id', { placeholder: 'streaming' })),
        field('Libellé', bindInput(inp, 'label')),
        el('div', { class: 'row-2' }, [
          field('Type', bindSelect(inp, 'type', [{ value: 'range', label: 'Curseur' }, { value: 'number', label: 'Nombre' }])),
          field('Facteur (×)', bindNumber(inp, 'factor', { step: 0.1 })),
        ]),
        el('div', { class: 'row-2' }, [field('Min', bindNumber(inp, 'min')), field('Max', bindNumber(inp, 'max'))]),
        el('div', { class: 'row-2' }, [field('Pas', bindNumber(inp, 'step', { step: 0.1 })), field('Défaut', bindNumber(inp, 'default', { step: 0.1 }))]),
        field('Aide', bindInput(inp, 'help')),
      ]))),
    addBtn('＋ Ajouter un curseur', () => { a.inputs.push({ id: 'champ' + (a.inputs.length + 1), label: '', type: 'range', min: 0, max: 10, step: 1, default: 0, factor: 1, help: '' }); rerender(); }),
    el('h4', { style: { marginTop: '1rem' } }, 'Paliers de résultat'),
    ...a.tiers.map((t, i) => card(`Palier ${i + 1}`, [moveControls(a.tiers, i, rerender), delBtn(() => { a.tiers.splice(i, 1); rerender(); })],
      el('div', { class: 'stack' }, [
        field('Seuil maximum (vide = au-delà)', bindNumber(t, 'max')),
        field('Étiquette', bindInput(t, 'label')),
        field('Message', bindTextarea(t, 'message', { rows: 2 })),
      ]))),
    addBtn('＋ Ajouter un palier', () => { a.tiers.push({ max: null, label: '', message: '' }); rerender(); }),
    field('Conseils (un par ligne)',
      el('textarea', { rows: 5, oninput: (e) => { a.tips = e.target.value.split('\n').map((s) => s.trim()).filter(Boolean); } }, (a.tips || []).join('\n'))),
    el('h4', {}, 'Équivalence concrète (optionnel)'),
    el('div', { class: 'row-2' }, [
      field('Libellé', bindInput(a.equivalence, 'label', { placeholder: 'km en voiture' })),
      field('Grammes par unité', bindNumber(a.equivalence, 'gramsPerUnit', { step: 0.1 })),
    ]),
    field('Icône', bindInput(a.equivalence, 'icon', { placeholder: '🚗' })),
  ]);
}
