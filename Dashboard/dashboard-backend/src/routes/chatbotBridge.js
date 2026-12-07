import express from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import { apiKeyAuth } from '../middleware/apiKeyAuth.js';
import { validate } from '../middleware/errorHandler.js';
import { chatbotCreateTicketSchema } from '../validators/schemas.js';
import { normalizeCode, normalizePhone } from '../utils/normalize.js';

const router = express.Router();
router.use(apiKeyAuth);

// GET /api/chatbot/holders/check?employeeId=
router.get('/holders/check', async (req, res, next) => {
  try {
    const employeeId = normalizeCode(req.query.employeeId);
    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('laptop_holders')
      .select('username, employee_id')
      .eq('employee_id', employeeId)
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.json({ exists: false });

    res.json({ exists: true, name: data.username });
  } catch (err) {
    next(err);
  }
});

// GET /api/chatbot/holders/verify?employeeId=&serial=
router.get('/holders/verify', async (req, res, next) => {
  try {
    const employeeId = normalizeCode(req.query.employeeId);
    const serial = normalizeCode(req.query.serial);
    if (!employeeId || !serial) {
      return res.status(400).json({ error: 'employeeId and serial are required' });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('laptop_holders')
      .select('id, username, employee_id, laptop_serial_no, laptop_name, laptop_model')
      .eq('employee_id', employeeId)
      .eq('laptop_serial_no', serial)
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.json({ valid: false });

    res.json({ valid: true, holder: data });
  } catch (err) {
    next(err);
  }
});

// GET /api/chatbot/issues/pending?employeeId=&serial=
// Per 5-Minute Holding Window spec R9: returns every PENDING issue across ALL tickets for that employee + serial
router.get('/issues/pending', async (req, res, next) => {
  try {
    const employeeId = normalizeCode(req.query.employeeId);
    const serial = normalizeCode(req.query.serial);
    if (!employeeId || !serial) {
      return res.status(400).json({ error: 'employeeId and serial are required' });
    }

    const supabase = getSupabaseAdmin();
    const { data: tickets, error } = await supabase
      .from('tickets')
      .select(
        `
        id, ticket_number, priority, status, laptop_brand, laptop_model, created_at,
        ticket_issues (
          id, description, status, created_at,
          issue_categories ( code, label )
        )
      `
      )
      .eq('employee_id', employeeId)
      .eq('laptop_serial_no', serial)
      .order('created_at', { ascending: true });

    if (error) throw error;

    const grouped = (tickets || [])
      .map((t) => ({
        ticketId: t.id,
        ticketNumber: t.ticket_number,
        priority: t.priority,
        laptopBrand: t.laptop_brand,
        laptopModel: t.laptop_model,
        createdAt: t.created_at,
        issues: (t.ticket_issues || [])
          .filter((i) => i.status === 'pending')
          .map((i) => ({
            id: i.id,
            categoryCode: i.issue_categories?.code || 'other',
            categoryLabel: i.issue_categories?.label || 'Other',
            description: i.description,
            status: i.status
          }))
      }))
      .filter((t) => t.issues.length > 0);

    res.json({ tickets: grouped });
  } catch (err) {
    next(err);
  }
});

// POST /api/chatbot/tickets
// Used by chatbot-backend's 5-minute flush job (and idempotent retry worker)
router.post('/tickets', validate(chatbotCreateTicketSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const cleanEmployeeId = normalizeCode(req.body.employeeId);
    const cleanSerial = normalizeCode(req.body.serialNo);
    const cleanPhone = normalizePhone(req.body.phone);
    const { raisedByName, brand, model, priority, issues, idempotencyKey } = req.body;

    // 1. Idempotency check (prevents duplicate ticket on flush retry)
    const { data: existing } = await supabase
      .from('tickets')
      .select('id, ticket_number, status, created_at')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existing) {
      return res.status(200).json({ ticket: existing, deduplicated: true });
    }

    // 2. Verify holder owns serial
    const { data: holder, error: holderErr } = await supabase
      .from('laptop_holders')
      .select('id, username, laptop_name, laptop_model')
      .eq('employee_id', cleanEmployeeId)
      .eq('laptop_serial_no', cleanSerial)
      .maybeSingle();

    if (holderErr) throw holderErr;
    if (!holder) {
      return res.status(404).json({ error: 'Laptop holder verification failed' });
    }

    // 3. Map category codes -> IDs
    const { data: categories, error: catErr } = await supabase
      .from('issue_categories')
      .select('id, code');
    if (catErr) throw catErr;

    const categoryMap = new Map(categories.map((c) => [c.code.toLowerCase(), c.id]));

    // 4. Generate ticket number via Postgres function
    const { data: ticketNum, error: seqErr } = await supabase.rpc('next_ticket_number');
    if (seqErr) throw seqErr;

    // 5. Insert ticket
    const { data: createdTicket, error: insertTicketErr } = await supabase
      .from('tickets')
      .insert({
        ticket_number: ticketNum,
        holder_id: holder.id,
        employee_id: cleanEmployeeId,
        laptop_serial_no: cleanSerial,
        raised_by_name: raisedByName,
        contact_phone: cleanPhone,
        laptop_brand: brand || holder.laptop_name || null,
        laptop_model: model || holder.laptop_model || null,
        priority,
        status: 'pending',
        idempotency_key: idempotencyKey
      })
      .select('*')
      .single();

    if (insertTicketErr) throw insertTicketErr;

    // 6. Insert issues
    const issueRows = issues.map((iss) => ({
      ticket_id: createdTicket.id,
      category_id: categoryMap.get(iss.categoryCode.toLowerCase()) || categoryMap.get('other'),
      description: iss.description,
      status: 'pending'
    }));

    const { error: issuesErr } = await supabase.from('ticket_issues').insert(issueRows);
    if (issuesErr) throw issuesErr;

    // 7. Activity log
    await supabase.from('ticket_activity_log').insert({
      ticket_id: createdTicket.id,
      actor_type: 'customer',
      actor_name: raisedByName,
      action: `Ticket created via Chatbot (${issues.length} issue${issues.length > 1 ? 's' : ''})`,
      details: { idempotencyKey, priority }
    });

    res.status(201).json({ ticket: createdTicket, deduplicated: false });
  } catch (err) {
    next(err);
  }
});

// GET /api/chatbot/categories
router.get('/categories', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('issue_categories')
      .select('id, code, label, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    if (error) throw error;
    res.json({ categories: data || [] });
  } catch (err) {
    next(err);
  }
});

// GET /api/chatbot/contacts
router.get('/contacts', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('organization_settings')
      .select('company_name, contact_phone, support_email, website, working_hours, corporate_address, hq_address')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw error;

    res.json({
      contacts: data || {
        company_name: 'Symnax Analytics',
        contact_phone: '+91 9971902001',
        support_email: 'c.us@symnax.com',
        website: 'www.symnax.com',
        working_hours: 'Mon to Sat, 9:30 AM to 6:30 PM IST'
      }
    });
  } catch (err) {
    next(err);
  }
});

export default router;
