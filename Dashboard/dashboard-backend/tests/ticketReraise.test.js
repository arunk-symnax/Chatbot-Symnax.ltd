import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const { getSupabaseAdmin } = vi.hoisted(() => ({
  getSupabaseAdmin: vi.fn()
}));

vi.mock('../src/config/supabase.js', () => ({ getSupabaseAdmin }));

import { env } from '../src/config/env.js';
import chatbotBridgeRouter from '../src/routes/chatbotBridge.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

const app = express();
app.use(express.json());
app.use('/api/chatbot', chatbotBridgeRouter);
app.use(errorHandler);

const supabase = {
  rpc: vi.fn(),
  from: vi.fn()
};

const apiKey = env.chatbotApiKey;
const reraiseBody = {
  ticketNumber: 'TKT-20261214-0001',
  employeeId: 'EMP1042',
  serial: 'DL5420X9A1',
  issueIds: [17, 18],
  reason: 'The same issue has returned'
};

const DAY_MS = 24 * 60 * 60 * 1000;

function makeIssue(id, label, resolvedAt, status = 'completed') {
  return {
    id,
    status,
    resolved_at: resolvedAt,
    issue_categories: { code: label.toLowerCase(), label }
  };
}

function makeTicketQuery(data) {
  const query = {};
  query.select = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.maybeSingle = vi.fn().mockResolvedValue({ data, error: null });
  return query;
}

function makeTicket(issues, createdAt = new Date(Date.now() - 30 * DAY_MS).toISOString()) {
  return {
    id: 11,
    ticket_number: reraiseBody.ticketNumber,
    employee_id: reraiseBody.employeeId,
    laptop_serial_no: reraiseBody.serial,
    created_at: createdAt,
    ticket_issues: issues
  };
}

