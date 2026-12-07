import crypto from 'crypto';
import { env } from '../config/env.js';

export function apiKeyAuth(req, res, next) {
  const incoming = req.header('x-api-key');
  if (!incoming || !env.chatbotApiKey) {
    return res.status(401).json({ error: 'Missing or invalid API key' });
  }

  const a = Buffer.from(String(incoming), 'utf8');
  const b = Buffer.from(String(env.chatbotApiKey), 'utf8');

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Invalid API key' });
  }

  return next();
}
