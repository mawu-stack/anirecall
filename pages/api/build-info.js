// pages/api/build-info.js
// Minimal non-secret deployment identifier using Vercel's public git commit metadata.

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const fullSha = process.env.VERCEL_GIT_COMMIT_SHA || '';
  const commitSha = fullSha ? String(fullSha) : 'unknown';
  const shortSha = fullSha ? String(fullSha).slice(0, 7) : 'unknown';
  const commitRef = process.env.VERCEL_GIT_COMMIT_REF ? String(process.env.VERCEL_GIT_COMMIT_REF) : 'unknown';

  return res.status(200).json({
    commitSha,
    shortSha,
    commitRef
  });
}
