// Authentification minimale du tableau de bord formateur.
// Le formateur saisit le mot de passe (ADMIN_PASSWORD) ; le client le renvoie
// ensuite à chaque requête via l'en-tête « x-admin-key ». La comparaison est
// faite en temps constant pour éviter les attaques temporelles.

import { timingSafeEqual } from 'node:crypto';
import { config } from './config.js';

export function checkAdminKey(provided) {
  if (typeof provided !== 'string' || provided.length === 0) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(config.adminPassword);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function requireAdmin(req, res) {
  const key = req.headers['x-admin-key'];
  if (!checkAdminKey(key)) {
    res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Authentification requise' }));
    return false;
  }
  return true;
}
