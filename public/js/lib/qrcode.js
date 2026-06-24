// Encodeur QR autonome (sans dépendance). Sous-ensemble volontairement
// restreint mais suffisant pour une URL courte : mode octet, correction
// d'erreur niveau L, versions 1 à 5 (un seul bloc, sans info de version).
// Rendu en SVG. Conçu pour encoder l'URL d'un code apprenant (ASCII).

// --- Tables de version (niveau L, bloc unique) -----------------------------
const VERSIONS = {
  1: { size: 21, ecLen: 7, dataCw: 19, align: null },
  2: { size: 25, ecLen: 10, dataCw: 34, align: 18 },
  3: { size: 29, ecLen: 15, dataCw: 55, align: 22 },
  4: { size: 33, ecLen: 20, dataCw: 80, align: 26 },
  5: { size: 37, ecLen: 26, dataCw: 108, align: 30 },
};

// --- Arithmétique GF(256) (polynôme 0x11d) ---------------------------------
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
function gmul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

function rsGenerator(degree) {
  let g = [1]; // index 0 = coefficient de plus haut degré, monique
  for (let i = 0; i < degree; i++) {
    const ng = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= gmul(g[j], EXP[i]); }
    g = ng;
  }
  return g;
}

function rsEncode(data, ecLen) {
  const g = rsGenerator(ecLen);
  const res = data.concat(new Array(ecLen).fill(0));
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) for (let j = 0; j <= ecLen; j++) res[i + j] ^= gmul(g[j], coef);
  }
  return res.slice(data.length);
}

// --- Encodage des données (mode octet) -------------------------------------
function utf8(text) { return Array.from(new TextEncoder().encode(text)); }

function chooseVersion(byteLen) {
  for (const v of [1, 2, 3, 4, 5]) {
    const capBits = VERSIONS[v].dataCw * 8;
    if (4 + 8 + byteLen * 8 <= capBits) return v;
  }
  throw new Error('Contenu trop long pour le QR (max ~100 caractères).');
}

function dataCodewords(bytes, version) {
  const v = VERSIONS[version];
  const cap = v.dataCw * 8;
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4);            // mode octet
  push(bytes.length, 8);      // compteur (versions 1–9 : 8 bits)
  for (const b of bytes) push(b, 8);
  for (let i = 0; i < 4 && bits.length < cap; i++) bits.push(0); // terminateur
  while (bits.length % 8 !== 0) bits.push(0);                    // alignement octet
  const pad = [0xec, 0x11];
  for (let i = 0; bits.length < cap; i++) push(pad[i % 2], 8);   // octets de remplissage
  const cw = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0; for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k];
    cw.push(b);
  }
  return cw;
}

// --- Construction de la matrice --------------------------------------------
function zeros(n) { return Array.from({ length: n }, () => new Array(n).fill(0)); }
function falses(n) { return Array.from({ length: n }, () => new Array(n).fill(false)); }

function drawFinder(m, f, r, c, size) {
  for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
    const rr = r + dr, cc = c + dc;
    if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
    f[rr][cc] = true;
    if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
      const d = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
      m[rr][cc] = (d === 2) ? 0 : 1;
    } else m[rr][cc] = 0; // séparateur
  }
}

function drawAlignment(m, f, ar, ac) {
  for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
    f[ar + dr][ac + dc] = true;
    const d = Math.max(Math.abs(dr), Math.abs(dc));
    m[ar + dr][ac + dc] = (d === 1) ? 0 : 1;
  }
}

function buildMatrices(version) {
  const v = VERSIONS[version];
  const size = v.size;
  const m = zeros(size);
  const f = falses(size);
  drawFinder(m, f, 0, 0, size);
  drawFinder(m, f, 0, size - 7, size);
  drawFinder(m, f, size - 7, 0, size);
  for (let i = 0; i < size; i++) {
    if (!f[6][i]) { m[6][i] = (i % 2 === 0) ? 1 : 0; f[6][i] = true; }
    if (!f[i][6]) { m[i][6] = (i % 2 === 0) ? 1 : 0; f[i][6] = true; }
  }
  if (v.align != null) drawAlignment(m, f, v.align, v.align);
  // Réservation des zones d'information de format + module sombre.
  for (let i = 0; i <= 8; i++) { f[8][i] = true; f[i][8] = true; }
  for (let i = 0; i < 8; i++) { f[8][size - 1 - i] = true; f[size - 1 - i][8] = true; }
  f[size - 8][8] = true;
  return { m, f, size };
}

