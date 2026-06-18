// Tests du module de conversion de poids de fichiers (fonctions pures, sans DOM).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, TIERS, EXAMPLES, toOctets, sizeTier, bestUnit, humanizeOctets } from '../public/js/lib/filesize.js';

test('toOctets : conversions décimales', () => {
  assert.equal(toOctets(1, 'o'), 1);
  assert.equal(toOctets(1, 'Ko'), 1e3);
  assert.equal(toOctets(2, 'Mo'), 2e6);
  assert.equal(toOctets(1, 'Go'), 1e9);
  assert.equal(toOctets(1, 'To'), 1e12);
  assert.equal(toOctets(-5, 'Mo'), 0, 'valeur négative neutralisée');
  assert.equal(toOctets('abc', 'Mo'), 0, 'valeur non numérique neutralisée');
});

test('sizeTier : bons paliers et bornes', () => {
  assert.equal(sizeTier(50e3).id, 'minuscule');
  assert.equal(sizeTier(100e3).id, 'leger', 'la borne haute bascule au palier suivant');
  assert.equal(sizeTier(3e6).id, 'leger');
  assert.equal(sizeTier(50e6).id, 'moyen');
  assert.equal(sizeTier(500e6).id, 'lourd');
  assert.equal(sizeTier(4e9).id, 'tres-lourd');
  assert.equal(sizeTier(200e9).id, 'enorme');
  assert.equal(sizeTier(0).id, 'minuscule');
});

test('bestUnit : choisit l\'unité lisible', () => {
  assert.equal(bestUnit(500).id, 'o');
  assert.equal(bestUnit(20e3).id, 'Ko');
  assert.equal(bestUnit(3e6).id, 'Mo');
  assert.equal(bestUnit(4e9).id, 'Go');
  assert.equal(bestUnit(2e12).id, 'To');
});

test('humanizeOctets : lecture humaine', () => {
  assert.match(humanizeOctets(0), /0 octet/);
  assert.match(humanizeOctets(200), /200 octets/);
  assert.match(humanizeOctets(4e6), /Mo/);
  assert.match(humanizeOctets(4e9), /Go/);
});

test('cohérence des données : unités, paliers, exemples', () => {
  assert.equal(UNITS[0].id, 'o');
  assert.equal(TIERS[TIERS.length - 1].max, Infinity, 'dernier palier ouvert');
  // chaque exemple tombe dans un palier valide et non vide
  for (const ex of EXAMPLES) {
    assert.ok(ex.octets > 0, `${ex.label} a une taille`);
    const tier = sizeTier(ex.octets);
    assert.ok(TIERS.some((t) => t.id === tier.id), `${ex.label} -> palier connu`);
  }
});
