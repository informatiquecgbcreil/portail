// Tests de l'encodeur QR : décodage aller-retour (placement + masque +
// lecture), informations de format vs table officielle (niveau L), et
// vérifications de structure (motifs de repérage, timing, module sombre).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeToMatrix, _internal } from '../public/js/lib/qrcode.js';

// Décodeur minimal : reconstruit la chaîne à partir de la matrice produite
// (sans correction d'erreur — on lit directement les mots de données).
function decode({ modules, size, version, mask }) {
  const { f } = _internal.buildMatrices(version);
  const m = modules.map((r) => r.slice());
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
    if (!f[i][j] && _internal.maskBit(mask, i, j)) m[i][j] ^= 1;
  }
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const up = ((right + 1) & 2) === 0;
        const row = up ? size - 1 - vert : vert;
        if (!f[row][col]) bits.push(m[row][col]);
      }
    }
  }
  let idx = 0;
  const take = (n) => { let v = 0; for (let k = 0; k < n; k++) v = (v << 1) | bits[idx++]; return v; };
  const mode = take(4);
  const len = take(8);
  const out = [];
  for (let i = 0; i < len; i++) out.push(take(8));
  return { mode, len, text: new TextDecoder().decode(Uint8Array.from(out)) };
}

test('QR : décodage aller-retour sur plusieurs versions', () => {
  const samples = [
    'A',
    '?code=Chat-Vert-001',
    'https://www.comprendre.cgbcreil.com/?code=Renard-Bleu-742',
    '0123456789'.repeat(5),   // ~50 caractères
    '0123456789'.repeat(9),   // ~90 caractères (version 5)
  ];
  for (const s of samples) {
    const enc = encodeToMatrix(s);
    const dec = decode(enc);
    assert.equal(dec.mode, 0b0100, 'mode octet');
    assert.equal(dec.text, s, `aller-retour pour « ${s.slice(0, 20)}… » (v${enc.version})`);
  }
});

test('QR : informations de format conformes à la table officielle (niveau L)', () => {
  const TABLE_L = [
    '111011111000100', '111001011110011', '111110110101010', '111100010011101',
    '110011000101111', '110001100011000', '110110001000001', '110100101110110',
  ];
  for (let mask = 0; mask < 8; mask++) {
    const bits = _internal.formatBits(mask).toString(2).padStart(15, '0');
    assert.equal(bits, TABLE_L[mask], `format niveau L, masque ${mask}`);
  }
});

test('QR : structure (repérage, timing, module sombre)', () => {
  const { modules, size } = encodeToMatrix('https://exemple.fr/?code=Test-123');
  // Centres des trois motifs de repérage (noirs)
  for (const [r, c] of [[3, 3], [3, size - 4], [size - 4, 3]]) {
    assert.equal(modules[r][c], 1, 'centre de motif de repérage noir');
  }
  // Anneau blanc du motif (distance 2 du centre) et bord noir (distance 3)
  assert.equal(modules[1][1], 0, 'anneau blanc du repère');
  assert.equal(modules[0][0], 1, 'bord externe noir du repère');
  // Motif de synchronisation (timing) alterné sur la ligne 6
  for (let i = 8; i < size - 8; i++) {
    assert.equal(modules[6][i], i % 2 === 0 ? 1 : 0, 'timing ligne 6');
  }
  // Module sombre, toujours noir
  assert.equal(modules[size - 8][8], 1, 'module sombre');
});

test('QR : refuse un contenu trop long', () => {
  assert.throws(() => encodeToMatrix('x'.repeat(200)), /trop long/i);
});
