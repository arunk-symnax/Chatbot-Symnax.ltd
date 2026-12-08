import { getSupabaseAdmin } from '../config/supabase.js';

function profileLookupFailed(res, error) {
  console.error('[dashboard-backend auth] IT user profile lookup failed', {
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint
  });
  return res.status(503).json({
    error:
      error.code === '42501'
        ? 'Unable to verify IT access (permission denied while checking IT user or admin membership). Run the Supabase migrations and check dashboard backend service-role permissions.'
        : 'Unable to verify IT access. Check Supabase connection and service-role permissions.'
  });
}

export async function supabaseAuth(req, res, next) {
  try {
    const authHeader = req.header('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data?.user) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }

    const authUser = data.user;
    const email = String(authUser.email || '').toLowerCase();

    let { data: itUser, error: userErr } = await supabase
      .from('it_users')
      .select('*')
      .eq('auth_user_id', authUser.id)
      .maybeSingle();

    if (userErr) {
      return profileLookupFailed(res, userErr);
    }

    if (!itUser && email) {
      const emailLookup = await supabase
        .from('it_users')
        .select('*')
        .ilike('email', email)
        .maybeSingle();
      itUser = emailLookup.data;
      if (emailLookup.error) {
        return profileLookupFailed(res, emailLookup.error);
      }
    }

    if (!itUser) {
      return res.status(403).json({
        error: 'Your account does not have IT Dashboard access. Contact Symnax Analytics Admin.'
      });
    }

    const { data: adminMembership, error: adminErr } = await supabase
      .from('admins')
      .select('it_user_id')
      .eq('it_user_id', itUser.id)
      .maybeSingle();

    if (adminErr) {
      return profileLookupFailed(res, adminErr);
    }

    if (!itUser.is_active) {
      return res.status(403).json({
        error: 'Your IT account has been deactivated by an Admin. Contact Symnax Analytics Admin.'
      });
    }

    if (!itUser.auth_user_id) {
      const { data: updated, error: updateErr } = await supabase
        .from('it_users')
        .update({ auth_user_id: authUser.id })
        .eq('id', itUser.id)
        .select('*')
        .single();
      if (updateErr) {
        return profileLookupFailed(res, updateErr);
      }
      itUser = updated;
    }

    req.authUser = authUser;
    req.itUser = { ...itUser, role: adminMembership ? 'admin' : 'agent' };
    return next();
  } catch (err) {
    return next(err);
  }
}
