import express from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import { supabaseAuth } from '../middleware/supabaseAuth.js';
import { validate } from '../middleware/errorHandler.js';
import { updateIssueStatusSchema, ticketEmailSchema } from '../validators/schemas.js';
import { sendTicketStatusEmail } from '../services/emailService.js';
import { priorityRank, getInitials } from '../utils/normalize.js';

const router = express.Router();
router.use(supabaseAuth);

// GET /api/tickets/counts
router.get('/counts', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const [{ count: pending }, { count: completed }] = await Promise.all([
      supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'completed')
    ]);
    res.json({
      all: (pending || 0) + (completed || 0),
      pending: pending || 0,
      completed: completed || 0
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tickets?status=all|pending|completed&statuses=&categories=&priorities=&q=&sort=&page=&limit=
router.get('/', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const statusParam = String(req.query.status || 'all').toLowerCase();
    const statusesFilter = String(req.query.statuses || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s === 'pending' || s === 'completed');

    const categoriesFilter = String(req.query.categories || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const prioritiesFilter = String(req.query.priorities || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => ['low', 'medium', 'high'].includes(s));

    const q = String(req.query.q || '').trim();
    const sort = String(req.query.sort || 'newest').toLowerCase();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 10)));

    let query = supabase
      .from('tickets')
      .select(
        `
        *,
        laptop_holders ( id, username, email, laptop_name, laptop_model ),
        ticket_issues (
          id, description, status, created_at, resolved_at, resolved_by,
          issue_categories ( id, code, label )
        )
      `
      )
      .order('created_at', { ascending: sort === 'oldest' });

    if (statusesFilter.length > 0) {
      query = query.in('status', statusesFilter);
    } else if (statusParam === 'pending' || statusParam === 'completed') {
      query = query.eq('status', statusParam);
    }

    if (prioritiesFilter.length > 0) {
      query = query.in('priority', prioritiesFilter);
    }

    if (q) {
      const safe = q.replace(/[%_,]/g, '');
      query = query.or(
        `employee_id.ilike.%${safe}%,raised_by_name.ilike.%${safe}%,laptop_serial_no.ilike.%${safe}%,ticket_number.ilike.%${safe}%`
      );
    }

    const { data: rawTickets, error } = await query;
    if (error) throw error;

    let formatted = (rawTickets || []).map((t) => {
      const issues = (t.ticket_issues || []).map((iss) => ({
        id: iss.id,
        description: iss.description,
        status: iss.status,
        created_at: iss.created_at,
        resolved_at: iss.resolved_at,
        category_id: iss.issue_categories?.id,
        category_code: iss.issue_categories?.code,
        category_label: iss.issue_categories?.label || 'Other'
      }));

      return {
        id: t.id,
        ticket_number: t.ticket_number,
        holder_id: t.holder_id,
        employee_id: t.employee_id,
        laptop_serial_no: t.laptop_serial_no,
        raised_by_name: t.raised_by_name,
        initials: getInitials(t.raised_by_name),
        holder_email: t.laptop_holders?.email || null,
        contact_phone: t.contact_phone,
        laptop_brand: t.laptop_brand || t.laptop_holders?.laptop_name || '',
        laptop_model: t.laptop_model || t.laptop_holders?.laptop_model || '',
        priority: t.priority,
        status: t.status,
        created_at: t.created_at,
        updated_at: t.updated_at,
        completed_at: t.completed_at,
        issues,
        categories: issues.map((i) => i.category_label)
      };
    });

    // Multi-select category filter (ticket matches if it contains ANY selected category)
    if (categoriesFilter.length > 0) {
      formatted = formatted.filter((t) =>
        t.issues.some((i) => categoriesFilter.includes(String(i.category_code || '').toLowerCase()))
      );
    }

    if (sort === 'priority_desc') {
      formatted.sort(
        (a, b) =>
          priorityRank(b.priority) - priorityRank(a.priority) ||
          new Date(b.created_at) - new Date(a.created_at)
      );
    }

    const filteredCount = formatted.length;
    const start = (page - 1) * limit;
    const paged = formatted.slice(start, start + limit);

    const [{ count: pendingCount }, { count: completedCount }] = await Promise.all([
      supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'completed')
    ]);

    res.json({
      tickets: paged,
      filteredCount,
      total: filteredCount,
      counts: {
        all: (pendingCount || 0) + (completedCount || 0),
        pending: pendingCount || 0,
        completed: completedCount || 0
      },
      page,
      limit
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tickets/:id
router.get('/:id', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const id = Number(req.params.id);

    const { data: ticket, error } = await supabase
      .from('tickets')
      .select(
        `
        *,
        laptop_holders ( id, username, email, laptop_name, laptop_model ),
        ticket_issues (
          id, description, status, created_at, resolved_at, resolved_by,
          issue_categories ( id, code, label )
        )
      `
      )
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

    const { data: activity } = await supabase
      .from('ticket_activity_log')
      .select('*')
      .eq('ticket_id', id)
      .order('created_at', { ascending: false });

    const issues = (ticket.ticket_issues || []).map((iss) => ({
      id: iss.id,
      description: iss.description,
      status: iss.status,
      created_at: iss.created_at,
      resolved_at: iss.resolved_at,
      category_id: iss.issue_categories?.id,
      category_code: iss.issue_categories?.code,
      category_label: iss.issue_categories?.label || 'Other'
    }));

    res.json({
      ticket: {
        ...ticket,
        initials: getInitials(ticket.raised_by_name),
        holder_email: ticket.laptop_holders?.email || null,
        issues,
        categories: issues.map((i) => i.category_label)
      },
      activity: activity || []
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tickets/:id/issues/:issueId
router.patch('/:id/issues/:issueId', validate(updateIssueStatusSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const ticketId = Number(req.params.id);
    const issueId = Number(req.params.issueId);
    const { status } = req.body;

    const updatePayload = {
      status,
      resolved_at: status === 'completed' ? new Date().toISOString() : null,
      resolved_by: status === 'completed' ? req.itUser.id : null
    };

    const { data: updatedIssue, error: issueErr } = await supabase
      .from('ticket_issues')
      .update(updatePayload)
      .eq('id', issueId)
      .eq('ticket_id', ticketId)
      .select('*, issue_categories(label)')
      .maybeSingle();

    if (issueErr) throw issueErr;
    if (!updatedIssue) return res.status(404).json({ error: 'Issue not found on ticket' });

    await supabase.from('ticket_activity_log').insert({
      ticket_id: ticketId,
      actor_type: 'it_user',
      actor_name: req.itUser.full_name,
      action: `Marked "${updatedIssue.issue_categories?.label || 'Issue'}" as ${status}`,
      details: { issueId, status }
    });

    const { data: refreshedTicket, error: ticketErr } = await supabase
      .from('tickets')
      .select(
        `
        *,
        laptop_holders ( id, username, email, laptop_name, laptop_model ),
        ticket_issues (
          id, description, status, created_at, resolved_at, resolved_by,
          issue_categories ( id, code, label )
        )
      `
      )
      .eq('id', ticketId)
      .single();

    if (ticketErr) throw ticketErr;

    res.json({
      ticket: {
        ...refreshedTicket,
        initials: getInitials(refreshedTicket.raised_by_name),
        holder_email: refreshedTicket.laptop_holders?.email || null,
        issues: (refreshedTicket.ticket_issues || []).map((iss) => ({
          id: iss.id,
          description: iss.description,
          status: iss.status,
          created_at: iss.created_at,
          resolved_at: iss.resolved_at,
          category_id: iss.issue_categories?.id,
          category_code: iss.issue_categories?.code,
          category_label: iss.issue_categories?.label || 'Other'
        }))
      }
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/tickets/:id/email
router.post('/:id/email', validate(ticketEmailSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const ticketId = Number(req.params.id);
    const { template, customMessage } = req.body;

    if (template === 'custom' && (!customMessage || !customMessage.trim())) {
      return res.status(400).json({ error: 'Custom message is required for custom template' });
    }

    const { data: ticket, error } = await supabase
      .from('tickets')
      .select('*, laptop_holders ( email )')
      .eq('id', ticketId)
      .maybeSingle();

    if (error) throw error;
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

    const toEmail = ticket.laptop_holders?.email;
    if (!toEmail) {
      return res.status(400).json({ error: 'No email address found for this ticket holder' });
    }

    const emailResult = await sendTicketStatusEmail({
      ticket,
      toEmail,
      template,
      customMessage
    });

    await supabase.from('ticket_activity_log').insert({
      ticket_id: ticketId,
      actor_type: 'it_user',
      actor_name: req.itUser.full_name,
      action: `Sent "${template}" status email to ${toEmail}`,
      details: { template, sent: emailResult.sent }
    });

    res.json({ message: `Status email processed for ${toEmail}`, emailResult });
  } catch (err) {
    next(err);
  }
});

export default router;
