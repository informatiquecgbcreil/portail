// Chargement du catalogue d'activités à partir des fichiers JSON présents
// dans data/activities/. Chaque fichier décrit une activité (quiz, escape,
// énigmes, compteur) de façon déclarative : ajouter une activité = ajouter
// un fichier JSON, sans toucher au code.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './config.js';

const ACTIVITIES_DIR = join(ROOT, 'data', 'activities');
const THEMES_PATH = join(ROOT, 'data', 'themes.json');

let cache = null;

export const themes = JSON.parse(readFileSync(THEMES_PATH, 'utf8')).themes;
const themeIds = new Set(themes.map((t) => t.id));

function loadAll() {
  if (cache) return cache;
  const files = existsSync(ACTIVITIES_DIR)
    ? readdirSync(ACTIVITIES_DIR).filter((f) => f.endsWith('.json'))
    : [];
  const activities = [];
  for (const file of files) {
    try {
      const raw = JSON.parse(readFileSync(join(ACTIVITIES_DIR, file), 'utf8'));
      if (!raw.slug || !raw.type) {
        console.warn(`[portail] Activité ignorée (slug/type manquant) : ${file}`);
        continue;
      }
      if (raw.theme && !themeIds.has(raw.theme)) {
        console.warn(`[portail] Thème inconnu « ${raw.theme} » dans ${file}`);
      }
      activities.push(raw);
    } catch (err) {
      console.error(`[portail] Impossible de lire ${file} :`, err.message);
    }
  }
  // Ordre stable : par thème puis par titre.
  activities.sort((a, b) =>
    (a.theme || '').localeCompare(b.theme || '') ||
    (a.title || '').localeCompare(b.title || '')
  );
  cache = activities;
  return cache;
}

// Métadonnées seules (sans le contenu/réponses), pour le catalogue public.
export function listActivityMeta() {
  return loadAll().map((a) => ({
    slug: a.slug,
    type: a.type,
    theme: a.theme,
    title: a.title,
    description: a.description,
    icon: a.icon,
    level: a.level || null,
    estimatedMinutes: a.estimatedMinutes || null,
    length: a.questions?.length || a.steps?.length || a.challenges?.length || null,
  }));
}

// Contenu complet d'une activité (inclut les réponses : usage côté jeu).
export function getActivity(slug) {
  return loadAll().find((a) => a.slug === slug) || null;
}

export function getThemes() {
  return themes;
}
