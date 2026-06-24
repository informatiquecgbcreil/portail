// Assistant « Est-ce une arnaque ? » : une petite grille de questions
// oui/non, pondérée, qui donne un niveau de risque et des conseils.
// Logique pure (sans DOM) pour être testable.

export const QUESTIONS = [
  { id: 'argent', weight: 3,
    text: 'On vous demande de payer, ou de communiquer un code reçu par SMS, un mot de passe ou vos coordonnées bancaires ?' },
  { id: 'urgence', weight: 2,
    text: 'Le message met la pression : « urgent », « immédiat », menace de suspendre ou bloquer votre compte ?' },
  { id: 'lien', weight: 2,
    text: 'On vous pousse à cliquer sur un lien ou à ouvrir une pièce jointe que vous n\'attendiez pas ?' },
  { id: 'expediteur', weight: 2,
    text: 'L\'expéditeur est inconnu, ou l\'adresse / le numéro semble bizarre (domaine étrange, numéro surtaxé) ?' },
  { id: 'tropbeau', weight: 2,
    text: 'L\'offre est « trop belle » : gain, remboursement, colis surprise, placement très rentable ?' },
  { id: 'fautes', weight: 1,
    text: 'Le message contient des fautes, une formule impersonnelle (« Cher client ») ou un logo douteux ?' },
  { id: 'inattendu', weight: 1,
    text: 'Vous n\'aviez rien demandé : ce message arrive de façon inattendue ?' },
];

export const MAX_SCORE = QUESTIONS.reduce((s, q) => s + q.weight, 0);

// answers : { [id]: true|false }
export function assess(answers = {}) {
  let score = 0;
  for (const q of QUESTIONS) if (answers[q.id]) score += q.weight;
  const pct = MAX_SCORE ? Math.round((100 * score) / MAX_SCORE) : 0;

  let level, color, summary;
  // Donner un code / de l'argent à un inconnu = signal fort à lui seul.
  if (answers.argent || score >= 6) {
    level = 'Très probablement une arnaque';
    color = '#b91c1c';
    summary = 'Ne répondez pas, ne payez pas, ne communiquez aucun code. Dans le doute, contactez l\'organisme par son canal officiel.';
  } else if (score >= 3) {
    level = 'Méfiance : sans doute une arnaque';
    color = '#f59e0b';
    summary = 'Plusieurs signaux d\'alerte. N\'agissez pas dans l\'urgence et vérifiez par un canal officiel avant tout.';
  } else if (score >= 1) {
    level = 'Prudence : quelques signaux';
    color = '#84cc16';
    summary = 'Restez vigilant. En cas de doute, ne cliquez pas et vérifiez l\'expéditeur.';
  } else {
    level = 'Pas de signal d\'alerte évident';
    color = '#16a34a';
    summary = 'Rien d\'alarmant ici, mais gardez toujours les bons réflexes.';
  }
  return { score, max: MAX_SCORE, pct, level, color, summary };
}

export const ADVICE = [
  'Ne communiquez JAMAIS un code reçu par SMS, un mot de passe ou un code de carte bancaire.',
  'Ne cliquez pas sur le lien : allez sur le site officiel en tapant vous-même l\'adresse.',
  'Une administration ou une banque ne réclame jamais vos identifiants par message.',
  'Prenez le temps : l\'urgence est une technique de manipulation.',
];

export const REPORT = [
  { label: 'cybermalveillance.gouv.fr', detail: 'aide et accompagnement gratuits', url: 'https://www.cybermalveillance.gouv.fr/' },
  { label: '33700', detail: 'signaler un SMS ou un appel frauduleux', url: null },
  { label: 'Pharos — internet-signalement.gouv.fr', detail: 'signaler un contenu illicite', url: 'https://www.internet-signalement.gouv.fr/' },
];
