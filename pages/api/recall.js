// pages/api/recall.js
// Thin alias for POST /api/agent/recall supporting { mode, query, feedback }.

import recallHandler from './agent/recall.js';
import screenshotHandler from './agent/screenshot.js';

export const config = {
  maxDuration: 25,
  api: {
    bodyParser: {
      sizeLimit: '4mb'
    }
  }
};

export default async function handler(req, res) {
  if (req.method === 'POST' && req.body?.mode === 'screenshot' && req.body?.imageBase64) {
    return screenshotHandler(req, res);
  }
  return recallHandler(req, res);
}
