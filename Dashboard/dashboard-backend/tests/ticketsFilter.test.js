import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const mocks = vi.hoisted(() => ({
  getSupabaseAdmin: vi.fn()
}));

vi.mock('../src/config/supabase.js', () => ({
  getSupabaseAdmin: mocks.getSupabaseAdmin
}));

vi.mock('../src/middleware/supabaseAuth.js', () => ({
  supabaseAuth: (_req, _res, next) => next()
}));

import { env } from '../src/config/env.js';
import ticketsRouter from '../src/routes/tickets.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

const app = express();
app.use(express.json());
app.use('/api/tickets', ticketsRouter);
app.use(errorHandler);

const dayMs = 24 * 60 * 60 * 1000;
const supabase = { from: vi.fn() };

function makeTicket(id, status, resolvedAtValues) {
  return {
    id,
    ticket_number: `TKT-20261214-${String(id).padStart(4, '0')}`,
    raised_by_name: `Employee ${id}`,
    employee_id: `EMP${id}`,
    laptop_serial_no: `SERIAL${id}`,
    priority: 'low',
    status,
    created_at: new Date().toISOString(),
    ticket_issues: resolvedAtValues.map((resolvedAt, index) => ({
      id: id * 100 + index,
      description: 'Issue description',
      status: resolvedAt === null ? 'pending' : 'completed',
      resolved_at: resolvedAt,
      issue_categories: { code: 'charger', label: 'Charger' }
    }))
  };
}

function makeQuery(tickets) {
  let isCountQuery = false;
  let countStatus = 'all';
  const query = {
    select: vi.fn((_columns, options = {}) => {
      isCountQuery = options.head === true;
      return query;
    }),
    order: vi.fn(() => query),
    in: vi.fn(() => query),
    eq: vi.fn((_column, value) => {
      countStatus = value;
      return query;
    }),
    gt: vi.fn(() => query),
    or: vi.fn(() => query),
    then(resolve, reject) {
      const result = isCountQuery
        ? { count: countStatus === 'pending' ? 1 : countStatus === 'completed' ? 2 : 3 }
        : { data: tickets, error: null };
      return Promise.resolve(result).then(resolve, reject);
    }
  };
  return query;
}

describe('ticket reraise-expiry filter', () => {
  const originalWindowDays = env.reraiseWindowDays;

  beforeEach(() => {
    env.reraiseWindowDays = 7;
    vi.clearAllMocks();
  });

  afterEach(() => {
    env.reraiseWindowDays = originalWindowDays;
  });

  it('returns completed tickets with no resolved issue still inside the reraise window', async () => {
    const now = Date.now();
    const tickets = [
      makeTicket(1, 'completed', [new Date(now - 8 * dayMs).toISOString()]),
      makeTicket(2, 'completed', [new Date(now - 8 * dayMs).toISOString(), new Date(now - dayMs).toISOString()]),
      makeTicket(3, 'pending', [new Date(now - 8 * dayMs).toISOString(), null]),
      makeTicket(4, 'completed', [null])
    ];
    supabase.from.mockImplementation(() => makeQuery(tickets));
    mocks.getSupabaseAdmin.mockReturnValue(supabase);

    const response = await request(app)
      .get('/api/tickets')
      .query({ statuses: 'reraise_expired' });

    expect(response.status).toBe(200);
    expect(response.body.tickets.map((ticket) => ticket.id)).toEqual([1]);
  });
});
