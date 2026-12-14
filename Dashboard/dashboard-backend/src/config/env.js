import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (raw) =>
  (raw || 'http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const parsePositiveInteger = (raw, fallback) => {
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  chatbotApiKey: process.env.CHATBOT_API_KEY || 'dev-chatbot-api-key',
  reraiseWindowDays: parsePositiveInteger(process.env.RERAISE_WINDOW_DAYS, 7),
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Symnax Analytics IT Support <c.us@symnax.com>',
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
