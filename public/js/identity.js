// Gestion de l'identité anonyme côté client.
// Le code anonyme est la SEULE identité de l'apprenant ; il est conservé
// localement (localStorage) pour retrouver sa progression d'une visite à
// l'autre, sur le même appareil/navigateur.

const KEY = 'portail.code';

export function getStoredCode() {
  try { return localStorage.getItem(KEY) || null; } catch { return null; }
}

export function setStoredCode(code) {
  try { localStorage.setItem(KEY, code); } catch { /* mode privé : ignore */ }
}

export function clearStoredCode() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
