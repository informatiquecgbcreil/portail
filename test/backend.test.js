// Tests unitaires du backend : génération de codes anonymes + magasin de
// contenu (CRUD activités / leçons / parcours / thèmes), sur une base
// SQLite en mémoire.

process.env.DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = 'test';
process.env.INTEGRATION_TOKEN = 'test-token-123';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateCode, generateUniqueCode, normalizeCode } from '../server/lib/codeGenerator.js';
import { slugify, uniqueSlug } from '../server/lib/slug.js';

// Import dynamique APRÈS avoir fixé DB_PATH : les `import` statiques sont
// hoistés et s'exécuteraient avant la ligne process.env.DB_PATH ci-dessus,
// ce qui ferait ouvrir la base de fichier par défaut au lieu de « :memory: ».
const content = await import('../server/content.js');
const store = await import('../server/db.js');

test('génération de code : format Adjectif-Animal-NNN', () => {
  for (let i = 0; i < 100; i++) {
    assert.match(generateCode(), /^[\p{L}]+-[\p{L}]+-\d{3}$/u);
  }
});

test('génération de code unique : évite les collisions connues', () => {
  const taken = new Set();
  for (let i = 0; i < 50; i++) {
    const c = generateUniqueCode((x) => taken.has(x));
    assert.ok(!taken.has(c));
    taken.add(c);
  }
});

test('normalisation d\'un code saisi', () => {
  assert.equal(normalizeCode('  renard bleu 742 '), 'Renard-Bleu-742');
  assert.equal(normalizeCode('renard_bleu_742'), 'Renard-Bleu-742');
});

test('slugify et unicité', () => {
  assert.equal(slugify('Éducation aux Médias !'), 'education-aux-medias');
  const taken = new Set(['quiz', 'quiz-2']);
  assert.equal(uniqueSlug('Quiz', (s) => taken.has(s)), 'quiz-3');
});

test('amorçage : thèmes et activités chargés depuis les fichiers', () => {
  assert.ok(content.listThemes().length >= 6, 'au moins 6 thèmes');
  const acts = content.listActivityMeta();
  assert.ok(acts.length >= 7, 'au moins 7 activités amorcées');
  const types = new Set(acts.map((a) => a.type));
  for (const t of ['quiz', 'escape', 'enigma', 'counter']) assert.ok(types.has(t), `type ${t}`);
});

test('amorçage : chaque activité référence un thème connu et expose ses réponses', () => {
  const themeIds = new Set(content.listThemes().map((t) => t.id));
  for (const meta of content.listActivityMeta()) {
    assert.ok(themeIds.has(meta.theme), `thème connu pour ${meta.slug}`);
  }
  const quiz = content.getActivity('quiz-cybersecurite');
  assert.ok(quiz.questions.length > 0);
  for (const q of quiz.questions) {
    assert.ok(q.choices.some((c) => c.id === q.answer));
  }
});

test('CRUD activité : créer, lire, modifier, dupliquer, supprimer', () => {
  const created = content.createActivity({
    type: 'quiz', theme: 'emi', title: 'Quiz de test',
    timeLimitSeconds: 120, status: 'draft',
    content: { questions: [{ id: 'q1', text: '?', choices: [{ id: 'a', text: 'A' }], answer: 'a', explanation: '' }] },
  });
  assert.ok(created.slug);
  assert.equal(created.status, 'draft');
  assert.equal(created.timeLimitSeconds, 120);
  assert.equal(created.questions.length, 1);

  // Brouillon non visible côté public
  assert.equal(content.getActivity(created.slug), null);
  assert.ok(content.getActivity(created.slug, { includeDrafts: true }));

  const updated = content.updateActivity(created.slug, { title: 'Quiz modifié', status: 'published' });
  assert.equal(updated.title, 'Quiz modifié');
  assert.ok(content.getActivity(created.slug), 'désormais publié et visible');

  const copy = content.duplicateActivity(created.slug);
  assert.notEqual(copy.slug, created.slug);
  assert.equal(copy.status, 'draft');

  content.deleteActivity(created.slug);
  assert.equal(content.getActivity(created.slug, { includeDrafts: true }), null);
});

test('CRUD leçon : créer et publier', () => {
  const l = content.createLesson({ title: 'Ma leçon', category: 'tuto', body: '# Titre\nTexte', theme: 'transition-numerique' });
  assert.equal(l.category, 'tuto');
  assert.ok(content.getLesson(l.slug));
  content.deleteLesson(l.slug);
  assert.equal(content.getLesson(l.slug, { includeDrafts: true }), null);
});

