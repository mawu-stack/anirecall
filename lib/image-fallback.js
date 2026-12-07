// lib/image-fallback.js
// Self-contained local SVG data-URI fallback that cannot fail or enter an onError loop.

export const LOCAL_POSTER_FALLBACK =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="225" height="320" viewBox="0 0 225 320">' +
      '<rect width="225" height="320" fill="#0F172A"/>' +
      '<rect x="8" y="8" width="209" height="304" rx="10" fill="#131B2E" stroke="#263352" stroke-width="2"/>' +
      '<circle cx="112" cy="130" r="34" fill="#1E293B" stroke="#8B5CF6" stroke-width="2"/>' +
      '<text x="112" y="136" text-anchor="middle" fill="#A78BFA" font-family="sans-serif" font-size="22" font-weight="bold">?</text>' +
      '<text x="112" y="196" text-anchor="middle" fill="#94A3B8" font-family="sans-serif" font-size="13" font-weight="bold">Artwork Unavailable</text>' +
      '<text x="112" y="218" text-anchor="middle" fill="#64748B" font-family="sans-serif" font-size="11">AniRecall Catalog</text>' +
    '</svg>'
  );

/**
 * Safe image onError handler that disables further error callbacks to prevent loops.
 */
export function handleImageFallback(e) {
  if (!e || !e.currentTarget) return;
  e.currentTarget.onerror = null;
  if (e.currentTarget.src !== LOCAL_POSTER_FALLBACK) {
    e.currentTarget.src = LOCAL_POSTER_FALLBACK;
  }
}
