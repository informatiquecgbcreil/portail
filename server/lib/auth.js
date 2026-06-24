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

// Jeton d'intégration machine-à-machine (ex. ERP) : distinct du mot de passe
// formateur. L'API d'intégration est désactivée tant qu'aucun jeton n'est
// configuré (INTEGRATION_TOKEN), par sécurité.
export function checkIntegrationToken(provided) {
  const expected = config.integrationToken;
  if (!expected) return false;
  if (typeof provided !== 'string' || provided.length === 0) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function requireIntegration(req, res) {
  if (!config.integrationToken) {
    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'API d\'intégration désactivée (INTEGRATION_TOKEN non défini).' }));
    return false;
  }
  const token = req.headers['x-api-token'] || bearer(req);
  if (!checkIntegrationToken(token)) {
    res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Jeton d\'intégration invalide' }));
    return false;
  }
  return true;
}

function bearer(req) {
  const h = req.headers['authorization'] || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1] : null;
}