test('CRUD parcours : items résolus et nettoyés à la suppression d\'activité', () => {
  const act = content.createActivity({ type: 'quiz', title: 'Étape A', theme: 'emi', content: { questions: [] } });
  const les = content.createLesson({ title: 'Intro', theme: 'emi', body: 'Bonjour' });
  const p = content.createParcours({
    title: 'Mon parcours', theme: 'emi',
    items: [{ kind: 'lesson', refSlug: les.slug }, { kind: 'activity', refSlug: act.slug }],
  });
  const full = content.getParcours(p.slug);
  assert.equal(full.items.length, 2);
  assert.equal(full.items[0].kind, 'lesson');
  assert.equal(full.items[1].slug, act.slug);

  // Supprimer l'activité doit retirer l'item correspondant
  content.deleteActivity(act.slug);
  assert.equal(content.getParcours(p.slug).items.length, 1);
});

test('CRUD thème : upsert et liste', () => {
  const t = content.upsertTheme({ label: 'Thème test', icon: '🎈', color: '#123456' });
  assert.equal(t.id, 'theme-test');
  assert.ok(content.listThemes().some((x) => x.id === 'theme-test'));
  content.deleteTheme('theme-test');
});

const SAMPLE_PACK = {
  version: 1,
  themes: [{ id: 'pack-theme', label: 'Thème du pack', icon: '🧩', color: '#abcdef' }],
  activities: [{
    slug: 'pack-quiz', type: 'quiz', theme: 'pack-theme', title: 'Quiz du pack',
    icon: '❓', estimatedMinutes: 3, status: 'published',
    questions: [{ id: 'q1', text: '2+2 ?', choices: [{ id: 'a', text: '4' }, { id: 'b', text: '5' }], answer: 'a', explanation: 'Quatre.' }],
  }],
  lessons: [{ slug: 'pack-lecon', theme: 'pack-theme', title: 'Leçon du pack', category: 'tuto', body: '# Salut', status: 'published' }],
  parcours: [{
    slug: 'pack-parcours', theme: 'pack-theme', title: 'Parcours du pack', status: 'published',
    items: [{ kind: 'lesson', ref: 'pack-lecon' }, { kind: 'activity', ref: 'pack-quiz' }],
  }],
  glossary: [{
    slug: 'pack-terme', term: 'Terme du pack', category: 'internet',
    definition: 'Une définition de test.', example: 'Comme un exemple.', aliases: ['alias-test'],
  }],
};

