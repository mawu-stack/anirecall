// pages/api/anime/cover.js
// Strictly allowlisted cover-image endpoint for WebGL texture loading.
// Only permits official AniList and MyAnimeList cover CDN paths; blocks redirects, non-raster MIME types, and oversized streams.

const ALLOWED_CDN_RULES = [
  { host: 's4.anilist.co', pathPrefix: '/file/anilistcdn/' },
  { host: 'cdn.myanimelist.net', pathPrefix: '/images/' }
];
const ALLOWED_RASTER_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif'
]);
const MAX_BYTES = 3 * 1024 * 1024;

export function isAllowedCoverUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
      return false;
    }
    return ALLOWED_CDN_RULES.some(
      rule => parsed.hostname === rule.host && parsed.pathname.startsWith(rule.pathPrefix)
    );
  } catch {
    return false;
  }
}

export async function fetchVerifiedCoverAsset(target, options = {}) {
  if (!isAllowedCoverUrl(target)) {
    return { ok: false, status: 400, error: 'Cover URL is not on the allowlisted catalog CDN.' };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 5000;
  const maxBytes = Number(options.maxBytes) > 0 ? Number(options.maxBytes) : MAX_BYTES;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const upstream = await fetchImpl(target, {
      signal: controller.signal,
      redirect: 'manual',
      headers: { Accept: 'image/jpeg,image/png,image/webp,image/gif,image/avif' }
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return { ok: false, status: 502, error: 'Upstream redirects are not permitted.' };
    }
    if (!upstream.ok) {
      return { ok: false, status: upstream.status === 404 ? 404 : 502, error: 'Upstream cover unavailable.' };
    }

    const contentType = String(upstream.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_RASTER_MIMES.has(contentType)) {
      return { ok: false, status: 415, error: 'Unsupported or non-raster media type.' };
    }

    const declaredLen = Number(upstream.headers?.get?.('content-length') || 0);
    if (declaredLen > maxBytes) {
      return { ok: false, status: 413, error: 'Cover image exceeds maximum allowed size.' };
    }

    // Stream body while enforcing byte limit and overall timeout
    let buf;
    if (upstream.body && typeof upstream.body.getReader === 'function') {
      const reader = upstream.body.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        total += chunk.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch {}
          return { ok: false, status: 413, error: 'Cover image stream exceeded maximum allowed size.' };
        }
        chunks.push(chunk);
      }
      buf = Buffer.concat(chunks);
    } else {
      buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.byteLength > maxBytes) {
        return { ok: false, status: 413, error: 'Cover image exceeds maximum allowed size.' };
      }
    }

    return { ok: true, status: 200, contentType, buffer: buf };
  } catch (err) {
    return {
      ok: false,
      status: err?.name === 'AbortError' ? 504 : 502,
      error: err?.name === 'AbortError' ? 'Cover image request timed out.' : 'Failed to load cover image.'
    };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const target = String(req.query?.url || '').trim();
  const result = await fetchVerifiedCoverAsset(target);

  if (!result.ok) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(result.status).json({ error: result.error });
  }

  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(result.buffer);
}
