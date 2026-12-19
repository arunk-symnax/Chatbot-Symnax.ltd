import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env, isSupabaseConfigured } from './config/env.js';
import { getSupabaseAdmin } from './config/supabase.js';
import { supabaseAuth } from './middleware/supabaseAuth.js';
import { errorHandler } from './middleware/errorHandler.js';
import holdersRouter from './routes/holders.js';
import ticketsRouter from './routes/tickets.js';
import settingsRouter from './routes/settings.js';
import chatbotBridgeRouter from './routes/chatbotBridge.js';

export const app = express();
app.set('trust proxy', 1);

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
app.use(express.json({ limit: '1mb' }));

app.use(
  '/api/',
  rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false
  })
);

// Public health endpoint (checked by chatbot-backend & Settings monitor)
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
        supabase.from('organization_settings').select('id').limit(1),
        timeoutPromise
      ]);
      dbOk = !error;
    } catch {
      dbOk = false;
    }
  }
  res.json({
    status: dbOk ? 'ok' : 'degraded',
    service: 'dashboard-backend',
    supabaseConfigured: configured,
    databaseConnected: dbOk,
    timestamp: new Date().toISOString()
  });
});

// Authenticated user identity check
app.get('/api/auth/me', supabaseAuth, (req, res) => {
  res.json({ user: req.itUser });
});

// Real-time overview stats (Pending, Completed, Total Holders)
app.get('/api/stats', supabaseAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const [{ count: pending }, { count: completed }, { count: totalHolders }] = await Promise.all([
      supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'completed'),
      supabase.from('laptop_holders').select('*', { count: 'exact', head: true })
    ]);
    res.json({
      pending: pending || 0,
      completed: completed || 0,
      totalHolders: totalHolders || 0
    });
  } catch (err) {
    next(err);
  }
});

// Active categories for Dashboard UI advanced filter
app.get('/api/categories', supabaseAuth, async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('issue_categories')
      .select('id, code, label, is_active, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    if (error) throw error;
    res.json({ categories: data || [] });
  } catch (err) {
    next(err);
  }
});

app.use('/api/holders', holdersRouter);
app.use('/api/tickets', ticketsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/chatbot', chatbotBridgeRouter);

app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  app.listen(env.port, () => {
    console.log(`Symnax dashboard-backend listening on http://localhost:${env.port}`);
  });
}
