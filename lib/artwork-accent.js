// lib/artwork-accent.js
// Deterministic, CORS-safe artwork-derived accent palette for cinematic backdrops.
// Maps genre/atmosphere & title identity to high-contrast midnight-ink accents.

const GENRE_ACCENTS = [
  { match: ['Action', 'Shounen', 'Martial Arts'], hex: '#FF5A1F', soft: 'rgba(255, 90, 31, 0.24)', secondary: 'rgba(255, 140, 66, 0.14)' },
  { match: ['Sci-Fi', 'Mecha', 'Cyberpunk'], hex: '#38BDF8', soft: 'rgba(56, 189, 248, 0.22)', secondary: 'rgba(139, 92, 246, 0.16)' },
  { match: ['Mystery', 'Psychological', 'Thriller', 'Horror'], hex: '#A78BFA', soft: 'rgba(167, 139, 250, 0.24)', secondary: 'rgba(255, 90, 31, 0.14)' },
  { match: ['Fantasy', 'Adventure', 'Supernatural'], hex: '#34D399', soft: 'rgba(52, 211, 153, 0.20)', secondary: 'rgba(56, 189, 248, 0.14)' },
  { match: ['Drama', 'Romance', 'Music'], hex: '#FB7185', soft: 'rgba(251, 113, 133, 0.22)', secondary: 'rgba(255, 179, 107, 0.14)' },
  { match: ['Comedy', 'Slice of Life', 'Sports'], hex: '#FBBF24', soft: 'rgba(251, 191, 36, 0.20)', secondary: 'rgba(255, 90, 31, 0.14)' }
];

export function deriveArtworkAccent(anime) {
  if (!anime) {
    return { hex: '#FF5A1F', soft: 'rgba(255, 90, 31, 0.20)', secondary: 'rgba(139, 92, 246, 0.14)' };
  }
  const genres = Array.isArray(anime.genres) ? anime.genres : [];
  for (const palette of GENRE_ACCENTS) {
    if (genres.some(g => palette.match.includes(g))) {
      return palette;
    }
  }
  const seed = String(anime.title || anime.uid || anime.id || '0')
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return GENRE_ACCENTS[seed % GENRE_ACCENTS.length];
}
