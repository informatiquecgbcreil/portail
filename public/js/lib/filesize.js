// Logique (sans DOM) du convertisseur de poids de fichiers : unités,
// conversions, échelle « gros / léger » par couleurs et exemples concrets.
// Convention décimale grand public : 1 Ko = 1000 octets (et non 1024).

export const UNITS = [
  { id: 'o', label: 'octets', factor: 1 },
  { id: 'Ko', label: 'kilo-octets', factor: 1e3 },
  { id: 'Mo', label: 'méga-octets', factor: 1e6 },
  { id: 'Go', label: 'giga-octets', factor: 1e9 },
  { id: 'To', label: 'téra-octets', factor: 1e12 },
];

// Paliers du référentiel, du plus léger au plus lourd. La couleur indique
// d'un coup d'œil si un fichier est « gros » ou non.
export const TIERS = [
  { id: 'minuscule', label: 'Minuscule', color: '#16a34a', max: 100e3, range: 'moins de 100 Ko', hint: 'Passe partout, même par e-mail.' },
  { id: 'leger', label: 'Léger', color: '#84cc16', max: 5e6, range: '100 Ko à 5 Mo', hint: 'Très facile à envoyer et à stocker.' },
  { id: 'moyen', label: 'Moyen', color: '#eab308', max: 100e6, range: '5 Mo à 100 Mo', hint: 'Sans souci en Wi-Fi ; un peu long en 4G.' },
  { id: 'lourd', label: 'Lourd', color: '#f97316', max: 1e9, range: '100 Mo à 1 Go', hint: 'Souvent trop gros pour un e-mail ; prévoyez une bonne connexion.' },
  { id: 'tres-lourd', label: 'Très lourd', color: '#ef4444', max: 50e9, range: '1 Go à 50 Go', hint: 'Téléchargement long ; occupe une vraie place sur l\'appareil.' },
  { id: 'enorme', label: 'Énorme', color: '#b91c1c', max: Infinity, range: 'plus de 50 Go', hint: 'Réservé au stockage : disque externe ou sauvegarde dédiée.' },
];

// Exemples concrets, du plus petit au plus grand (tailles approximatives).
export const EXAMPLES = [
  { icon: '💬', label: 'Un message texte (SMS)', octets: 200 },
  { icon: '📄', label: 'Une page de texte', octets: 20e3 },
  { icon: '📑', label: 'Un PDF de quelques pages', octets: 500e3 },
  { icon: '📷', label: 'Une photo de smartphone', octets: 3e6 },
  { icon: '🎵', label: 'Une chanson MP3 (4 min)', octets: 4e6 },
  { icon: '📧', label: 'Un e-mail avec pièce jointe', octets: 15e6 },
  { icon: '📱', label: 'Une application mobile', octets: 80e6 },
  { icon: '🎬', label: 'Un film en HD (1h30)', octets: 4e9 },
  { icon: '🎮', label: 'Un jeu vidéo récent', octets: 50e9 },
  { icon: '💾', label: 'Une sauvegarde complète', octets: 200e9 },
];

export function toOctets(value, unitId) {
  const u = UNITS.find((x) => x.id === unitId) || UNITS[0];
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n * u.factor : 0;
}

export function sizeTier(octets) {
  return TIERS.find((t) => octets < t.max) || TIERS[TIERS.length - 1];
}

export function bestUnit(octets) {
  for (let i = UNITS.length - 1; i >= 0; i--) {
    if (octets >= UNITS[i].factor) return UNITS[i];
  }
  return UNITS[0];
}

export function formatNumber(n) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n);
}

export function humanizeOctets(octets) {
  if (!octets || octets <= 0) return '0 octet';
  const u = bestUnit(octets);
  return `${formatNumber(octets / u.factor)} ${u.id === 'o' ? 'octets' : u.id}`;
}
