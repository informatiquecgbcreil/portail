// Génération de « slugs » (identifiants d'URL) à partir d'un titre.

export function slugify(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'sans-titre';
}

// Rend un slug unique vis-à-vis d'une fonction `exists(slug)`.
export function uniqueSlug(base, exists) {
  let slug = slugify(base);
  if (!exists(slug)) return slug;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${slug}-${i}`;
    if (!exists(candidate)) return candidate;
  }
  return `${slug}-${Date.now()}`;
}
