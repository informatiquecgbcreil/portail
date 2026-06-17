// Onglet « Leçons & tutos » : liste + éditeur Markdown avec aperçu.

import { el, clear, toast } from '/js/ui.js';
import { renderMarkdown } from '/js/lib/markdown.js';
import {
  adminFetch, field, bindInput, bindNumber, bindTextarea, bindSelect,
  themeOptions, statusBadge, confirmDelete, state,
} from './core.js';

const CAT_OPTS = [{ value: 'lecon', label: '📖 Leçon' }, { value: 'tuto', label: '🛠️ Tuto' }, { value: 'ressource', label: '🔗 Ressource' }];
const STATUS_OPTS = [{ value: 'published', label: 'Publié' }, { value: 'draft', label: 'Brouillon' }];

let host;
export function render() { host = el('div'); showList(); return host; }

async function showList() {
  clear(host);
  host.append(el('p', { class: 'empty-state' }, 'Chargement…'));
  let data;
  try { data = await adminFetch('GET', '/api/admin/lessons'); }
  catch (e) { clear(host); host.append(el('p', { class: 'empty-state' }, 'Erreur : ' + e.message)); return; }

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [
      el('h2', { style: { margin: 0, flex: 1 } }, 'Leçons & tutos'),
      el('button', { class: 'btn', onclick: () => edit(empty(), true) }, '＋ Créer'),
    ]),
    data.lessons.length
      ? el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
          el('thead', {}, el('tr', {}, ['Titre', 'Catégorie', 'Thème', 'Statut', 'Actions'].map((h, i) =>
            el('th', { class: i === 3 ? 'center' : '' }, h)))),
          el('tbody', {}, data.lessons.map((l) => el('tr', {}, [
            el('td', {}, el('strong', {}, `${l.icon || ''} ${l.title}`)),
            el('td', {}, (CAT_OPTS.find((c) => c.value === l.category) || {}).label || l.category),
            el('td', {}, themeName(l.theme)),
            el('td', { class: 'center' }, statusBadge(l.status)),
            el('td', {}, el('div', { style: { display: 'flex', gap: '0.3rem' } }, [
              el('button', { class: 'btn ghost', onclick: () => startEdit(l.slug) }, '✏️ Éditer'),
              el('button', { class: 'btn ghost danger', onclick: () => remove(l) }, '🗑️'),
            ])),
          ]))),
        ]))
      : el('p', { class: 'empty-state' }, 'Aucune leçon. Créez-en une !'),
  ]));
}

function themeName(id) { const t = state.themes.find((x) => x.id === id); return t ? `${t.icon} ${t.short || t.label}` : '—'; }
function empty() { return { title: '', theme: null, icon: '', category: 'lecon', description: '', estimatedMinutes: null, status: 'draft', body: '' }; }

async function startEdit(slug) {
  try { edit(await adminFetch('GET', `/api/admin/lessons/${encodeURIComponent(slug)}`), false); }
  catch (e) { toast(e.message); }
}
async function remove(l) {
  if (!confirmDelete(`la leçon « ${l.title} »`)) return;
  try { await adminFetch('DELETE', `/api/admin/lessons/${encodeURIComponent(l.slug)}`); toast('Leçon supprimée'); showList(); }
  catch (e) { toast(e.message); }
}

function edit(l, isNew) {
  const preview = el('article', { class: 'lesson-body', html: renderMarkdown(l.body || '') });
  const bodyArea = el('textarea', { class: 'code', rows: 16, 'aria-label': 'Contenu Markdown',
    oninput: (e) => { l.body = e.target.value; preview.innerHTML = renderMarkdown(l.body); } }, l.body || '');

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('button', { class: 'back-link', onclick: () => { if (confirm('Quitter sans enregistrer ?')) showList(); } }, '← Liste'),
    el('h2', {}, isNew ? 'Nouvelle leçon / tuto' : 'Éditer la leçon'),
    field('Titre *', bindInput(l, 'title')),
    el('div', { class: 'row-2' }, [
      field('Catégorie', bindSelect(l, 'category', CAT_OPTS)),
      field('Thème', bindSelect(l, 'theme', themeOptions())),
    ]),
    el('div', { class: 'row-2' }, [
      field('Icône (emoji)', bindInput(l, 'icon', { placeholder: '📖' })),
      field('Durée estimée (min)', bindNumber(l, 'estimatedMinutes', { min: 0 })),
    ]),
    field('Description courte', bindTextarea(l, 'description', { rows: 2 })),
    field('Statut', bindSelect(l, 'status', STATUS_OPTS)),
    el('h3', { class: 'section-title' }, '✍️ Contenu (Markdown)'),
    el('div', { class: 'row-2' }, [
      field('Source', bodyArea, 'Markdown : # titre, **gras**, *italique*, - listes, > citation, [lien](url)'),
      field('Aperçu', el('div', { class: 'editor-card', style: { background: '#fff' } }, preview)),
    ]),
    el('div', { class: 'admin-toolbar', style: { marginTop: '1rem' } }, [
      el('button', { class: 'btn lg', onclick: () => save(l, isNew) }, '💾 Enregistrer'),
      el('button', { class: 'btn secondary', onclick: showList }, 'Annuler'),
    ]),
  ]));
}

async function save(l, isNew) {
  if (!l.title || !l.title.trim()) { toast('Le titre est obligatoire'); return; }
  const payload = {
    title: l.title, theme: l.theme || null, icon: l.icon || null, category: l.category || 'lecon',
    description: l.description || null, estimatedMinutes: l.estimatedMinutes, status: l.status || 'published', body: l.body || '',
  };
  try {
    if (isNew) await adminFetch('POST', '/api/admin/lessons', payload);
    else await adminFetch('PUT', `/api/admin/lessons/${encodeURIComponent(l.slug)}`, payload);
    toast('Leçon enregistrée ✅'); showList();
  } catch (e) { toast('Erreur : ' + e.message); }
}
