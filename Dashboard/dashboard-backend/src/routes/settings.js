import express from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import { supabaseAuth } from '../middleware/supabaseAuth.js';
import { validate } from '../middleware/errorHandler.js';
import {
  settingsUpdateSchema,
  createItUserSchema,
  updateItUserSchema,
  categorySchema
} from '../validators/schemas.js';
import { sendEmail } from '../services/emailService.js';

const router = express.Router();
router.use(supabaseAuth);

// GET /api/settings
router.get('/', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('organization_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error) throw error;
    res.json({ settings: data });
  } catch (err) {
    next(err);
  }
});

// PUT /api/settings
router.put('/', validate(settingsUpdateSchema), async (req, res, next) => {
  try {
    if (req.itUser.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin users can update organization settings' });
    }
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('organization_settings')
      .update({
        ...req.body,
        updated_at: new Date().toISOString()
      })
      .eq('id', 1)
      .select('*')
      .single();

    if (error) throw error;
    res.json({ settings: data });
  } catch (err) {
    next(err);
  }
});

// GET /api/settings/users
router.get('/users', async (req, res, next) => {
  try {
    if (req.itUser.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin users can view IT staff accounts' });
    }
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('it_users')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) throw error;
    res.json({ users: data || [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/settings/users
router.post('/users', validate(createItUserSchema), async (req, res, next) => {
  try {
    if (req.itUser.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin users can create IT staff accounts' });
    }
    const supabase = getSupabaseAdmin();
    const { fullName, email, password, role } = req.body;
    const cleanEmail = email.toLowerCase();

    const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName }
    });

    if (authErr) {
      return res.status(400).json({ error: authErr.message });
    }

    const { data: itUser, error: insertErr } = await supabase
      .from('it_users')
      .upsert(
        {
          auth_user_id: authData.user.id,
          full_name: fullName,
          email: cleanEmail,
          role,
          is_active: true
        },
        { onConflict: 'email' }
      )
      .select('*')
      .single();

    if (insertErr) {
      const { error: cleanupErr } = await supabase.auth.admin.deleteUser(authData.user.id);
      if (cleanupErr) {
        console.error('[settings/users POST] Could not roll back Supabase Auth user:', cleanupErr.message);
      }
      throw insertErr;
    }
    res.status(201).json({ user: itUser });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/settings/users/:id (Admin activates, deactivates, or updates role/name; synced with Supabase Auth)
router.patch('/users/:id', validate(updateItUserSchema), async (req, res, next) => {
  try {
    if (req.itUser.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin users can modify IT staff accounts' });
    }
    const targetId = req.params.id;
    if (targetId === req.itUser.id && req.body.role === 'agent') {
      return res.status(400).json({ error: 'You cannot remove your own Admin access' });
    }
    if (targetId === req.itUser.id && req.body.is_active === false) {
      return res.status(400).json({ error: 'You cannot deactivate your own Admin account' });
    }

    const supabase = getSupabaseAdmin();
    const { data: existing, error: fetchErr } = await supabase
      .from('it_users')
      .select('*')
      .eq('id', targetId)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!existing) return res.status(404).json({ error: 'IT user not found' });

    // Sync active/deactivated state with Supabase Auth if linked
    if (typeof req.body.is_active === 'boolean' && existing.auth_user_id) {
      const { error: authBanErr } = await supabase.auth.admin.updateUserById(existing.auth_user_id, {
        ban_duration: req.body.is_active ? 'none' : '876000h'
      });
      if (authBanErr) {
        throw authBanErr;
      }
    }

    const { data, error } = await supabase
      .from('it_users')
      .update(req.body)
      .eq('id', targetId)
      .select('*')
      .single();
    if (error) {
      if (typeof req.body.is_active === 'boolean' && existing.auth_user_id) {
        const { error: rollbackErr } = await supabase.auth.admin.updateUserById(existing.auth_user_id, {
          ban_duration: existing.is_active ? 'none' : '876000h'
        });
        if (rollbackErr) {
          console.error('[settings/users PATCH] Could not roll back Supabase Auth ban:', rollbackErr.message);
        }
      }
      throw error;
    }
    res.json({ user: data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/settings/users/:id (Admin permanently deletes an IT user from both it_users and Supabase Auth)
router.delete('/users/:id', async (req, res, next) => {
  try {
    if (req.itUser.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin users can delete IT staff accounts' });
    }
    const targetId = req.params.id;
    if (targetId === req.itUser.id) {
      return res.status(400).json({ error: 'You cannot delete your own currently logged-in Admin account' });
    }

    const supabase = getSupabaseAdmin();
    const { data: existing, error: fetchErr } = await supabase
      .from('it_users')
      .select('id, full_name, email, auth_user_id')
      .eq('id', targetId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) return res.status(404).json({ error: 'IT user not found' });

    // Delete from Supabase Auth first (by auth_user_id or matching email).
    let authIdToDelete = existing.auth_user_id;
    if (!authIdToDelete && existing.email) {
      const { data: listed, error: listErr } = await supabase.auth.admin.listUsers({ perPage: 1000 });
      if (listErr) throw listErr;
      const matched = listed?.users?.find(
        (u) => String(u.email || '').toLowerCase() === String(existing.email).toLowerCase()
      );
      if (matched) authIdToDelete = matched.id;
    }

    if (authIdToDelete) {
      const { error: authDelErr } = await supabase.auth.admin.deleteUser(authIdToDelete);
      if (authDelErr) {
        return res.status(502).json({
          error: `Could not delete the Supabase Auth account: ${authDelErr.message}`
        });
      }
    }

    const { error: delErr } = await supabase.from('it_users').delete().eq('id', targetId);
    if (delErr) {
      return res.status(500).json({
        error: `The Supabase Auth account was deleted, but the IT user profile could not be deleted: ${delErr.message}`
      });
    }

    res.json({
      deleted: true,
      id: targetId,
      full_name: existing.full_name,
      email: existing.email
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/settings/categories
router.get('/categories', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('issue_categories')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) throw error;
    res.json({ categories: data || [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/settings/categories
router.post('/categories', validate(categorySchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { code, label, sortOrder } = req.body;
    const { data, error } = await supabase
      .from('issue_categories')
      .insert({
        code: code.toLowerCase(),
        label,
        sort_order: sortOrder,
        is_active: true
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'Category code already exists' });
      }
      throw error;
    }
    res.status(201).json({ category: data });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/settings/categories/:id
router.patch('/categories/:id', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const isActive = Boolean(req.body.is_active);
    const { data, error } = await supabase
      .from('issue_categories')
      .update({ is_active: isActive })
      .eq('id', Number(req.params.id))
      .select('*')
      .single();
    if (error) throw error;
    res.json({ category: data });
  } catch (err) {
    next(err);
  }
});

// GET /api/settings/pending-deliveries
router.get('/pending-deliveries', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('pending_deliveries')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    res.json({ deliveries: data || [] });
  } catch (err) {
    next(err);
  }
});

// GET /api/settings/email-logs
router.get('/email-logs', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('email_log')
      .select('*')
      .order('sent_at', { ascending: false })
      .limit(30);
    if (error) throw error;
    res.json({ logs: data || [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/settings/test-email
router.post('/test-email', async (req, res, next) => {
  try {
    const to = req.body.to || req.itUser.email;
    const result = await sendEmail({
      type: 'status_update',
      to,
      subject: 'Symnax Analytics IT Portal — SMTP Test Email',
      html: `<p>SMTP configuration test succeeded at ${new Date().toISOString()}.</p>`
    });
    res.json({ result });
  } catch (err) {
    next(err);
  }
});

export default router;
