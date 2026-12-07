import crypto from 'crypto';
import { env, isSupabaseConfigured } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';

const memorySessions = new Map();

export async function createSession() {
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.sessionExpireMin * 60 * 1000);
  const session = {
    session_id: sessionId,
    flow: 'menu',
    step: 'start',
    data: {},
    retry_count: 0,
    created_at: now.toISOString(),
    last_active_at: now.toISOString(),
    expires_at: expiresAt.toISOString()
  };

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('chat_sessions')
      .insert(session)
      .select('*')
      .single();
    if (!error && data) return data;
  }

  memorySessions.set(sessionId, session);
  return session;
}

export async function getSession(sessionId) {
  if (!sessionId) return null;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('chat_sessions')
      .select('*')
      .eq('session_id', sessionId)
      .maybeSingle();

    if (!error && data) {
      const now = Date.now();
      const expired = new Date(data.expires_at).getTime() <= now;
      const hardCap = new Date(data.created_at).getTime() + env.sessionMaxMin * 60 * 1000 <= now;
      if (expired || hardCap) {
        await supabase.from('chat_sessions').delete().eq('session_id', sessionId);
        return null;
      }
      return data;
    }
  }

  const mem = memorySessions.get(sessionId);
  if (!mem) return null;
  if (new Date(mem.expires_at).getTime() <= Date.now()) {
    memorySessions.delete(sessionId);
    return null;
  }
  return mem;
}

export async function updateSession(sessionId, patch) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.sessionExpireMin * 60 * 1000);
  const updateObj = {
    ...patch,
    last_active_at: now.toISOString(),
    expires_at: expiresAt.toISOString()
  };

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('chat_sessions')
      .update(updateObj)
      .eq('session_id', sessionId)
      .select('*')
      .single();
    if (!error && data) return data;
  }

  const existing = memorySessions.get(sessionId) || {};
  const merged = { ...existing, ...updateObj };
  memorySessions.set(sessionId, merged);
  return merged;
}
