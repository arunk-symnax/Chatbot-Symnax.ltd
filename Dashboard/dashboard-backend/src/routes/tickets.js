import express from 'express';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { supabaseAuth } from '../middleware/supabaseAuth.js';
import { validate } from '../middleware/errorHandler.js';
import {
  updateIssueStatusSchema,
  ticketEmailSchema,
  bulkTicketStatusSchema,
  bulkDeleteTicketsSchema
} from '../validators/schemas.js';
import { sendTicketStatusEmail } from '../services/emailService.js';
import { notifyTicketResolved } from '../services/ticketResolutionNotification.js';
import { priorityRank, getInitials, getLaptopBrandFilterKey } from '../utils/normalize.js';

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

// GET /api/tickets?status=all|pending|completed|reraised&statuses=&categories=&priorities=&brands=&q=&sort=&page=&limit=&ids=
router.get('/', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const idsParam = req.query.ids;
    const idsFilter =
      idsParam === undefined
        ? []
        : String(idsParam)
            .split(',')
            .map((id) => Number(id));
    if (
      idsParam !== undefined &&
      (idsFilter.length === 0 ||
        idsFilter.length > 200 ||
        idsFilter.some((id) => !Number.isInteger(id) || id <= 0))
    ) {
      return res.status(400).json({ error: 'ids must contain up to 200 positive integers' });
    }

    const statusParam = String(req.query.status || 'all').toLowerCase();
    const statusesFilter = String(req.query.statuses || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => ['pending', 'completed', 'reraise_expired'].includes(s));
    const regularStatusesFilter = statusesFilter.filter((status) =>
      ['pending', 'completed'].includes(status)
    );
    const includeExpiredReraiseFilter = statusesFilter.includes('reraise_expired');

    const categoriesFilter = String(req.query.categories || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const prioritiesFilter = String(req.query.priorities || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => ['low', 'medium', 'high'].includes(s));
    const brandsFilter = String(req.query.brands || '')
      .split(',')
      .map((brand) => brand.trim().toLowerCase())
      .filter(Boolean);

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

    if (idsFilter.length > 0) {
      query = query.in('id', idsFilter);
    } else if (regularStatusesFilter.length > 0 && !includeExpiredReraiseFilter) {
      query = query.in('status', regularStatusesFilter);
    } else if (statusesFilter.length === 0 && (statusParam === 'pending' || statusParam === 'completed')) {
      query = query.eq('status', statusParam);
    }

    if (idsFilter.length === 0 && statusParam === 'reraised') {
      query = query.gt('reraise_count', 0);
    }

    if (idsFilter.length === 0 && prioritiesFilter.length > 0) {
      query = query.in('priority', prioritiesFilter);
    }

    if (idsFilter.length === 0 && q) {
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
        reraise_count: t.reraise_count || 0,
        last_reraised_at: t.last_reraised_at || null,
        last_reraise_reason: t.last_reraise_reason || null,
        issues,
        categories: issues.map((i) => i.category_label)
      };
    });

    if (idsFilter.length === 0 && statusesFilter.length > 0) {
      const now = Date.now();
      const windowMs = env.reraiseWindowDays * 24 * 60 * 60 * 1000;
      formatted = formatted.filter((ticket) => {
        const statusMatches = regularStatusesFilter.includes(ticket.status);
        const completedIssues = ticket.issues.filter((issue) => issue.status === 'completed');
        const hasEligibleIssue = completedIssues.some((issue) => {
          const resolvedAt = issue.resolved_at ? new Date(issue.resolved_at).getTime() : NaN;
          return Number.isFinite(resolvedAt) && now - resolvedAt <= windowMs;
        });
        const hasResolvedIssue = completedIssues.some((issue) =>
          issue.resolved_at && Number.isFinite(new Date(issue.resolved_at).getTime())
        );
        const reraiseWindowExpired =
          ticket.status === 'completed' && hasResolvedIssue && !hasEligibleIssue;

        return statusMatches || (includeExpiredReraiseFilter && reraiseWindowExpired);
      });
    }

    // Multi-select category filter (ticket matches if it contains ANY selected category)
    if (idsFilter.length === 0 && categoriesFilter.length > 0) {
      formatted = formatted.filter((t) =>
        t.issues.some((i) => categoriesFilter.includes(String(i.category_code || '').toLowerCase()))
      );
    }

    if (idsFilter.length === 0 && brandsFilter.length > 0) {
      formatted = formatted.filter((ticket) => {
        return brandsFilter.includes(getLaptopBrandFilterKey(ticket.laptop_brand));
      });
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

// POST /api/tickets/bulk/status
router.post('/bulk/status', validate(bulkTicketStatusSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { ticketIds, categoryCodes, status } = req.body;
    const normalizedCodes = categoryCodes.map((code) => code.toLowerCase());
    const { data: categoryRows, error: categoryError } = await supabase
      .from('issue_categories')
      .select('id, code, label')
      .in('code', normalizedCodes);

    if (categoryError) throw categoryError;
    const foundCodes = new Set((categoryRows || []).map((category) => category.code.toLowerCase()));
    const missingCodes = normalizedCodes.filter((code) => !foundCodes.has(code));
    if (missingCodes.length > 0) {
      return res.status(400).json({
        error: `Unknown issue categories: ${missingCodes.join(', ')}`
      });
    }

    const categoryIds = categoryRows.map((category) => category.id);
    const { data: parentTickets, error: ticketsError } = await supabase
      .from('tickets')
      .select('id')
      .in('id', ticketIds);
    if (ticketsError) throw ticketsError;

    const ticketsById = new Map((parentTickets || []).map((ticket) => [ticket.id, ticket]));
    const result = {
      updatedIssues: 0,
      updatedTickets: 0,
      skippedTickets: 0,
      failedTickets: 0,
      failedTicketIds: [],
      emailFailures: []
    };

    for (const ticketId of ticketIds) {
      const parentTicket = ticketsById.get(ticketId);
      if (!parentTicket) {
        result.failedTickets += 1;
        result.failedTicketIds.push(ticketId);
        continue;
      }

      try {
        const { data: issues, error: issuesError } = await supabase
          .from('ticket_issues')
          .select('id, issue_categories ( code, label )')
          .eq('ticket_id', ticketId)
          .in('category_id', categoryIds);
        if (issuesError) throw issuesError;

        if (!issues?.length) {
          result.skippedTickets += 1;
          continue;
        }

        const resolvedAt = status === 'completed' ? new Date().toISOString() : null;
        const { data: updatedIssues, error: updateError } = await supabase
          .from('ticket_issues')
          .update({
            status,
            resolved_at: resolvedAt,
            resolved_by: status === 'completed' ? req.itUser.id : null
          })
          .eq('ticket_id', ticketId)
          .in('id', issues.map((issue) => issue.id))
          .select('id');
        if (updateError) throw updateError;

        if (!updatedIssues?.length) {
          result.skippedTickets += 1;
          continue;
        }

        const affectedCategories = [
          ...new Set(issues.map((issue) => issue.issue_categories?.label || 'Other'))
        ];
        const { error: activityError } = await supabase.from('ticket_activity_log').insert({
          ticket_id: ticketId,
          actor_type: 'it_user',
          actor_name: req.itUser.full_name,
          action: `Bulk marked "${affectedCategories.join(', ')}" as ${status}`,
          details: {
            categoryCodes: normalizedCodes,
            issueIds: updatedIssues.map((issue) => issue.id),
            status
          }
        });
        if (activityError) throw activityError;

        result.updatedIssues += updatedIssues.length;
        result.updatedTickets += 1;

        if (status === 'completed') {
          try {
            const emailResult = await notifyTicketResolved(supabase, ticketId);
            if (!emailResult.sent && !emailResult.skipped) {
              result.emailFailures.push({ ticketId, reason: emailResult.reason });
            }
          } catch (emailError) {
            console.error(`[bulk ticket status] Resolution email failed for ticket ${ticketId}:`, emailError);
            result.emailFailures.push({ ticketId, reason: emailError.message });
          }
        }
      } catch (ticketError) {
        console.error(`[bulk ticket status] Failed to update ticket ${ticketId}:`, ticketError);
        result.failedTickets += 1;
        result.failedTicketIds.push(ticketId);
      }
    }

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/tickets/bulk
router.delete('/bulk', validate(bulkDeleteTicketsSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data: deletedTickets, error } = await supabase
      .from('tickets')
      .delete()
      .in('id', req.body.ticketIds)
      .select('id, ticket_number');

    if (error) throw error;

    const ticketNumbers = (deletedTickets || []).map((ticket) => ticket.ticket_number);
    console.info(
      `[Bulk ticket delete] ${req.itUser.full_name} deleted ${ticketNumbers.length} ticket(s): ${ticketNumbers.join(', ')}`
    );
    res.json({ deleted: ticketNumbers.length, deletedTicketIds: (deletedTickets || []).map((ticket) => ticket.id) });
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

    const { data: reraises, error: reraisesError } = await supabase
      .from('ticket_reraises')
      .select('id, reason, issue_ids, issue_labels, created_at')
      .eq('ticket_id', id)
      .order('created_at', { ascending: false });

    if (reraisesError) throw reraisesError;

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
        categories: issues.map((i) => i.category_label),
        reraise_count: ticket.reraise_count || 0,
        last_reraised_at: ticket.last_reraised_at || null,
        reraises: (reraises || []).map((reraise) => ({
          id: reraise.id,
          reason: reraise.reason,
          issueIds: reraise.issue_ids,
          issues: reraise.issue_labels || [],
          createdAt: reraise.created_at
        }))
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

    let resolutionEmail = null;
    if (refreshedTicket.status === 'completed') {
      try {
        resolutionEmail = await notifyTicketResolved(supabase, ticketId);
      } catch (emailErr) {
        console.error(`[ticket status] Resolution email failed for ${refreshedTicket.ticket_number}:`, emailErr);
        resolutionEmail = { sent: false, reason: emailErr.message };
      }
    }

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
      },
      resolutionEmail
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
