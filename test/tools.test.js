// Tests des outils « habitants » : robustesse de mot de passe + anti-arnaque
// (fonctions pures, sans DOM).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strength, generatePassphrase, randomInt, WORDS } from '../public/js/lib/password.js';
import { assess, QUESTIONS, MAX_SCORE } from '../public/js/lib/scam.js';

test('mot de passe : champ vide', () => {
  const r = strength('');
  assert.equal(r.score, 0);
  assert.equal(r.label, '—');
});

test('mot de passe : les classiques sont très faibles', () => {
  for (const pw of ['123456', 'azerty', 'password', 'motdepasse']) {
    const r = strength(pw);
    assert.equal(r.score, 0, `${pw} doit être très faible`);
    assert.match(r.crack, /connu|instantané/i);
  }
});

test('mot de passe : suites et chiffres seuls pénalisés', () => {
  assert.ok(strength('12345678').score <= 1);
  assert.ok(strength('azerty123').score <= 2);
});

test('mot de passe : une phrase de passe longue est excellente', () => {
  const r = strength('Cheval-Bleu-Tomate-42!');
  assert.equal(r.score, 4);
  assert.equal(r.label, 'Excellent');
});

test('générateur : format attendu et mots connus', () => {
  for (let i = 0; i < 30; i++) {
    const p = generatePassphrase(4);
    const parts = p.split('-');
    assert.equal(parts.length, 5, `4 mots + bloc final : ${p}`);
    for (let k = 0; k < 4; k++) assert.match(parts[k], /^[A-ZÀ-Ÿ]/, `mot capitalisé : ${parts[k]}`);
    assert.match(parts[4], /^\d{2}[!@#$%?&*]$/, `bloc final : ${parts[4]}`);
    // le résultat doit être jugé solide
    assert.ok(strength(p).score >= 3, `phrase générée solide : ${p}`);
  }
});

test('randomInt reste dans la plage', () => {
  for (let i = 0; i < 100; i++) {
    const n = randomInt(10);
    assert.ok(n >= 0 && n < 10);
  }
  assert.ok(WORDS.length > 50, 'une liste de mots fournie');
});

test('arnaque : aucun signal = vert', () => {
  const r = assess({});
  assert.equal(r.score, 0);
  assert.equal(r.color, '#16a34a');
  assert.match(r.level, /Pas de signal/i);
});

test('arnaque : demande d\'argent/code = rouge', () => {
  const r = assess({ argent: true });
  assert.equal(r.color, '#b91c1c');
  assert.match(r.level, /arnaque/i);
});

test('arnaque : plusieurs signaux = méfiance', () => {
  const r = assess({ urgence: true, lien: true });
  assert.equal(r.score, 4);
  assert.equal(r.color, '#f59e0b');
});

test('arnaque : score borné par le maximum', () => {
  const all = {};
  for (const q of QUESTIONS) all[q.id] = true;
  const r = assess(all);
  assert.equal(r.score, MAX_SCORE);
  assert.equal(r.pct, 100);
});
