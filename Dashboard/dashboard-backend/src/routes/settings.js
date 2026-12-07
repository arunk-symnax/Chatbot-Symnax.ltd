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

    if (insertErr) throw insertErr;
    res.status(201).json({ user: itUser });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/settings/users/:id
router.patch('/users/:id', validate(updateItUserSchema), async (req, res, next) => {
  try {
    if (req.itUser.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin users can modify IT staff accounts' });
    }
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('it_users')
      .update(req.body)
      .eq('id', req.params.id)
      .select('*')
      .single();
    if (error) throw error;
    res.json({ user: data });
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
