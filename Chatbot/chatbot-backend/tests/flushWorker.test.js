import { afterEach, describe, expect, it, vi } from 'vitest';

const { getSupabaseAdmin, createDashboardTicketWithRetry } = vi.hoisted(() => ({
  getSupabaseAdmin: vi.fn(),
  createDashboardTicketWithRetry: vi.fn()
}));

vi.mock('../src/config/env.js', () => ({
  env: {},
  isSupabaseConfigured: () => true
}));
vi.mock('../src/config/supabase.js', () => ({ getSupabaseAdmin }));
vi.mock('../src/services/dashboardClient.js', () => ({ createDashboardTicketWithRetry }));

import { runFlushCycle } from '../src/services/flushWorker.js';

function createSupabase(queueError = null) {
  const stagedTicket = {
    id: 'staged-1',
    reference_code: 'REF-1',
    employee_id: 'EMP1001',
    serial_no: 'SERIAL-1',
    raised_by_name: 'Employee',
    priority: 'low',
    staged_issues: [{ category_code: 'battery', description: 'Battery issue' }]
  };
  const queuedRows = [];
  const sentUpdates = [];
  let pendingSelectCount = 0;

  const supabase = {
    from(table) {
      if (table === 'staged_tickets') {
        return {
          select: () => ({
            eq: () => ({
              lte: () => ({
                order: () => ({
                  limit: async () => ({ data: [stagedTicket], error: null })
                })
              })
            })
          }),
          update: (values) => ({
            eq: async () => {
              sentUpdates.push(values);
              return { error: null };
            }
          })
        };
      }

      return {
        select: () => {
          pendingSelectCount += 1;
          if (pendingSelectCount === 1) {
            return { eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) };
          }
          return {
            is: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null })
              })
            })
          };
        },
        upsert: async (row) => {
          queuedRows.push(row);
          return { error: queueError };
        }
      };
    }
  };

  return { supabase, queuedRows, sentUpdates };
}

describe('chatbot pending delivery flush worker', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    getSupabaseAdmin.mockReset();
    createDashboardTicketWithRetry.mockReset();
  });

  it('queues a failed dashboard delivery without email fields before marking staging sent', async () => {
    const state = createSupabase();
    getSupabaseAdmin.mockReturnValue(state.supabase);
    createDashboardTicketWithRetry.mockRejectedValue(new Error('Dashboard is offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await runFlushCycle();

    expect(state.queuedRows).toHaveLength(1);
    expect(state.queuedRows[0]).toMatchObject({
      idempotency_key: 'staged-1',
      staged_ticket_id: 'staged-1',
      attempts: 1,
      last_error: 'Dashboard is offline'
    });
    expect(state.queuedRows[0]).not.toHaveProperty('emailed');
    expect(state.sentUpdates).toEqual([{ sent: true, sent_at: expect.any(String) }]);
  });

  it('leaves the staged ticket unsent when Supabase cannot persist its pending delivery', async () => {
    const state = createSupabase({ message: 'permission denied' });
    getSupabaseAdmin.mockReturnValue(state.supabase);
    createDashboardTicketWithRetry.mockRejectedValue(new Error('Dashboard is offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await runFlushCycle();

    expect(state.queuedRows).toHaveLength(1);
    expect(state.sentUpdates).toHaveLength(0);
    expect(console.error).toHaveBeenCalledWith(
      '[FlushWorker cycle error]',
      'permission denied'
    );
  });
});
