// Tests unitaires du backend (sans serveur HTTP).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateCode, generateUniqueCode, normalizeCode } from '../server/lib/codeGenerator.js';
import { listActivityMeta, getActivity, getThemes } from '../server/lib/activities.js';

test('génération de code : format Adjectif-Animal-NNN', () => {
  for (let i = 0; i < 200; i++) {
    assert.match(generateCode(), /^[\p{L}]+-[\p{L}]+-\d{3}$/u, 'format attendu');
  }
});

test('génération de code unique : évite les collisions connues', () => {
  const taken = new Set();
  const exists = (c) => taken.has(c);
  for (let i = 0; i < 50; i++) {
    const c = generateUniqueCode(exists);
    assert.ok(!taken.has(c), 'le code doit être nouveau');
    taken.add(c);
  }
});

test('normalisation d\'un code saisi', () => {
  assert.equal(normalizeCode('  renard bleu 742 '), 'Renard-Bleu-742');
  assert.equal(normalizeCode('RENARD-BLEU-742'), 'Renard-Bleu-742');
  assert.equal(normalizeCode('renard_bleu_742'), 'Renard-Bleu-742');
});

test('catalogue : toutes les activités sont chargées avec un type valide', () => {
  const meta = listActivityMeta();
  assert.ok(meta.length >= 6, 'au moins une activité par grande thématique');
  const validTypes = new Set(['quiz', 'escape', 'enigma', 'counter']);
  for (const a of meta) {
    assert.ok(a.slug && a.title, 'slug et titre présents');
    assert.ok(validTypes.has(a.type), `type valide pour ${a.slug}`);
  }
});

test('catalogue : les 4 types d\'outils sont représentés', () => {
  const types = new Set(listActivityMeta().map((a) => a.type));
  for (const t of ['quiz', 'escape', 'enigma', 'counter']) {
    assert.ok(types.has(t), `le type ${t} doit exister`);
  }
});

test('catalogue : chaque activité référence un thème connu', () => {
  const themeIds = new Set(getThemes().map((t) => t.id));
  for (const a of listActivityMeta()) {
    assert.ok(themeIds.has(a.theme), `thème connu pour ${a.slug}`);
  }
});

test('contenu : une activité expose bien ses réponses', () => {
  const quiz = getActivity('quiz-cybersecurite');
  assert.ok(quiz.questions.length > 0);
  for (const q of quiz.questions) {
    assert.ok(q.choices.some((c) => c.id === q.answer), 'la bonne réponse existe parmi les choix');
  }
});
