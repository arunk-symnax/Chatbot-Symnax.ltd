import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env, isSupabaseConfigured } from './config/env.js';
import { getSupabaseAdmin } from './config/supabase.js';
import { createSession, getSession } from './services/sessionStore.js';
import { getInitialGreeting, processUserMessage } from './flow/flowEngine.js';
import { pingDashboardHealth } from './services/dashboardClient.js';
import { startFlushWorker, runFlushCycle } from './services/flushWorker.js';

export const app = express();

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true
  })
);
app.use(express.json({ limit: '256kb' }));

app.use(
  '/api/chat/',
  rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false
  })
);

app.get('/api/health', async (req, res) => {
  const configured = isSupabaseConfigured();
  let dbOk = false;
  if (configured) {
    try {
      const supabase = getSupabaseAdmin();
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Supabase health check timed out')), 2000)
      );
      const { error } = await Promise.race([
        supabase.from('staged_tickets').select('id').limit(1),
        timeoutPromise
      ]);
      dbOk = !error;
    } catch {
      dbOk = false;
    }
  }
  const dashboardHealth = await pingDashboardHealth();

  res.json({
    status: 'ok',
    service: 'chatbot-backend',
    stagingMinutes: env.stagingMinutes,
    supabaseConfigured: configured,
    databaseConnected: dbOk,
    dashboardReachable: dashboardHealth.reachable,
    timestamp: new Date().toISOString()
  });
});

// Start or resume a chat session
app.post('/api/chat/session', async (req, res, next) => {
  try {
    const requestedId = req.body?.sessionId;
    let session = requestedId ? await getSession(requestedId) : null;
    if (!session) {
      session = await createSession();
    }
    const greeting = await getInitialGreeting();
    res.json({
      sessionId: session.session_id,
      warnMinutes: env.sessionWarnMin,
      expireMinutes: env.sessionExpireMin,
      stagingMinutes: env.stagingMinutes,
      reply: greeting
    });
  } catch (err) {
    next(err);
  }
});

const messageSchema = z.object({
  sessionId: z.string().uuid(),
  text: z.string().max(1500).optional().default(''),
  buttonId: z.string().max(100).optional().default('')
});

// Send a message or button click to the rule-based flow engine
app.post('/api/chat/message', async (req, res, next) => {
  try {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid chat message payload' });
    }

    const { sessionId, text, buttonId } = parsed.data;
    let session = await getSession(sessionId);

    if (!session) {
      session = await createSession();
      const greeting = await getInitialGreeting();
      return res.json({
        sessionId: session.session_id,
        expired: true,
        reply: {
          ...greeting,
          messages: [
            'Your previous chat session expired due to inactivity. Starting a fresh session.',
            ...greeting.messages
          ]
        }
      });
    }

    const reply = await processUserMessage(session, { text, buttonId });
    res.json({
      sessionId: session.session_id,
      expired: false,
      reply
    });
  } catch (err) {
    next(err);
  }
});

// Manual trigger for flush (useful for testing & admin Settings)
app.post('/api/chat/flush-now', async (req, res, next) => {
  try {
    await runFlushCycle();
    res.json({ ok: true, message: 'Flush cycle executed' });
  } catch (err) {
    next(err);
  }
});

app.use((err, req, res, next) => {
  console.error('[chatbot-backend error]', err);
  res.status(err.statusCode || 500).json({ error: err.message || 'Internal server error' });
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(env.port, () => {
    console.log(`Symnax chatbot-backend listening on http://localhost:${env.port}`);
    startFlushWorker();
  });
}