test('amorçage : glossaire chargé depuis data/glossary.json', () => {
  const g = content.getGlossaryPayload();
  assert.ok(g.categories.length >= 4, 'des catégories de glossaire');
  assert.ok(g.terms.length >= 50, 'de nombreux termes amorcés');
  for (const t of g.terms) {
    assert.ok(t.term && t.definition, `terme et définition pour ${t.slug}`);
    assert.ok(Array.isArray(t.aliases), 'aliases est un tableau');
  }
  // tri alphabétique insensible aux accents
  const terms = g.terms.map((t) => t.term);
  assert.deepEqual(terms, [...terms].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' })));
});

test('CRUD glossaire : créer, modifier, supprimer', () => {
  const t = content.createTerm({ term: 'Octet test', category: 'usages', definition: 'Unité.', example: 'Comme un gramme.', aliases: ['bit', 'byte'] });
  assert.ok(t.slug);
  assert.deepEqual(t.aliases, ['bit', 'byte']);
  const up = content.updateTerm(t.slug, { definition: 'Unité de mesure.' });
  assert.equal(up.definition, 'Unité de mesure.');
  assert.equal(up.term, 'Octet test', 'les champs non fournis sont conservés');
  content.deleteTerm(t.slug);
  assert.equal(content.getTerm(t.slug), null);
});

test('glossaire : terme sans définition refusé', () => {
  assert.throws(() => content.createTerm({ term: 'X' }), /définition/i);
});

test('réglages : valeurs par défaut puis personnalisation', () => {
  const def = content.getSettings();
  assert.equal(def.siteName, 'Le Portail des apprenants');
  assert.equal(def.primaryColor, '');
  assert.equal(def.logoDataUrl, '');
  const up = content.updateSettings({ siteName: 'CGB Creil', primaryColor: '#123456', announcement: 'Atelier mardi' });
  assert.equal(up.siteName, 'CGB Creil');
  assert.equal(up.primaryColor, '#123456');
  assert.equal(content.getSettings().announcement, 'Atelier mardi');
  assert.equal(content.getSettings().tagline, def.tagline, 'un champ non fourni reste inchangé');
});

test('stats : agrégation par question, par jour et par thème', () => {
  const l = store.createLearner('emi');
  store.recordEvent({ code: l.code, activity: 'quiz-stats', theme: 'emi', type: 'question_answered', data: { question: 'q1', correct: false } });
  store.recordEvent({ code: l.code, activity: 'quiz-stats', theme: 'emi', type: 'question_answered', data: { question: 'q1', correct: true } });
  store.recordEvent({ code: l.code, activity: 'quiz-stats', theme: 'emi', type: 'question_answered', data: { question: 'q1', correct: false } });
  const qs = store.getQuestionStats().find((s) => s.activity === 'quiz-stats' && s.question === 'q1');
  assert.ok(qs, 'question agrégée');
  assert.equal(qs.total, 3);
  assert.equal(qs.correct, 1);

  store.recordAttempt({ code: l.code, activity: 'quiz-stats', activityType: 'quiz', theme: 'emi', score: 2, maxScore: 3, durationMs: 1000 });
  assert.ok(store.getThemeStats().find((t) => t.theme === 'emi' && t.attempts >= 1), 'thème agrégé');
  assert.ok(store.getDailyActivity(30).reduce((s, d) => s + d.n, 0) >= 1, 'jour agrégé');
});

test('intégration : référence externe + synchronisation des tentatives', () => {
  const l = store.createLearner('emi', 'erp-123');
  assert.equal(l.external_id, 'erp-123');
  assert.equal(store.getLearnerByExternalId('erp-123').code, l.code);
  assert.equal(store.getLearnerByExternalId('inconnu'), null);
  store.recordAttempt({ code: l.code, activity: 'quiz-x', activityType: 'quiz', theme: 'emi', score: 2, maxScore: 3, durationMs: 1000 });
  const rows = store.getAttemptsSince('1970-01-01T00:00:00.000Z');
  const mine = rows.find((a) => a.learner_code === l.code);
  assert.ok(mine, 'tentative présente dans le flux');
  assert.equal(mine.external_id, 'erp-123', 'la référence externe est jointe');
});

test('intégration : vérification du jeton', async () => {
  const { checkIntegrationToken } = await import('../server/lib/auth.js');
  assert.equal(checkIntegrationToken('test-token-123'), true);
  assert.equal(checkIntegrationToken('mauvais'), false);
  assert.equal(checkIntegrationToken(''), false);
});

test('réglages : inclus dans l\'export et l\'import', () => {
  content.updateSettings({ siteName: 'Avant export' });
  const dump = content.exportContent();
  assert.equal(dump.settings.siteName, 'Avant export');
  const counts = content.importContent({ settings: { siteName: 'Après import' } }, { mode: 'merge' });
  assert.equal(content.getSettings().siteName, 'Après import');
  assert.ok(counts && typeof counts === 'object');
});

test('import (merge) : crée thèmes, activités, leçons, parcours et glossaire', () => {
  const counts = content.importContent(structuredClone(SAMPLE_PACK), { mode: 'merge' });
  assert.deepEqual(counts, { themes: 1, activities: 1, lessons: 1, parcours: 1, glossary: 1 });

  assert.ok(content.listThemes().some((t) => t.id === 'pack-theme'));
  const quiz = content.getActivity('pack-quiz');
  assert.equal(quiz.title, 'Quiz du pack');
  assert.equal(quiz.questions.length, 1, 'le contenu du quiz est conservé');
  assert.ok(content.getLesson('pack-lecon'));
  const p = content.getParcours('pack-parcours');
  assert.equal(p.items.length, 2, 'les items du parcours sont résolus');
  assert.ok(content.getTerm('pack-terme'), 'le terme de glossaire est importé');
});

test('import (merge) : met à jour un élément existant par slug', () => {
  const pack = structuredClone(SAMPLE_PACK);
  pack.activities[0].title = 'Quiz du pack (mis à jour)';
  content.importContent(pack, { mode: 'merge' });
  assert.equal(content.getActivity('pack-quiz').title, 'Quiz du pack (mis à jour)');
  // Pas de doublon : un seul slug pack-quiz
  assert.equal(content.listActivityMeta({ includeDrafts: true }).filter((a) => a.slug === 'pack-quiz').length, 1);
});

test('export : round-trip ré-importable', () => {
  const dump = content.exportContent();
  assert.ok(Array.isArray(dump.activities) && Array.isArray(dump.lessons) && Array.isArray(dump.parcours));
  assert.ok(dump.activities.some((a) => a.slug === 'pack-quiz' && a.questions), 'export inclut le contenu des activités');
  // L'export doit pouvoir être réimporté sans erreur
  const counts = content.importContent(dump, { mode: 'merge' });
  assert.ok(counts.activities >= 1 && counts.lessons >= 1);
});

test('import : rejette un format invalide', () => {
  assert.throws(() => content.importContent(null), /invalide/i);
  assert.throws(() => content.importContent({}), /Aucun contenu/i);
});

test('import (replace) : remplace tout le contenu sans toucher au reste', () => {
  const counts = content.importContent(structuredClone(SAMPLE_PACK), { mode: 'replace' });
  assert.deepEqual(counts, { themes: 1, activities: 1, lessons: 1, parcours: 1, glossary: 1 });
  // Tout l'ancien contenu a disparu, seul le pack subsiste
  assert.equal(content.listThemes().length, 1);
  assert.equal(content.listActivityMeta({ includeDrafts: true }).length, 1);
  assert.equal(content.getActivity('quiz-cybersecurite', { includeDrafts: true }), null, 'ancien contenu effacé');
  assert.ok(content.getActivity('pack-quiz'), 'le pack est bien présent');
  assert.equal(content.getGlossaryPayload().terms.length, 1, 'glossaire remplacé');
});
