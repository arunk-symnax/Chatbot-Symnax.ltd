import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { apiRequest } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [itUser, setItUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  async function verifyBackendUser(currentSession, isCurrent = () => true) {
    if (!currentSession) {
      setItUser(null);
      return { error: null };
    }
    try {
      const res = await apiRequest('/api/auth/me', {
        headers: { Authorization: `Bearer ${currentSession.access_token}` }
      });
      if (isCurrent()) {
        setItUser(res.user);
        setAuthError('');
      }
      return { error: null };
    } catch (err) {
      if (isCurrent()) {
        setAuthError(err.message || 'Unable to verify IT Dashboard access.');
        setItUser(null);
      }
      if (err.status === 401 && isCurrent() && supabase) {
        await supabase.auth.signOut();
      }
      return { error: err.message || 'Unable to verify IT Dashboard access.' };
    }
  }

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    let verificationId = 0;
    let verificationTimer;
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const currentVerificationId = ++verificationId;
      setSession(nextSession);
      if (!nextSession) {
        setItUser(null);
        setLoading(false);
        return;
      }

      if (['INITIAL_SESSION', 'SIGNED_IN', 'USER_UPDATED', 'PASSWORD_RECOVERY'].includes(event)) {
        setLoading(true);
      }
      verificationTimer = window.setTimeout(() => {
        if (!mounted || currentVerificationId !== verificationId) return;
        verifyBackendUser(nextSession, () => mounted && currentVerificationId === verificationId)
          .finally(() => {
            if (mounted && currentVerificationId === verificationId) setLoading(false);
          });
      }, 0);
    });

    return () => {
      mounted = false;
      verificationId += 1;
      window.clearTimeout(verificationTimer);
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(email, password) {
    if (!supabase) {
      throw new Error('Supabase keys are not configured in dashboard-frontend/.env');
    }
    setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async function resetPassword(email) {
    if (!supabase) {
      throw new Error('Supabase keys are not configured.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin
    });
    if (error) throw error;
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut();
    setSession(null);
    setItUser(null);
    setAuthError('');
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        itUser,
        loading,
        authError,
        isConfigured: isSupabaseConfigured,
        signIn,
        resetPassword,
        signOut
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
