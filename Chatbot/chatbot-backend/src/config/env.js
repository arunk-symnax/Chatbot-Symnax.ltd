import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (raw) =>
  (raw || 'http://localhost:4173,http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  stagingMinutes: Number(process.env.STAGING_MINUTES || 5),
  flushIntervalSeconds: Number(process.env.FLUSH_INTERVAL_SECONDS || 15),
  sessionWarnMin: Number(process.env.SESSION_WARN_MIN || 5),
  sessionExpireMin: Number(process.env.SESSION_EXPIRE_MIN || 15),
  sessionMaxMin: Number(process.env.SESSION_MAX_MIN || 60),
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  dashboardApiUrl: (process.env.DASHBOARD_API_URL || 'http://localhost:5000').replace(/\/$/, ''),
  dashboardApiKey: process.env.DASHBOARD_API_KEY || 'dev-chatbot-api-key',
  itFallbackEmail: process.env.IT_FALLBACK_EMAIL || 'c.us@symnax.com',
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Symnax Analytics Chatbot Alert <c.us@symnax.com>',
    mock: process.env.SMTP_MOCK === 'true'
  }
};

export const isSupabaseConfigured = () =>
  Boolean(
    env.supabaseUrl &&
      env.supabaseServiceRoleKey &&
      !env.supabaseUrl.includes('your-project-ref') &&
      !env.supabaseServiceRoleKey.includes('your-supabase')
  );
