// Génération de codes anonymes mémorisables au format « Adjectif-Animal-NNN ».
// Aucun lien avec une donnée personnelle : le code est la seule identité de
// l'apprenant. Il est volontairement amusant et facile à retenir.

import { randomInt } from 'node:crypto';

const ADJECTIFS = [
  'Agile', 'Astucieux', 'Brave', 'Calme', 'Curieux', 'Discret', 'Espiègle',
  'Fier', 'Futé', 'Joyeux', 'Loyal', 'Malin', 'Nimble', 'Paisible', 'Rapide',
  'Rusé', 'Sage', 'Serein', 'Tenace', 'Vaillant', 'Vif', 'Zélé',
  'Bleu', 'Doré', 'Émeraude', 'Indigo', 'Pourpre', 'Turquoise', 'Vermeil',
];

const ANIMAUX = [
  'Renard', 'Hibou', 'Lynx', 'Castor', 'Dauphin', 'Loutre', 'Écureuil',
  'Faucon', 'Héron', 'Blaireau', 'Marmotte', 'Hérisson', 'Belette',
  'Colibri', 'Panda', 'Koala', 'Tigre', 'Manchot', 'Cerf', 'Chouette',
  'Gecko', 'Axolotl', 'Pangolin', 'Tamanoir', 'Ocelot', 'Fennec',
];

function pick(list) {
  return list[randomInt(0, list.length)];
}

// Génère un code candidat (non garanti unique en base).
export function generateCode() {
  const adj = pick(ADJECTIFS);
  const animal = pick(ANIMAUX);
  const number = String(randomInt(0, 1000)).padStart(3, '0');
  return `${adj}-${animal}-${number}`;
}

// Génère un code unique en s'appuyant sur une fonction `exists(code)`.
export function generateUniqueCode(exists, maxTries = 50) {
  for (let i = 0; i < maxTries; i++) {
    const code = generateCode();
    if (!exists(code)) return code;
  }
  // Repli extrêmement improbable : on rallonge le suffixe numérique.
  return `${pick(ADJECTIFS)}-${pick(ANIMAUX)}-${randomInt(1000, 100000)}`;
}

// Normalise un code saisi par un apprenant (casse, espaces, séparateurs).
export function normalizeCode(input) {
  if (typeof input !== 'string') return '';
  const cleaned = input.trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
  return cleaned
    .split('-')
    .map((part) =>
      part
        ? part[0].toLocaleUpperCase('fr') + part.slice(1).toLocaleLowerCase('fr')
        : part
    )
    .join('-');
}
