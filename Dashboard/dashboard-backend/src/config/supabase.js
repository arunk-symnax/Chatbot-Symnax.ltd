import { createClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from './env.js';

let supabaseClient = null;

if (isSupabaseConfigured()) {
  supabaseClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

export function getSupabaseAdmin() {
  if (!supabaseClient) {
    const err = new Error(
      'Supabase is not configured. Please add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to dashboard-backend/.env'
    );
    err.statusCode = 503;
    throw err;
  }
  return supabaseClient;
}
