// Noyau partagé de l'espace formateur : requêtes authentifiées et petites
// aides de formulaire « liées » à un objet modèle (two-way binding simple).

import { el } from '/js/ui.js';

export const state = { key: null, themes: [] };
let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

export async function adminFetch(method, path, body) {
  const opts = { method, headers: { 'x-admin-key': state.key } };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(path, opts);
  if (res.status === 401) { onUnauthorized(); throw new Error('Session expirée'); }
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) throw new Error((isJson && data && data.error) || `Erreur ${res.status}`);
  return data;
}

// --- Aides de formulaire ---------------------------------------------------

export function field(label, control, hint) {
  return el('div', { class: 'field' }, [
    label ? el('label', {}, label) : null,
    control,
    hint ? el('p', { class: 'hint' }, hint) : null,
  ]);
}

export function bindInput(model, key, attrs = {}) {
  return el('input', {
    type: attrs.type || 'text', value: model[key] ?? '', placeholder: attrs.placeholder || '',
    'aria-label': attrs.label || key,
    oninput: (e) => { model[key] = e.target.value; attrs.onChange?.(); },
  });
}

export function bindNumber(model, key, attrs = {}) {
  return el('input', {
    type: 'number', value: model[key] ?? '', min: attrs.min, max: attrs.max, step: attrs.step || 1,
    placeholder: attrs.placeholder || '', 'aria-label': attrs.label || key,
    oninput: (e) => { model[key] = e.target.value === '' ? null : Number(e.target.value); attrs.onChange?.(); },
  });
}

export function bindTextarea(model, key, attrs = {}) {
  return el('textarea', {
    class: attrs.code ? 'code' : '', placeholder: attrs.placeholder || '', 'aria-label': attrs.label || key,
    rows: attrs.rows || 5,
    oninput: (e) => { model[key] = e.target.value; attrs.onChange?.(); },
  }, model[key] ?? '');
}

export function bindSelect(model, key, options, attrs = {}) {
  const sel = el('select', {
    'aria-label': attrs.label || key,
    onchange: (e) => { model[key] = e.target.value || null; attrs.onChange?.(); },
  }, options.map((o) => el('option', { value: o.value, selected: String(model[key] ?? '') === String(o.value) }, o.label)));
  return sel;
}

export function themeOptions(includeEmpty = true) {
  const opts = state.themes.map((t) => ({ value: t.id, label: `${t.icon || ''} ${t.label}`.trim() }));
  return includeEmpty ? [{ value: '', label: '— Aucun thème —' }, ...opts] : opts;
}

export function statusBadge(status) {
  return el('span', { class: `chip-status ${status === 'draft' ? 'draft' : 'published'}` },
    status === 'draft' ? 'Brouillon' : 'Publié');
}

export function confirmDelete(what) {
  return confirm(`Supprimer ${what} ? Cette action est définitive.`);
}

// Boutons fléchés pour réordonner un élément d'un tableau.
export function moveControls(arr, idx, onChange) {
  return el('span', {}, [
    el('button', { class: 'btn ghost', type: 'button', title: 'Monter', disabled: idx === 0, onclick: () => { [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]]; onChange(); } }, '↑'),
    el('button', { class: 'btn ghost', type: 'button', title: 'Descendre', disabled: idx === arr.length - 1, onclick: () => { [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]]; onChange(); } }, '↓'),
  ]);
}
