import { supabase } from './supabase.js';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');
export const CHATBOT_API_BASE = (import.meta.env.VITE_CHATBOT_API_URL || 'http://localhost:4000').replace(/\/$/, '');

async function getAccessToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token || null;
}

export async function apiRequest(path, options = {}) {
  const hasExplicitAuthorization =
    Boolean(options.headers?.Authorization) || Boolean(options.headers?.authorization);
  const token = hasExplicitAuthorization ? null : await getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    cache: options.cache || 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });

  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const error = new Error(json.error || `Request failed (${res.status})`);
    error.status = res.status;
    throw error;
  }
  return json;
}

export async function fetchServiceHealth(url) {
  try {
    const res = await fetch(`${url}/api/health`, { cache: 'no-store' });
    if (!res.ok) return { online: false };
    const json = await res.json();
    return { online: true, ...json };
  } catch {
    return { online: false };
  }
}
