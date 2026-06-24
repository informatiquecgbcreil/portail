// Onglet « Thèmes » : liste + éditeur des thématiques.

import { el, clear, toast } from '/js/ui.js';
import { adminFetch, field, bindInput, bindTextarea, confirmDelete, state } from './core.js';

let host;
export function render() { host = el('div'); showList(); return host; }

// Recharge la liste des thèmes dans l'état partagé (utilisé par les autres
// onglets). NE PAS re-rendre la coquille ici : cela relancerait render() →
// refresh() en boucle infinie.
async function refresh() {
  const data = await adminFetch('GET', '/api/admin/themes');
  state.themes = data.themes;
}

async function showList() {
  clear(host);
  try { await refresh(); } catch (e) { host.append(el('p', { class: 'empty-state' }, 'Erreur : ' + e.message)); return; }

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [
      el('h2', { style: { margin: 0, flex: 1 } }, 'Thématiques'),
      el('button', { class: 'btn', onclick: () => edit({ label: '', short: '', icon: '', color: '#4f46e5', description: '' }, true) }, '＋ Créer'),
    ]),
    el('p', { class: 'muted' }, 'Les thèmes structurent le catalogue et la couleur des cartes.'),
    el('div', { class: 'editor-grid' }, state.themes.map((t) => el('div', { class: 'editor-card' }, [
      el('div', { class: 'editor-card-head' }, [
        el('strong', {}, `${t.icon || ''} ${t.label}`),
        el('span', { class: 'badge', style: { background: t.color, color: '#fff', borderColor: t.color } }, ' '),
      ]),
      el('p', { class: 'muted', style: { fontSize: '0.85rem' } }, t.description || ''),
      el('div', { style: { display: 'flex', gap: '0.3rem' } }, [
        el('button', { class: 'btn ghost', onclick: () => edit({ ...t }, false) }, '✏️ Éditer'),
        el('button', { class: 'btn ghost danger', onclick: () => remove(t) }, '🗑️'),
      ]),
    ]))),
  ]));
}

async function remove(t) {
  if (!confirmDelete(`le thème « ${t.label} »`)) return;
  try { await adminFetch('DELETE', `/api/admin/themes/${encodeURIComponent(t.id)}`); toast('Thème supprimé'); showList(); }
  catch (e) { toast(e.message); }
}

function edit(t, isNew) {
  const colorInput = el('input', { type: 'color', value: t.color || '#4f46e5', 'aria-label': 'Couleur',
    oninput: (e) => { t.color = e.target.value; } });
  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('button', { class: 'back-link', onclick: showList }, '← Liste'),
    el('h2', {}, isNew ? 'Nouveau thème' : 'Éditer le thème'),
    field('Nom complet *', bindInput(t, 'label', { placeholder: 'Transition numérique' })),
    el('div', { class: 'row-2' }, [
      field('Nom court', bindInput(t, 'short', { placeholder: 'Numérique' })),
      field('Icône (emoji)', bindInput(t, 'icon', { placeholder: '💻' })),
    ]),
    field('Couleur', colorInput),
    field('Description', bindTextarea(t, 'description', { rows: 2 })),
    el('div', { class: 'admin-toolbar', style: { marginTop: '1rem' } }, [
      el('button', { class: 'btn lg', onclick: () => save(t, isNew) }, '💾 Enregistrer'),
      el('button', { class: 'btn secondary', onclick: showList }, 'Annuler'),
    ]),
  ]));
}

async function save(t, isNew) {
  if (!t.label || !t.label.trim()) { toast('Le nom est obligatoire'); return; }
  const payload = { label: t.label, short: t.short || null, icon: t.icon || null, color: t.color || null, description: t.description || null };
  try {
    if (isNew) await adminFetch('POST', '/api/admin/themes', payload);
    else await adminFetch('PUT', `/api/admin/themes/${encodeURIComponent(t.id)}`, { ...payload, id: t.id });
    toast('Thème enregistré ✅'); showList();
  } catch (e) { toast('Erreur : ' + e.message); }
}