describe('chatbot ticket re-raise API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSupabaseAdmin.mockReturnValue(supabase);
    supabase.from.mockReturnValue(
      makeTicketQuery(
        makeTicket([
          makeIssue(17, 'Charger', new Date(Date.now() - 3 * DAY_MS).toISOString()),
          makeIssue(18, 'Screen', new Date(Date.now() - 3 * DAY_MS).toISOString())
        ])
      )
    );
  });

  it('returns the atomic re-raise result and sends the expected RPC arguments', async () => {
    const rpcResult = {
      outcome: 'success',
      ticketNumber: reraiseBody.ticketNumber,
      reraiseCount: 2,
      reraisedAt: '2026-12-14T08:00:00Z',
      reraisedIssueCount: 2,
      reraisedIssues: [
        { id: 17, categoryCode: 'battery', categoryLabel: 'Battery' },
        { id: 18, categoryCode: 'screen', categoryLabel: 'Screen' }
      ]
    };
    supabase.rpc.mockResolvedValue({ data: rpcResult, error: null });

    const res = await request(app)
      .post('/api/chatbot/tickets/reraise')
      .set('x-api-key', apiKey)
      .send(reraiseBody);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(rpcResult);
    expect(supabase.rpc).toHaveBeenCalledWith('reraise_ticket_issues', {
      p_ticket_number: reraiseBody.ticketNumber,
      p_employee_id: 'EMP1042',
      p_serial: 'DL5420X9A1',
      p_issue_ids: [17, 18],
      p_reason: reraiseBody.reason,
      p_window_days: 7
    });
  });

  it('returns 400 when the RPC says selected issues are no longer completed', async () => {
    supabase.rpc.mockResolvedValue({
      data: { outcome: 'issues_not_completed' },
      error: null
    });

    const res = await request(app)
      .post('/api/chatbot/tickets/reraise')
      .set('x-api-key', apiKey)
      .send(reraiseBody);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/completed/i);
  });

  it('returns 404 when the ticket is not owned by the supplied employee and serial', async () => {
    supabase.from.mockReturnValue(makeTicketQuery(null));

    const res = await request(app)
      .post('/api/chatbot/tickets/reraise')
      .set('x-api-key', apiKey)
      .send(reraiseBody);

    expect(res.status).toBe(404);
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('rejects a short reason before calling the RPC', async () => {
    const res = await request(app)
      .post('/api/chatbot/tickets/reraise')
      .set('x-api-key', apiKey)
      .send({ ...reraiseBody, reason: 'nope' });

    expect(res.status).toBe(400);
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('requires an API key', async () => {
    const res = await request(app).post('/api/chatbot/tickets/reraise').send(reraiseBody);

    expect(res.status).toBe(401);
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });

  it('looks up owned ticket details with category labels and issue statuses', async () => {
    const query = {};
    query.select = vi.fn(() => query);
    query.eq = vi.fn(() => query);
    query.maybeSingle = vi.fn().mockResolvedValue({
      error: null,
      data: {
        id: 11,
        ticket_number: reraiseBody.ticketNumber,
        employee_id: 'EMP1042',
        laptop_serial_no: 'DL5420X9A1',
        raised_by_name: 'Rahul Sharma',
        priority: 'high',
        status: 'completed',
        created_at: '2026-12-13T10:00:00Z',
        completed_at: '2026-12-13T11:00:00Z',
        ticket_issues: [
          {
            id: 17,
            status: 'completed',
            resolved_at: new Date(Date.now() - 3 * DAY_MS).toISOString(),
            issue_categories: { code: 'battery', label: 'Battery' }
          }
        ]
      }
    });
    supabase.from.mockReturnValue(query);

    const res = await request(app)
      .get('/api/chatbot/tickets/lookup')
      .query({
        ticketNumber: reraiseBody.ticketNumber,
        employeeId: ' emp1042 ',
        serial: ' dl5420x9a1 '
      })
      .set('x-api-key', apiKey);

    expect(res.status).toBe(200);
    expect(res.body.issues).toEqual([
      {
        id: 17,
        categoryCode: 'battery',
        categoryLabel: 'Battery',
        status: 'completed',
        resolvedAt: expect.any(String),
        reraiseEligible: true
      }
    ]);
    expect(res.body.ticket.reraiseEligible).toBe(true);
    expect(res.body.ticket.reraiseWindowDays).toBe(7);
    expect(res.body.ticket.reraiseDeadline).toEqual(expect.any(String));
    expect(query.eq).toHaveBeenNthCalledWith(1, 'ticket_number', reraiseBody.ticketNumber);
    expect(query.eq).toHaveBeenNthCalledWith(2, 'employee_id', 'EMP1042');
    expect(query.eq).toHaveBeenNthCalledWith(3, 'laptop_serial_no', 'DL5420X9A1');
  });

  it('returns 404 when lookup ownership details do not match a ticket', async () => {
    const query = {};
    query.select = vi.fn(() => query);
    query.eq = vi.fn(() => query);
    query.maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    supabase.from.mockReturnValue(query);

    const res = await request(app)
      .get('/api/chatbot/tickets/lookup')
      .query({
        ticketNumber: reraiseBody.ticketNumber,
        employeeId: reraiseBody.employeeId,
        serial: reraiseBody.serial
      })
      .set('x-api-key', apiKey);

    expect(res.status).toBe(404);
  });

  it('accepts a resolution three days ago and one minute inside the deadline', async () => {
    const now = Date.now();
    for (const resolvedAt of [now - 3 * DAY_MS, now - 7 * DAY_MS + 60_000]) {
      supabase.from.mockReturnValue(
        makeTicketQuery(makeTicket([makeIssue(17, 'Charger', new Date(resolvedAt).toISOString())]))
      );
      supabase.rpc.mockResolvedValue({
        data: {
          outcome: 'success',
          ticketNumber: reraiseBody.ticketNumber,
          reraisedIssues: [{ id: 17, categoryLabel: 'Charger' }]
        },
        error: null
      });

      const res = await request(app)
        .post('/api/chatbot/tickets/reraise')
        .set('x-api-key', apiKey)
        .send({ ...reraiseBody, issueIds: [17] });
      expect(res.status).toBe(200);
    }
  });

  it('rejects issues just outside the deadline with 409', async () => {
    const resolvedAt = new Date(Date.now() - 7 * DAY_MS - 60_000).toISOString();
    supabase.from.mockReturnValue(
      makeTicketQuery(makeTicket([makeIssue(17, 'Charger', resolvedAt)]))
    );

    const res = await request(app)
      .post('/api/chatbot/tickets/reraise')
      .set('x-api-key', apiKey)
      .send({ ...reraiseBody, issueIds: [17] });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Reraise period has ended for: Charger');
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('maps a submit-time database window recheck to HTTP 409', async () => {
    supabase.rpc.mockResolvedValue({
      data: {
        outcome: 'reraise_window_ended',
        expiredIssues: [{ categoryLabel: 'Charger' }]
      },
      error: null
    });

    const res = await request(app)
      .post('/api/chatbot/tickets/reraise')
      .set('x-api-key', apiKey)
      .send({ ...reraiseBody, issueIds: [17] });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Reraise period has ended for: Charger');
    expect(supabase.rpc).toHaveBeenCalledWith(
      'reraise_ticket_issues',
      expect.objectContaining({ p_window_days: 7 })
    );
  });

  it('marks only recent completed issues eligible and rejects a selected old issue', async () => {
    const recentResolvedAt = new Date(Date.now() - 3 * DAY_MS).toISOString();
    const oldResolvedAt = new Date(Date.now() - 8 * DAY_MS).toISOString();
    const mixedTicket = makeTicket([
      makeIssue(17, 'Charger', oldResolvedAt),
      makeIssue(18, 'Screen', recentResolvedAt)
    ]);
    supabase.from.mockReturnValue(makeTicketQuery(mixedTicket));

    const lookup = await request(app)
      .get('/api/chatbot/tickets/lookup')
      .query({
        ticketNumber: reraiseBody.ticketNumber,
        employeeId: reraiseBody.employeeId,
        serial: reraiseBody.serial
      })
      .set('x-api-key', apiKey);

    expect(lookup.body.ticket.reraiseEligible).toBe(true);
    expect(lookup.body.issues.map((issue) => issue.reraiseEligible)).toEqual([false, true]);
    expect(new Date(lookup.body.ticket.reraiseDeadline).getTime()).toBe(
      new Date(recentResolvedAt).getTime() + 7 * DAY_MS
    );

    const res = await request(app)
      .post('/api/chatbot/tickets/reraise')
      .set('x-api-key', apiKey)
      .send({ ...reraiseBody, issueIds: [17] });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Reraise period has ended for: Charger');
  });

  it('uses the newly resolved timestamp after a previous reraise', async () => {
    const resolvedAgainAt = new Date(Date.now() - 60_000).toISOString();
    supabase.from.mockReturnValue(
      makeTicketQuery(
        makeTicket([makeIssue(17, 'Charger', resolvedAgainAt)], new Date(Date.now() - 30 * DAY_MS).toISOString())
      )
    );
    supabase.rpc.mockResolvedValue({
      data: {
        outcome: 'success',
        ticketNumber: reraiseBody.ticketNumber,
        reraisedIssues: [{ id: 17, categoryLabel: 'Charger' }]
      },
      error: null
    });

    const res = await request(app)
      .post('/api/chatbot/tickets/reraise')
      .set('x-api-key', apiKey)
      .send({ ...reraiseBody, issueIds: [17] });
    expect(res.status).toBe(200);
  });

  it('uses a configured two-day window', async () => {
    const configuredWindow = env.reraiseWindowDays;
    env.reraiseWindowDays = 2;
    try {
      const resolvedAt = new Date(Date.now() - 3 * DAY_MS).toISOString();
      supabase.from.mockReturnValue(
        makeTicketQuery(makeTicket([makeIssue(17, 'Charger', resolvedAt)]))
      );

      const res = await request(app)
        .get('/api/chatbot/tickets/lookup')
        .query({
          ticketNumber: reraiseBody.ticketNumber,
          employeeId: reraiseBody.employeeId,
          serial: reraiseBody.serial
        })
        .set('x-api-key', apiKey);

      expect(res.body.ticket.reraiseEligible).toBe(false);
      expect(res.body.ticket.reraiseWindowDays).toBe(2);
      expect(res.body.ticket.reraiseDeadline).toBe(
        new Date(new Date(resolvedAt).getTime() + 2 * DAY_MS).toISOString()
      );
    } finally {
      env.reraiseWindowDays = configuredWindow;
    }
  });
});
