// Chargement minimal des variables d'environnement depuis un fichier .env
// (sans dépendance externe). Les variables déjà présentes dans process.env
// ont la priorité sur celles du fichier .env.

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(__dirname, '..', '..');

function loadDotEnv(path) {
  if (!existsSync(path)) return;
  const content = readFileSync(path, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // Retire d'éventuels guillemets entourant la valeur
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv(join(ROOT, '.env'));

export const config = {
  port: Number(process.env.PORT) || 3000,
  adminPassword: process.env.ADMIN_PASSWORD || 'change-moi',
  dbPath: process.env.DB_PATH || join(ROOT, 'data', 'portail.db'),
  integrationToken: process.env.INTEGRATION_TOKEN || '',
};

if (config.adminPassword === 'change-moi') {
  console.warn(
    '[portail] ⚠️  ADMIN_PASSWORD utilise la valeur par défaut « change-moi ». ' +
      'Définissez un vrai mot de passe dans .env avant toute mise en production.'
  );
}
