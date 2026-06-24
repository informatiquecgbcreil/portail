// Onglet « Atelier » : génère des codes apprenants en lot, avec QR codes, et
// produit une planche imprimable à découper et distribuer. Le QR encode l'URL
// du portail avec le code : en le scannant, le participant arrive connecté.

import { el, clear, toast } from '/js/ui.js';
import { adminFetch, field, bindSelect, themeOptions } from './core.js';
import { qrSvg } from '/js/lib/qrcode.js';

let host;
export function render() { host = el('div'); showForm(); return host; }

function showForm() {
  const model = { count: 10, theme: '' };
  const countInput = el('input', { type: 'number', min: '1', max: '200', value: '10', 'aria-label': 'Nombre de codes' });
  countInput.addEventListener('input', (e) => { model.count = e.target.value; });

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar' }, [el('h2', { style: { margin: 0 } }, 'Kit ateliers — distribuer des codes')]),
    el('p', { class: 'lead' }, 'Génère des codes apprenants anonymes avec leur QR code, à imprimer et distribuer. Chaque participant scanne son QR et arrive sur le portail déjà connecté à son code (sa progression sera suivie).'),
    el('section', { class: 'editor-card' }, [
      el('div', { class: 'row-2' }, [
        field('Nombre de codes', countInput, 'De 1 à 200.'),
        field('Thème de départ (optionnel)', bindSelect(model, 'theme', themeOptions())),
      ]),
      el('button', { class: 'btn lg', onclick: () => generate(model) }, '🎫 Générer les codes'),
    ]),
  ]));
}

async function generate(model) {
  const count = parseInt(model.count, 10) || 0;
  if (count < 1) { toast('Indique un nombre de codes'); return; }
  try {
    const { codes } = await adminFetch('POST', '/api/admin/learners/batch', { count, theme: model.theme || null });
    showSheet(codes);
  } catch (e) { toast('Erreur : ' + e.message); }
}

function showSheet(codes) {
  const origin = location.origin;
  const tickets = codes.map((code) => {
    const url = `${origin}/?code=${encodeURIComponent(code)}`;
    return el('div', { class: 'ticket' }, [
      el('div', { class: 'ticket-qr', html: qrSvg(url) }),
      el('div', { class: 'ticket-code' }, code),
      el('div', { class: 'ticket-note' }, 'Scanne ce QR, ou saisis le code sur le portail.'),
    ]);
  });

  clear(host);
  host.append(el('div', { class: 'stack' }, [
    el('div', { class: 'admin-toolbar no-print' }, [
      el('h2', { style: { margin: 0, flex: 1 } }, `${codes.length} code(s) généré(s)`),
      el('button', { class: 'btn', onclick: () => window.print() }, '🖨️ Imprimer la planche'),
      el('button', { class: 'btn secondary', onclick: showForm }, '↩︎ Nouveaux codes'),
    ]),
    el('p', { class: 'muted no-print' },
      'Dans la fenêtre d\'impression, tu peux aussi choisir « Enregistrer en PDF ». Les codes sont déjà créés : ils apparaîtront dans le tableau de bord dès la première utilisation.'),
    el('div', { class: 'ticket-sheet' }, tickets),
  ]));
}
