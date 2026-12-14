import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: null,
  updateSession: vi.fn(),
  getTicketForReraise: vi.fn(),
  reraiseDashboardTicket: vi.fn(),
  findActiveStagedTicket: vi.fn(),
  getContacts: vi.fn()
}));

vi.mock('../src/services/sessionStore.js', () => ({
  updateSession: mocks.updateSession
}));

vi.mock('../src/services/dashboardClient.js', () => ({
  checkEmployee: vi.fn(),
  verifyHolder: vi.fn(),
  getPendingIssues: vi.fn(),
  getTicketForReraise: mocks.getTicketForReraise,
  reraiseDashboardTicket: mocks.reraiseDashboardTicket,
  getCategories: vi.fn(),
  getContacts: mocks.getContacts
}));

vi.mock('../src/services/stagingService.js', () => ({
  normalizeCode: (value) => String(value || '').trim().toUpperCase(),
  formatRemaining: () => '1 minute',
  createStagedTicket: vi.fn(),
  findActiveStagedTicket: mocks.findActiveStagedTicket,
  appendIssuesToStagedTicket: vi.fn()
}));

import { processUserMessage } from '../src/flow/flowEngine.js';

describe('ticket reraise time window chat flow', () => {
  beforeEach(() => {
    mocks.session = {
      session_id: 'reraise-window-test',
      flow: 'reraise',
      step: 'ask_reraise_ticket',
      data: {
        employeeId: 'EMP1042',
        serialNo: 'DL5420X9A1',
        raisedByName: 'Rahul Sharma'
      },
      retry_count: 0
    };
    mocks.updateSession.mockImplementation(async (_sessionId, patch) =>
      Object.assign(mocks.session, patch)
    );
    mocks.findActiveStagedTicket.mockResolvedValue(null);
    mocks.getContacts.mockResolvedValue({});
  });

  it('offers a new issue when the ticket is past its configured window and reuses verification', async () => {
    mocks.getTicketForReraise.mockResolvedValue({
      ticket: {
        ticketNumber: 'TKT-20261201-0001',
        reraiseEligible: false,
        reraiseWindowDays: 2
      },
      issues: [
        {
          id: 17,
          categoryLabel: 'Charger',
          status: 'completed',
          resolvedAt: '2026-12-01T08:00:00.000Z',
          reraiseEligible: false
        }
      ]
    });

    const expired = await processUserMessage(mocks.session, {
      text: ' tkt-20261201-0001 '
    });

    expect(expired.messages[0]).toBe(
      'The time period for reraising this ticket has ended. Tickets can only be reraised within 2 days of being resolved. Please create a new issue now.'
    );
    expect(expired.buttons.map((button) => button.id)).toEqual([
      'menu_create_new',
      'action_main_menu'
    ]);

    const createNew = await processUserMessage(mocks.session, {
      buttonId: 'menu_create_new'
    });
    expect(createNew.messages[0]).toBe('Is your name Rahul Sharma?');
    expect(mocks.session.flow).toBe('create_new');
    expect(mocks.session.step).toBe('confirm_name');
    expect(mocks.session.data.employeeId).toBe('EMP1042');
    expect(mocks.session.data.serialNo).toBe('DL5420X9A1');
  });

  it('shows only eligible issues and lists old resolutions in Kolkata date format', async () => {
    mocks.getTicketForReraise.mockResolvedValue({
      ticket: {
        ticketNumber: 'TKT-20261201-0002',
        reraiseEligible: true,
        reraiseWindowDays: 7
      },
      issues: [
        {
          id: 17,
          categoryLabel: 'Charger',
          status: 'completed',
          resolvedAt: '2026-12-01T08:00:00.000Z',
          reraiseEligible: false
        },
        {
          id: 18,
          categoryLabel: 'Trackpad',
          status: 'completed',
          resolvedAt: '2026-12-13T08:00:00.000Z',
          reraiseEligible: true
        },
        {
          id: 19,
          categoryLabel: 'Keyboard',
          status: 'pending',
          resolvedAt: null,
          reraiseEligible: false
        }
      ]
    });

    const reply = await processUserMessage(mocks.session, {
      text: 'TKT-20261201-0002'
    });

    expect(reply.buttons.map((button) => button.id)).toEqual([
      'reraise_toggle:18',
      'action_main_menu'
    ]);
    expect(reply.messages.join('\n')).toContain(
      'Too old to reraise: Charger (resolved 01 Dec 2026)'
    );
    expect(reply.messages.join('\n')).toContain('Still pending: Keyboard');
  });

  it('explains that a ticket with no completed issues has not been resolved', async () => {
    mocks.getTicketForReraise.mockResolvedValue({
      ticket: {
        ticketNumber: 'TKT-20261201-0003',
        reraiseEligible: false,
        reraiseWindowDays: 7
      },
      issues: [{ id: 17, categoryLabel: 'Charger', status: 'pending', reraiseEligible: false }]
    });

    const reply = await processUserMessage(mocks.session, {
      text: 'TKT-20261201-0003'
    });
    expect(reply.messages).toEqual([
      'This ticket has not been resolved yet, so it cannot be reraised.'
    ]);
    expect(reply.buttons.map((button) => button.id)).toEqual(['action_main_menu']);
  });

  it('offers the new-issue path when the submit-time window recheck expires', async () => {
    mocks.session.step = 'reraise_confirm';
    mocks.session.data.reraiseWindowDays = 2;
    mocks.session.data.reraiseTicket = {
      ticketNumber: 'TKT-20261201-0004',
      selectedIssueIds: [17]
    };
    mocks.session.data.reraiseReason = 'The fault returned';
    mocks.reraiseDashboardTicket.mockRejectedValue(
      Object.assign(new Error('Reraise period has ended for: Charger'), { statusCode: 409 })
    );

    const reply = await processUserMessage(mocks.session, { buttonId: 'reraise_submit' });
    expect(reply.messages[0]).toBe('Reraise period has ended for: Charger');
    expect(reply.buttons.map((button) => button.id)).toEqual([
      'menu_create_new',
      'action_main_menu'
    ]);
    expect(mocks.session.step).toBe('reraise_expired');
  });
});