function drawCodewords(m, f, all, size) {
  let i = 0;
  const totalBits = all.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (!f[row][col] && i < totalBits) {
          m[row][col] = (all[i >> 3] >> (7 - (i & 7))) & 1;
          i++;
        }
      }
    }
  }
}

function maskBit(mask, i, j) {
  switch (mask) {
    case 0: return (i + j) % 2 === 0;
    case 1: return i % 2 === 0;
    case 2: return j % 3 === 0;
    case 3: return (i + j) % 3 === 0;
    case 4: return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0;
    case 5: return ((i * j) % 2) + ((i * j) % 3) === 0;
    case 6: return (((i * j) % 2) + ((i * j) % 3)) % 2 === 0;
    case 7: return (((i + j) % 2) + ((i * j) % 3)) % 2 === 0;
    default: return false;
  }
}

function formatBits(mask) {
  const data = (1 << 3) | mask; // niveau L = 0b01
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function drawFormat(m, mask, size) {
  const bits = formatBits(mask);
  const gb = (i) => (bits >> i) & 1;
  for (let i = 0; i <= 5; i++) m[8][i] = gb(i);
  m[8][7] = gb(6); m[8][8] = gb(7); m[7][8] = gb(8);
  for (let i = 9; i < 15; i++) m[14 - i][8] = gb(i);
  for (let i = 0; i < 8; i++) m[size - 1 - i][8] = gb(i);
  for (let i = 8; i < 15; i++) m[8][size - 15 + i] = gb(i);
  m[size - 8][8] = 1; // module sombre
}

function penalty(m, size) {
  let p = 0;
  const line = (get) => {
    let color = get(0), len = 1;
    for (let k = 1; k < size; k++) {
      const c = get(k);
      if (c === color) { len++; if (len === 5) p += 3; else if (len > 5) p += 1; }
      else { color = c; len = 1; }
    }
  };
  for (let i = 0; i < size; i++) line((k) => m[i][k]);
  for (let j = 0; j < size; j++) line((k) => m[k][j]);
  for (let i = 0; i < size - 1; i++) for (let j = 0; j < size - 1; j++) {
    const c = m[i][j];
    if (c === m[i][j + 1] && c === m[i + 1][j] && c === m[i + 1][j + 1]) p += 3;
  }
  const pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  const matches = (arr) => {
    for (let off = 0; off + 11 <= size; off++) {
      let m1 = true, m2 = true;
      for (let k = 0; k < 11; k++) { if (arr[off + k] !== pat1[k]) m1 = false; if (arr[off + k] !== pat2[k]) m2 = false; }
      if (m1 || m2) p += 40;
    }
  };
  for (let i = 0; i < size; i++) matches(m[i]);
  for (let j = 0; j < size; j++) { const col = []; for (let i = 0; i < size; i++) col.push(m[i][j]); matches(col); }
  let dark = 0;
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) dark += m[i][j];
  p += Math.floor(Math.abs((dark / (size * size)) * 100 - 50) / 5) * 10;
  return p;
}

export function encodeToMatrix(text) {
  const bytes = utf8(text);
  const version = chooseVersion(bytes.length);
  const v = VERSIONS[version];
  const size = v.size;
  const dataCw = dataCodewords(bytes, version);
  const ecCw = rsEncode(dataCw, v.ecLen);
  const all = dataCw.concat(ecCw);

  const base = buildMatrices(version);
  drawCodewords(base.m, base.f, all, size);

  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const m = base.m.map((r) => r.slice());
    for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
      if (!base.f[i][j] && maskBit(mask, i, j)) m[i][j] ^= 1;
    }
    drawFormat(m, mask, size);
    const pen = penalty(m, size);
    if (!best || pen < best.pen) best = { pen, mask, m };
  }
  return { size, modules: best.m, version, mask: best.mask };
}

// Rendu SVG (chaîne). quiet = marge blanche en modules (4 recommandé).
export function qrSvg(text, opts = {}) {
  const { modules, size } = encodeToMatrix(text);
  const quiet = opts.quiet ?? 4;
  const dim = size + quiet * 2;
  let path = '';
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    if (modules[r][c]) path += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${dim}" height="${dim}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

// Exposé pour les tests (validation aller-retour).
export const _internal = { VERSIONS, rsEncode, rsGenerator, maskBit, formatBits, chooseVersion, dataCodewords, buildMatrices };
