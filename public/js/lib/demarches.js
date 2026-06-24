// Mémo des démarches en ligne : les vrais sites officiels (.gouv.fr et
// services publics), pour éviter les sites pièges et les intermédiaires payants.
// Données seules (sans DOM).

export const DEMARCHES = [
  {
    category: 'Se connecter en sécurité',
    items: [
      { icon: '🔐', name: 'FranceConnect', url: 'https://franceconnect.gouv.fr', desc: 'Un seul identifiant pour de nombreux services publics (impôts, Ameli, retraite…).' },
      { icon: '🏛️', name: 'Service-Public.fr', url: 'https://www.service-public.fr', desc: 'Le portail officiel : fiches pratiques et accès à toutes les démarches.' },
    ],
  },
  {
    category: 'Impôts & argent',
    items: [
      { icon: '🧾', name: 'Impôts', url: 'https://www.impots.gouv.fr', desc: 'Déclarer ses revenus, payer, gérer son prélèvement à la source.' },
      { icon: '💶', name: 'Mon Compte Formation (CPF)', url: 'https://www.moncompteformation.gouv.fr', desc: 'Utiliser ses droits à la formation. Méfiez-vous des démarchages !' },
    ],
  },
  {
    category: 'Santé',
    items: [
      { icon: '💊', name: 'Ameli (Assurance maladie)', url: 'https://www.ameli.fr', desc: 'Remboursements, carte Vitale, attestations, médecin traitant.' },
      { icon: '🩺', name: 'Mon espace santé', url: 'https://www.monespacesante.fr', desc: 'Votre carnet de santé numérique : documents, ordonnances, vaccinations.' },
    ],
  },
  {
    category: 'Famille & social',
    items: [
      { icon: '👶', name: 'CAF', url: 'https://www.caf.fr', desc: 'Allocations, aides au logement, prime d\'activité, RSA.' },
      { icon: '🧓', name: 'Info Retraite', url: 'https://www.info-retraite.fr', desc: 'Suivre sa carrière et préparer sa retraite, tous régimes confondus.' },
    ],
  },
  {
    category: 'Emploi',
    items: [
      { icon: '💼', name: 'France Travail (ex-Pôle emploi)', url: 'https://www.francetravail.fr', desc: 'Recherche d\'emploi, actualisation, indemnisation, formation.' },
    ],
  },
  {
    category: 'Papiers & véhicule',
    items: [
      { icon: '🪪', name: 'ANTS', url: 'https://ants.gouv.fr', desc: 'Carte d\'identité, passeport, permis de conduire, carte grise.' },
      { icon: '📮', name: 'La Poste — suivi de courrier', url: 'https://www.laposte.fr', desc: 'Suivre un colis, faire suivre son courrier (gare aux faux SMS de colis !).' },
    ],
  },
  {
    category: 'En cas de problème',
    items: [
      { icon: '🛡️', name: 'Cybermalveillance.gouv.fr', url: 'https://www.cybermalveillance.gouv.fr', desc: 'Aide gratuite en cas d\'arnaque, virus, piratage ou doute.' },
      { icon: '⚖️', name: 'CNIL', url: 'https://www.cnil.fr', desc: 'Faire valoir ses droits sur ses données personnelles (accès, effacement).' },
    ],
  },
];

export const SAFETY = [
  'Tapez toujours l\'adresse vous-même (ou utilisez vos favoris) — jamais un lien reçu par mail ou SMS.',
  'Les vrais sites officiels finissent par .gouv.fr ou sont accessibles via Service-Public.fr.',
  'Ces démarches sont gratuites : méfiez-vous des sites qui réclament un paiement pour les faire à votre place.',
];
