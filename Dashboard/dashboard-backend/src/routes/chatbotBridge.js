import express from 'express';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { apiKeyAuth } from '../middleware/apiKeyAuth.js';
import { validate } from '../middleware/errorHandler.js';
import {
  chatbotCreateTicketSchema,
  chatbotTicketLookupSchema,
  chatbotTicketReraiseSchema
} from '../validators/schemas.js';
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

// GET /api/chatbot/tickets/lookup?employeeId=&serial=&ticketNumber=
router.get('/tickets/lookup', async (req, res, next) => {
  try {
    const parsed = chatbotTicketLookupSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message
        }))
      });
    }

    const { ticketNumber } = parsed.data;
    const employeeId = normalizeCode(parsed.data.employeeId);
    const serial = normalizeCode(parsed.data.serial);
    const supabase = getSupabaseAdmin();
    const { data: ticket, error } = await supabase
      .from('tickets')
      .select(`
        id, ticket_number, employee_id, laptop_serial_no, raised_by_name,
        priority, status, created_at, completed_at,
        ticket_issues (
          id, status, resolved_at, issue_categories ( code, label )
        )
      `)
      .eq('ticket_number', ticketNumber)
      .eq('employee_id', employeeId)
      .eq('laptop_serial_no', serial)
      .maybeSingle();

    if (error) throw error;
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

    const now = Date.now();
    const windowMs = env.reraiseWindowDays * 24 * 60 * 60 * 1000;
    const issues = (ticket.ticket_issues || []).map((issue) => {
      const resolvedAt = issue.resolved_at || null;
      const resolvedAtMs = resolvedAt ? new Date(resolvedAt).getTime() : NaN;
      return {
        id: issue.id,
        categoryCode: issue.issue_categories?.code || 'other',
        categoryLabel: issue.issue_categories?.label || 'Other',
        status: issue.status,
        resolvedAt,
        reraiseEligible:
          issue.status === 'completed' &&
          Number.isFinite(resolvedAtMs) &&
          now - resolvedAtMs <= windowMs
      };
    });
    const resolvedAtTimes = issues
      .filter((issue) => issue.status === 'completed' && issue.resolvedAt)
      .map((issue) => new Date(issue.resolvedAt).getTime())
      .filter(Number.isFinite);
    const latestResolvedAt = resolvedAtTimes.length ? Math.max(...resolvedAtTimes) : null;

    res.json({
      ticket: {
        id: ticket.id,
        ticketNumber: ticket.ticket_number,
        employeeId: ticket.employee_id,
        serial: ticket.laptop_serial_no,
        raisedByName: ticket.raised_by_name,
        priority: ticket.priority,
        status: ticket.status,
        createdAt: ticket.created_at,
        completedAt: ticket.completed_at,
        reraiseEligible: issues.some((issue) => issue.reraiseEligible),
        reraiseDeadline:
          latestResolvedAt === null
            ? null
            : new Date(latestResolvedAt + windowMs).toISOString(),
        reraiseWindowDays: env.reraiseWindowDays
      },
      issues
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/chatbot/tickets/reraise
router.post('/tickets/reraise', async (req, res, next) => {
  try {
    const parsed = chatbotTicketReraiseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message
        }))
      });
    }

    const supabase = getSupabaseAdmin();
    const { ticketNumber, issueIds, reason } = parsed.data;
    const employeeId = normalizeCode(parsed.data.employeeId);
    const serial = normalizeCode(parsed.data.serial);
    const { data: ticket, error: ticketError } = await supabase
      .from('tickets')
      .select(`
        id,
        ticket_issues ( id, status, resolved_at, issue_categories ( label ) )
      `)
      .eq('ticket_number', ticketNumber)
      .eq('employee_id', employeeId)
      .eq('laptop_serial_no', serial)
      .maybeSingle();

    if (ticketError) throw ticketError;
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

    const selectedIds = new Set(issueIds.map(String));
    const cutoff = Date.now() - env.reraiseWindowDays * 24 * 60 * 60 * 1000;
    const expiredIssueLabels = (ticket.ticket_issues || [])
      .filter((issue) => {
        if (!selectedIds.has(String(issue.id)) || issue.status !== 'completed') return false;
        const resolvedAt = issue.resolved_at ? new Date(issue.resolved_at).getTime() : NaN;
        return !Number.isFinite(resolvedAt) || resolvedAt < cutoff;
      })
      .map((issue) => issue.issue_categories?.label || 'Other');

    if (expiredIssueLabels.length > 0) {
      return res.status(409).json({
        error: `Reraise period has ended for: ${expiredIssueLabels.join(', ')}`
      });
    }

    const { data, error } = await supabase.rpc('reraise_ticket_issues', {
      p_ticket_number: ticketNumber,
      p_employee_id: employeeId,
      p_serial: serial,
      p_issue_ids: issueIds,
      p_reason: reason,
      p_window_days: env.reraiseWindowDays
    });

    if (error) throw error;
    if (data?.outcome === 'not_found') {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    if (data?.outcome === 'issues_not_completed') {
      return res.status(400).json({ error: 'Selected issues must be completed to re-raise' });
    }
    if (data?.outcome === 'reraise_window_ended') {
      const issueNames = (data.expiredIssues || [])
        .map((issue) => issue.categoryLabel || issue)
        .join(', ');
      return res.status(409).json({
        error: `Reraise period has ended for: ${issueNames || 'selected issue'}`
      });
    }
    if (data?.outcome !== 'success') {
      return res.status(400).json({ error: 'Selected issues are invalid for this ticket' });
    }

    res.json(data);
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
