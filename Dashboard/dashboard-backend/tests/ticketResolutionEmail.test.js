import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
  getSupabaseAdmin: vi.fn()
}));

vi.mock('nodemailer', () => ({
  default: { createTransport: mocks.createTransport }
}));

vi.mock('../src/config/supabase.js', () => ({
  getSupabaseAdmin: mocks.getSupabaseAdmin
}));

import { env } from '../src/config/env.js';
import { sendTicketResolutionEmail } from '../src/services/emailService.js';

describe('ticket resolution email reraising details', () => {
  beforeEach(() => {
    env.smtp.mock = false;
    env.smtp.host = 'smtp.example.test';
    env.smtp.user = 'support@example.test';
    env.smtp.pass = 'test-password';
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    mocks.sendMail.mockResolvedValue({});
    mocks.getSupabaseAdmin.mockReturnValue({
      from: () => ({
        insert: vi.fn().mockResolvedValue({ error: null })
      })
    });
  });

  it('includes the reraised category, reraised date, renewed resolution, and new deadline', async () => {
    await sendTicketResolutionEmail({
      toEmail: 'employee@example.test',
      ticket: {
        id: 8,
        ticket_number: 'TKT-20261201-0001',
        raised_by_name: 'Employee',
        employee_id: 'EMP1042',
        laptop_serial_no: 'DL5420X9A1',
        created_at: '2026-12-01T04:00:00.000Z',
        ticket_issues: [
          {
            id: 17,
            status: 'completed',
            resolved_at: '2026-12-14T00:00:00.000Z',
            issue_categories: { label: 'Charger' }
          }
        ],
        ticket_reraises: [
          {
            created_at: '2026-12-13T12:00:00.000Z',
            issue_ids: [17]
          }
        ]
      }
    });

    const sentEmail = mocks.sendMail.mock.calls[0][0];
    expect(sentEmail.html).toContain('within 7 days of its resolution');
    expect(sentEmail.html).toContain('Charger');
    expect(sentEmail.html).toContain('Reraised on 13 Dec 2026');
    expect(sentEmail.html).toContain('Resolved again on 14 Dec 2026');
    expect(sentEmail.html).toContain('Reraise open until 21 Dec 2026');
  });
});
