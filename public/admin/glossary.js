// Onglet « Glossaire » : liste des termes + éditeur (terme, catégorie,
// définition, comparaison imagée, synonymes).

import { el, clear, toast } from '/js/ui.js';
import { adminFetch, field, bindInput, bindTextarea, bindSelect, confirmDelete } from './core.js';

let host;
let categories = [];

export function render() { host = el('div'); showList(); return host; }

function catOptions() {
  return [{ value: '', label: '— Aucune catégorie —' }]
    .concat(categories.map((c) => ({ value: c.id, label: `${c.icon || ''} ${c.label}`.trim() })));
}
function catLabel(id) {
  const c = categories.find((x) => x.id === id);
  return c ? `${c.icon || ''} ${c.label}`.trim() : '—';
}

async function showList() {
  clear(host);
  host.append(el('p', { class: 'empty-state' }, 'Chargement…'));
  let data;
  try { data = await adminFetch('GET', '/api/admin/glossary'); }
  catch (e) { clear(host); host.append(el('p', { class: 'empty-state' }, 'Erreur : ' + e.message)); return; }
  categories = data.categories || [];
  const terms = data.terms || [];

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [
      el('h2', { style: { margin: 0, flex: 1 } }, `Glossaire (${terms.length} terme${terms.length > 1 ? 's' : ''})`),
      el('button', { class: 'btn', onclick: () => edit(empty(), true) }, '＋ Ajouter un terme'),
    ]),
    terms.length
      ? el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
          el('thead', {}, el('tr', {}, ['Terme', 'Catégorie', 'Définition', 'Actions'].map((h) => el('th', {}, h)))),
          el('tbody', {}, terms.map((t) => el('tr', {}, [
            el('td', {}, el('strong', {}, t.term)),
            el('td', {}, catLabel(t.category)),
            el('td', {}, el('span', { class: 'muted' }, truncate(t.definition, 90))),
            el('td', {}, el('div', { style: { display: 'flex', gap: '0.3rem' } }, [
              el('button', { class: 'btn ghost', onclick: () => startEdit(t.slug) }, '✏️ Éditer'),
              el('button', { class: 'btn ghost danger', onclick: () => remove(t) }, '🗑️'),
            ])),
          ]))),
        ]))
      : el('p', { class: 'empty-state' }, 'Aucun terme. Ajoutez-en un !'),
  ]));
}

function truncate(s, n) { s = s || ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function empty() { return { term: '', category: '', definition: '', example: '', aliasesText: '' }; }

async function startEdit(slug) {
  try {
    const t = await adminFetch('GET', '/api/admin/glossary');
    const term = (t.terms || []).find((x) => x.slug === slug);
    if (!term) return toast('Terme introuvable');
    edit({ ...term, aliasesText: (term.aliases || []).join(', ') }, false);
  } catch (e) { toast(e.message); }
}

async function remove(t) {
  if (!confirmDelete(`le terme « ${t.term} »`)) return;
  try { await adminFetch('DELETE', `/api/admin/glossary/${encodeURIComponent(t.slug)}`); toast('Terme supprimé'); showList(); }
  catch (e) { toast(e.message); }
}

function edit(t, isNew) {
  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('button', { class: 'back-link', onclick: () => { if (confirm('Quitter sans enregistrer ?')) showList(); } }, '← Liste'),
    el('h2', {}, isNew ? 'Nouveau terme' : `Éditer « ${t.term} »`),
    el('div', { class: 'row-2' }, [
      field('Terme *', bindInput(t, 'term', { placeholder: 'Ex. Cookie' })),
      field('Catégorie', bindSelect(t, 'category', catOptions())),
    ]),
    field('Définition * (simple, pour débutants)', bindTextarea(t, 'definition', { rows: 3, placeholder: 'Explique le terme en une ou deux phrases claires, sans jargon.' })),
    field('Comparaison imagée 💡', bindTextarea(t, 'example', { rows: 2, placeholder: 'Une image du quotidien : « Comme… »' }),
      'Exemple parlant, sous forme de comparaison, pour rassurer et faire comprendre.'),
    field('Synonymes / autres noms', bindInput(t, 'aliasesText', { placeholder: 'Séparés par des virgules : appli, app' }),
      'Servent aussi à retrouver le terme via la recherche.'),
    el('div', { class: 'admin-toolbar', style: { marginTop: '1rem' } }, [
      el('button', { class: 'btn lg', onclick: () => save(t, isNew) }, '💾 Enregistrer'),
      el('button', { class: 'btn secondary', onclick: showList }, 'Annuler'),
    ]),
  ]));
}

async function save(t, isNew) {
  if (!t.term || !t.term.trim()) { toast('Le terme est obligatoire'); return; }
  if (!t.definition || !t.definition.trim()) { toast('La définition est obligatoire'); return; }
  const payload = {
    term: t.term, category: t.category || null, definition: t.definition,
    example: t.example || null,
    aliases: (t.aliasesText || '').split(',').map((a) => a.trim()).filter(Boolean),
  };
  try {
    if (isNew) await adminFetch('POST', '/api/admin/glossary', payload);
    else await adminFetch('PUT', `/api/admin/glossary/${encodeURIComponent(t.slug)}`, payload);
    toast('Terme enregistré ✅'); showList();
  } catch (e) { toast('Erreur : ' + e.message); }
}
