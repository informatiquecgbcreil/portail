// Onglet « Import / Export » : sauvegarder le contenu et importer des packs
// (par exemple le pack « Tout le numérique »). N'affecte jamais les
// apprenants ni leurs résultats.

import { el, toast } from '/js/ui.js';
import { adminFetch, field } from './core.js';

function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function render() {
  const model = { mode: 'merge', text: '' };

  // --- Export --------------------------------------------------------------
  const exportBtn = el('button', { class: 'btn', onclick: async () => {
    exportBtn.disabled = true;
    try {
      const data = await adminFetch('GET', '/api/admin/export');
      const stamp = new Date().toISOString().slice(0, 10);
      downloadJson(`portail-contenu-${stamp}.json`, data);
      toast('Sauvegarde téléchargée ✅');
    } catch (e) { toast(e.message); }
    finally { exportBtn.disabled = false; }
  } }, '⬇️ Télécharger une sauvegarde');

  // --- Import --------------------------------------------------------------
  const ta = el('textarea', { class: 'code', rows: 8,
    placeholder: 'Choisis un fichier ci-dessus, ou colle directement ici le contenu JSON…',
    oninput: (e) => { model.text = e.target.value; } });

  const fileInput = el('input', { type: 'file', accept: '.json,application/json',
    onchange: (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { model.text = String(reader.result); ta.value = model.text; toast(`« ${f.name} » chargé, prêt à importer`); };
      reader.onerror = () => toast('Lecture du fichier impossible');
      reader.readAsText(f);
    } });

  const modeSelect = el('select', { 'aria-label': "Mode d'import",
    onchange: (e) => { model.mode = e.target.value; } }, [
    el('option', { value: 'merge', selected: true }, 'Fusionner — ajoute et met à jour, garde l\'existant'),
    el('option', { value: 'replace' }, 'Remplacer — efface tout le contenu puis importe'),
  ]);

  const importBtn = el('button', { class: 'btn lg', onclick: async () => {
    let bundle;
    try { bundle = JSON.parse(model.text); }
    catch { return toast('JSON invalide : vérifie le fichier ou le texte collé.'); }
    if (model.mode === 'replace' &&
      !confirm('Remplacer TOUT le contenu existant (thèmes, activités, leçons, parcours) ?\n\nLes apprenants et leurs résultats ne sont PAS touchés.')) return;
    importBtn.disabled = true;
    try {
      const { counts } = await adminFetch('POST', '/api/admin/import', { mode: model.mode, bundle });
      toast(`Import réussi : ${counts.themes} thèmes · ${counts.activities} activités · ${counts.lessons} leçons · ${counts.parcours} parcours ✅`);
      model.text = ''; ta.value = '';
    } catch (e) { toast('Erreur : ' + e.message); }
    finally { importBtn.disabled = false; }
  } }, '⬆️ Importer le contenu');

  return el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [el('h2', { style: { margin: 0 } }, 'Import / Export')]),

    el('section', { class: 'editor-card' }, [
      el('h3', { class: 'section-title' }, '⬇️ Sauvegarder'),
      el('p', { class: 'lead' }, 'Télécharge une sauvegarde complète (thèmes, activités, leçons, parcours) au format JSON. Pratique pour archiver, dupliquer vers une autre instance ou partager un pack.'),
      exportBtn,
    ]),

    el('section', { class: 'editor-card' }, [
      el('h3', { class: 'section-title' }, '⬆️ Importer un pack de contenu'),
      el('p', { class: 'lead' }, 'Importe un fichier JSON (par exemple le pack « Tout le numérique » fourni dans data/imports/). Les apprenants et leurs résultats ne sont jamais modifiés.'),
      field('Fichier JSON', fileInput),
      field('… ou coller le JSON', ta),
      field('Mode d\'import', modeSelect, 'En cas de slug identique, « Fusionner » met à jour l\'élément existant.'),
      importBtn,
    ]),
  ]);
}
