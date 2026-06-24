// Onglet « Apparence & accueil » : personnaliser le nom, les couleurs, le
// message d'accueil et le bandeau d'annonce vus par les apprenants.

import { el, clear, toast } from '/js/ui.js';
import { adminFetch, field, bindInput, bindTextarea } from './core.js';

let host;
export function render() { host = el('div'); load(); return host; }

async function load() {
  clear(host);
  host.append(el('p', { class: 'empty-state' }, 'Chargement…'));
  let s;
  try { s = await adminFetch('GET', '/api/admin/settings'); }
  catch (e) { clear(host); host.append(el('p', { class: 'empty-state' }, 'Erreur : ' + e.message)); return; }
  edit(s);
}

// Charge une image, la redimensionne (max 512 px) et la stocke en data URL
// PNG dans le réglage. Sert de logo et d'icône d'application.
function logoField(model) {
  const preview = el('div', { class: 'logo-preview' });
  const renderPreview = () => {
    clear(preview);
    if (model.logoDataUrl) preview.append(el('img', { src: model.logoDataUrl, alt: 'Aperçu du logo' }));
    else preview.append(el('span', { class: 'muted' }, 'Aucun logo (un emoji est utilisé).'));
  };
  renderPreview();

  const fileInput = el('input', { type: 'file', accept: 'image/*' });
  fileInput.addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 512;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const canvas = el('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        try { model.logoDataUrl = canvas.toDataURL('image/png'); renderPreview(); toast('Logo prêt — pense à Enregistrer'); }
        catch { toast('Image non prise en charge'); }
      };
      img.onerror = () => toast('Image illisible');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(f);
  });

  const removeBtn = el('button', { class: 'btn ghost', type: 'button', onclick: () => { model.logoDataUrl = ''; renderPreview(); } }, 'Retirer le logo');
  return el('div', { class: 'stack', style: { gap: '0.5rem' } }, [preview, el('div', { style: { display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' } }, [fileInput, removeBtn])]);
}

function colorField(model, key) {
  const text = el('input', { type: 'text', value: model[key] || '', placeholder: '#4f46e5 (vide = couleur par défaut)' });
  const picker = el('input', { type: 'color', value: /^#[0-9a-fA-F]{6}$/.test(model[key] || '') ? model[key] : '#4f46e5', 'aria-label': 'Choisir une couleur' });
  picker.addEventListener('input', (e) => { model[key] = e.target.value; text.value = e.target.value; });
  text.addEventListener('input', (e) => { model[key] = e.target.value; if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) picker.value = e.target.value; });
  const reset = el('button', { class: 'btn ghost', type: 'button', onclick: () => { model[key] = ''; text.value = ''; } }, 'Par défaut');
  return el('div', { style: { display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' } }, [picker, text, reset]);
}

function edit(s) {
  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [el('h2', { style: { margin: 0 } }, 'Apparence & accueil')]),

    el('section', { class: 'editor-card' }, [
      el('h3', { class: 'section-title' }, '🏷️ Identité'),
      field('Nom du portail', bindInput(s, 'siteName', { placeholder: 'Le numérique à CGB Creil' })),
      field('Sous-titre', bindInput(s, 'tagline')),
      el('div', { class: 'row-2' }, [
        field('Emoji (si pas de logo)', bindInput(s, 'brandEmoji', { placeholder: '🎓' }), 'Affiché si aucun logo image n\'est défini.'),
        field('Couleur principale', colorField(s, 'primaryColor')),
      ]),
      field('Logo / icône de l\'app (image)', logoField(s),
        'Remplace l\'emoji et sert aussi d\'icône à l\'application installée (PWA). PNG ou JPG, redimensionné automatiquement.'),
    ]),

    el('section', { class: 'editor-card' }, [
      el('h3', { class: 'section-title' }, '👋 Message d\'accueil'),
      field('Titre d\'accueil', bindInput(s, 'welcomeTitle', { placeholder: 'Bienvenue !' })),
      field('Texte d\'accueil', bindTextarea(s, 'welcomeText', { rows: 3, placeholder: 'Affiché sur la page d\'accueil. Laissez vide pour ne rien afficher.' })),
    ]),

    el('section', { class: 'editor-card' }, [
      el('h3', { class: 'section-title' }, '📢 Annonce & pied de page'),
      field('Bandeau d\'annonce', bindTextarea(s, 'announcement', { rows: 2, placeholder: 'Ex. Atelier numérique le mardi 14h–16h. Laissez vide pour masquer.' }),
        'Affiché en haut de toutes les pages, fermable par l\'apprenant.'),
      field('Note de bas de page', bindInput(s, 'footerNote', { placeholder: 'Ex. Un service de CGB Creil' })),
    ]),

    el('div', { class: 'admin-toolbar' }, [
      el('button', { class: 'btn lg', onclick: () => save(s) }, '💾 Enregistrer'),
      el('button', { class: 'btn secondary', onclick: load }, 'Annuler'),
    ]),
    el('p', { class: 'muted' }, 'Les apprenants voient les changements après avoir rechargé leur page.'),
  ]));
}

async function save(s) {
  const payload = {
    siteName: s.siteName || '', tagline: s.tagline || '', brandEmoji: s.brandEmoji || '',
    logoDataUrl: s.logoDataUrl || '',
    primaryColor: s.primaryColor || '', welcomeTitle: s.welcomeTitle || '', welcomeText: s.welcomeText || '',
    announcement: s.announcement || '', footerNote: s.footerNote || '',
  };
  try { await adminFetch('PUT', '/api/admin/settings', payload); toast('Apparence enregistrée ✅'); }
  catch (e) { toast('Erreur : ' + e.message); }
}
