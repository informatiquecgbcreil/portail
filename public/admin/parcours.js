// Onglet « Parcours » : liste + éditeur (assemblage ordonné d'activités et
// de leçons).

import { el, clear, toast } from '/js/ui.js';
import {
  adminFetch, field, bindInput, bindTextarea, bindSelect,
  themeOptions, statusBadge, confirmDelete, moveControls, state,
} from './core.js';

const STATUS_OPTS = [{ value: 'published', label: 'Publié' }, { value: 'draft', label: 'Brouillon' }];

let host;
let activities = [];
let lessons = [];

export function render() { host = el('div'); showList(); return host; }

async function loadRefs() {
  const [a, l] = await Promise.all([adminFetch('GET', '/api/admin/activities'), adminFetch('GET', '/api/admin/lessons')]);
  activities = a.activities; lessons = l.lessons;
}

function refTitle(kind, slug) {
  const list = kind === 'lesson' ? lessons : activities;
  const it = list.find((x) => x.slug === slug);
  return it ? `${it.icon || ''} ${it.title}` : `⚠️ ${slug} (introuvable)`;
}

async function showList() {
  clear(host);
  host.append(el('p', { class: 'empty-state' }, 'Chargement…'));
  let data;
  try { data = await adminFetch('GET', '/api/admin/parcours'); await loadRefs(); }
  catch (e) { clear(host); host.append(el('p', { class: 'empty-state' }, 'Erreur : ' + e.message)); return; }

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [
      el('h2', { style: { margin: 0, flex: 1 } }, 'Parcours guidés'),
      el('button', { class: 'btn', onclick: () => edit({ title: '', theme: null, icon: '', description: '', status: 'draft', items: [] }, true) }, '＋ Créer'),
    ]),
    data.parcours.length
      ? el('div', { class: 'table-wrap' }, el('table', { class: 'data' }, [
          el('thead', {}, el('tr', {}, ['Titre', 'Thème', 'Étapes', 'Statut', 'Actions'].map((h, i) =>
            el('th', { class: i === 2 || i === 3 ? 'center' : '' }, h)))),
          el('tbody', {}, data.parcours.map((p) => el('tr', {}, [
            el('td', {}, el('strong', {}, `${p.icon || '🛤️'} ${p.title}`)),
            el('td', {}, themeName(p.theme)),
            el('td', { class: 'center' }, String(p.steps)),
            el('td', { class: 'center' }, statusBadge(p.status)),
            el('td', {}, el('div', { style: { display: 'flex', gap: '0.3rem' } }, [
              el('button', { class: 'btn ghost', onclick: () => startEdit(p.slug) }, '✏️ Éditer'),
              el('button', { class: 'btn ghost danger', onclick: () => remove(p) }, '🗑️'),
            ])),
          ]))),
        ]))
      : el('p', { class: 'empty-state' }, 'Aucun parcours. Créez-en un !'),
  ]));
}

function themeName(id) { const t = state.themes.find((x) => x.id === id); return t ? `${t.icon} ${t.short || t.label}` : '—'; }

async function startEdit(slug) {
  try {
    const p = await adminFetch('GET', `/api/admin/parcours/${encodeURIComponent(slug)}`);
    // Normalise les items en { kind, refSlug }
    p.items = (p.items || []).map((it) => ({ kind: it.kind, refSlug: it.refSlug }));
    edit(p, false);
  } catch (e) { toast(e.message); }
}
async function remove(p) {
  if (!confirmDelete(`le parcours « ${p.title} »`)) return;
  try { await adminFetch('DELETE', `/api/admin/parcours/${encodeURIComponent(p.slug)}`); toast('Parcours supprimé'); showList(); }
  catch (e) { toast(e.message); }
}

function edit(p, isNew) {
  p.items ||= [];

  function rerender() {
    clear(host);

    const itemsNode = p.items.length
      ? el('div', { class: 'item-picker' }, p.items.map((it, i) => el('div', { class: 'picked-item' }, [
          el('span', { class: 'grip', 'aria-hidden': 'true' }, String(i + 1)),
          el('span', { class: 'badge' }, it.kind === 'lesson' ? '📖' : '🎮'),
          el('span', { class: 'pi-title' }, refTitle(it.kind, it.refSlug)),
          moveControls(p.items, i, rerender),
          el('button', { class: 'btn ghost danger', type: 'button', title: 'Retirer', onclick: () => { p.items.splice(i, 1); rerender(); } }, '🗑️'),
        ])))
      : el('p', { class: 'empty-state' }, 'Aucune étape pour l\'instant. Ajoutez des activités ou des leçons ci-dessous.');

    const actSel = el('select', { 'aria-label': 'Activité à ajouter' },
      [el('option', { value: '' }, '— Choisir une activité —'), ...activities.map((a) => el('option', { value: a.slug }, `${a.icon || ''} ${a.title}`))]);
    const lesSel = el('select', { 'aria-label': 'Leçon à ajouter' },
      [el('option', { value: '' }, '— Choisir une leçon —'), ...lessons.map((l) => el('option', { value: l.slug }, `${l.icon || ''} ${l.title}`))]);

    host.append(el('div', { class: 'stack' }, [
      el('button', { class: 'back-link', onclick: () => { if (confirm('Quitter sans enregistrer ?')) showList(); } }, '← Liste'),
      el('h2', {}, isNew ? 'Nouveau parcours' : 'Éditer le parcours'),
      field('Titre *', bindInput(p, 'title')),
      el('div', { class: 'row-2' }, [
        field('Thème', bindSelect(p, 'theme', themeOptions())),
        field('Icône', bindInput(p, 'icon', { placeholder: '🛤️' })),
      ]),
      field('Description', bindTextarea(p, 'description', { rows: 2 })),
      field('Statut', bindSelect(p, 'status', STATUS_OPTS)),
      el('h3', { class: 'section-title' }, '🧭 Étapes du parcours (dans l\'ordre)'),
      itemsNode,
      el('div', { class: 'admin-toolbar', style: { marginTop: '0.8rem' } }, [
        actSel, el('button', { class: 'btn secondary', type: 'button', onclick: () => { if (actSel.value) { p.items.push({ kind: 'activity', refSlug: actSel.value }); rerender(); } } }, '＋ Activité'),
        lesSel, el('button', { class: 'btn secondary', type: 'button', onclick: () => { if (lesSel.value) { p.items.push({ kind: 'lesson', refSlug: lesSel.value }); rerender(); } } }, '＋ Leçon'),
      ]),
      el('div', { class: 'admin-toolbar', style: { marginTop: '1rem' } }, [
        el('button', { class: 'btn lg', onclick: () => save(p, isNew) }, '💾 Enregistrer'),
        el('button', { class: 'btn secondary', onclick: showList }, 'Annuler'),
      ]),
    ]));
  }
  rerender();
}

async function save(p, isNew) {
  if (!p.title || !p.title.trim()) { toast('Le titre est obligatoire'); return; }
  const payload = {
    title: p.title, theme: p.theme || null, icon: p.icon || null, description: p.description || null,
    status: p.status || 'published', items: p.items.map((it) => ({ kind: it.kind, refSlug: it.refSlug })),
  };
  try {
    if (isNew) await adminFetch('POST', '/api/admin/parcours', payload);
    else await adminFetch('PUT', `/api/admin/parcours/${encodeURIComponent(p.slug)}`, payload);
    toast('Parcours enregistré ✅'); showList();
  } catch (e) { toast('Erreur : ' + e.message); }
}
