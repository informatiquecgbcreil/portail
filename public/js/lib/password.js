// Évaluation locale de la robustesse d'un mot de passe + générateur de phrase
// de passe. TOUT se passe dans le navigateur : rien n'est envoyé nulle part.

// Quelques-uns des mots de passe les plus répandus (à bannir).
const COMMON = new Set([
  '123456', '1234567', '12345678', '123456789', '1234567890', '12345',
  'azerty', 'azertyuiop', 'qwerty', 'motdepasse', 'password', 'passe',
  '111111', '000000', '123123', 'abcdef', 'aaaaaa', 'loulou', 'doudou',
  'soleil', 'chouchou', 'bonjour', 'jetaime', 'iloveyou', 'admin', 'marseille',
  'nicolas', 'camille', 'coucou', '0000', '1111', '1234',
]);

// Mots simples (sans accents) pour fabriquer des phrases de passe mémorisables.
export const WORDS = [
  'chat', 'chien', 'cheval', 'renard', 'lapin', 'souris', 'tigre', 'lion', 'ours',
  'loup', 'panda', 'koala', 'dauphin', 'baleine', 'requin', 'aigle', 'hibou',
  'pigeon', 'canard', 'poule', 'abeille', 'fourmi', 'araignee', 'tortue', 'serpent',
  'pomme', 'poire', 'cerise', 'fraise', 'banane', 'orange', 'citron', 'raisin',
  'carotte', 'tomate', 'patate', 'oignon', 'salade', 'haricot', 'piment', 'mais',
  'soleil', 'lune', 'etoile', 'nuage', 'pluie', 'neige', 'orage', 'vent', 'arc',
  'montagne', 'riviere', 'ocean', 'foret', 'desert', 'volcan', 'ile', 'plage',
  'maison', 'jardin', 'cuisine', 'fenetre', 'porte', 'table', 'chaise', 'lampe',
  'horloge', 'miroir', 'tapis', 'rideau', 'echelle', 'marteau', 'clou', 'vis',
  'velo', 'voiture', 'train', 'avion', 'bateau', 'fusee', 'ballon', 'cerf',
  'guitare', 'piano', 'tambour', 'trompette', 'violon', 'flute', 'micro', 'radio',
  'bleu', 'rouge', 'vert', 'jaune', 'violet', 'orange', 'rose', 'noir', 'blanc',
  'gris', 'marron', 'dore', 'argent', 'turquoise', 'pourpre', 'beige', 'cuivre',
  'rapide', 'lent', 'grand', 'petit', 'fort', 'doux', 'joyeux', 'calme', 'malin',
  'curieux', 'geant', 'minus', 'rusé', 'sage', 'brave', 'vif', 'rond', 'carre',
  'gateau', 'biscuit', 'chocolat', 'bonbon', 'crepe', 'gaufre', 'tarte', 'miel',
  'cafe', 'pain', 'fromage', 'beurre', 'sucre', 'farine', 'olive', 'noix', 'amande',
  'livre', 'crayon', 'cahier', 'gomme', 'regle', 'pinceau', 'palette', 'feuille',
  'jardinier', 'pilote', 'docteur', 'pompier', 'cuistot', 'marin', 'berger', 'clown',
];

const TIERS = [
  { label: 'Très faible', color: '#b91c1c' },
  { label: 'Faible', color: '#ef4444' },
  { label: 'Moyen', color: '#f59e0b' },
  { label: 'Bon', color: '#84cc16' },
  { label: 'Excellent', color: '#16a34a' },
];

export function strength(pw) {
  pw = String(pw == null ? '' : pw);
  if (!pw) return { score: 0, label: '—', color: '#94a3b8', tips: ['Saisis un mot de passe pour le tester.'], crack: '' };

  const lower = pw.toLowerCase();
  let classes = 0;
  if (/[a-z]/.test(pw)) classes++;
  if (/[A-Z]/.test(pw)) classes++;
  if (/[0-9]/.test(pw)) classes++;
  if (/[^a-zA-Z0-9]/.test(pw)) classes++;

  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (classes >= 3) score++;

  const tips = [];
  const common = COMMON.has(lower);
  const onlyDigits = /^[0-9]+$/.test(pw);
  const repeated = /(.)\1\1/.test(pw);
  const sequential = /(0123|1234|2345|3456|4567|5678|6789|abcd|azerty|qwerty)/.test(lower);

  if (common) { score = 0; tips.push('Ce mot de passe figure parmi les plus connus : à éviter absolument.'); }
  if (onlyDigits) { score = Math.min(score, 1); tips.push('Uniquement des chiffres : très facile à deviner.'); }
  if (repeated) { score = Math.max(0, score - 1); tips.push('Évite les caractères répétés (aaaa, 1111).'); }
  if (sequential) { score = Math.max(0, score - 1); tips.push('Évite les suites (1234, azerty).'); }

  score = Math.max(0, Math.min(4, score));

  if (pw.length < 12) tips.push('Vise au moins 12 caractères : plus c\'est long, plus c\'est solide.');
  if (classes < 3 && !common) tips.push('Mélange minuscules, MAJUSCULES, chiffres et symboles — ou fais une phrase de passe.');
  if (!tips.length) tips.push('Solide ! Utilise-en un différent par site et active la double authentification.');

  const t = TIERS[score];
  return { score, label: t.label, color: t.color, tips, crack: crackLabel(pw, common) };
}

function crackLabel(pw, common) {
  if (common) return 'Quasi instantané (mot de passe connu des pirates).';
  const pool = (/[a-z]/.test(pw) ? 26 : 0) + (/[A-Z]/.test(pw) ? 26 : 0)
    + (/[0-9]/.test(pw) ? 10 : 0) + (/[^a-zA-Z0-9]/.test(pw) ? 33 : 0) || 26;
  const bits = pw.length * Math.log2(pool);
  if (bits < 28) return 'Cassé en quelques secondes.';
  if (bits < 40) return 'Cassé en quelques heures à quelques jours.';
  if (bits < 60) return 'Tiendrait plusieurs mois à quelques années.';
  if (bits < 80) return 'Tiendrait des siècles.';
  return 'Tiendrait des millions d\'années.';
}

export function randomInt(max) {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] % max;
  }
  return Math.floor(Math.random() * max);
}

export function generatePassphrase(nWords = 4) {
  const n = Math.max(3, Math.min(6, nWords | 0 || 4));
  const picked = [];
  for (let i = 0; i < n; i++) {
    const w = WORDS[randomInt(WORDS.length)];
    picked.push(w.charAt(0).toUpperCase() + w.slice(1));
  }
  const num = randomInt(90) + 10; // 10–99
  const symbols = '!@#$%?&*';
  const sym = symbols.charAt(randomInt(symbols.length));
  return `${picked.join('-')}-${num}${sym}`;
}
