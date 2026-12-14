import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: null,
  updateSession: vi.fn()
}));

vi.mock('../src/services/sessionStore.js', () => ({
  updateSession: mocks.updateSession
}));

import { processUserMessage } from '../src/flow/flowEngine.js';

describe('ticket reraise issue selection', () => {
  beforeEach(() => {
    mocks.session = {
      session_id: 'reraise-test',
      flow: 'reraise',
      step: 'reraise_select_issues',
      data: {
        reraiseTicket: {
          ticketNumber: 'TKT-20261213-0004',
          completedIssues: [{ id: 17, categoryLabel: 'Charger' }],
          pendingIssues: ['Trackpad'],
          selectedIssueIds: []
        }
      },
      retry_count: 0
    };
    mocks.updateSession.mockImplementation(async (_sessionId, patch) =>
      Object.assign(mocks.session, patch)
    );
  });

  it('blocks Done until an issue is selected and toggles selection on and off', async () => {
    const blocked = await processUserMessage(mocks.session, { buttonId: 'reraise_done' });
    expect(blocked.messages[0]).toMatch(/select at least one/i);
    expect(blocked.buttons.some((button) => button.id === 'reraise_done')).toBe(false);

    const selected = await processUserMessage(mocks.session, {
      buttonId: 'reraise_toggle:17'
    });
    expect(selected.buttons.find((button) => button.id === 'reraise_toggle:17').selected).toBe(true);
    expect(selected.buttons.some((button) => button.id === 'reraise_done')).toBe(true);

    const unselected = await processUserMessage(mocks.session, {
      buttonId: 'reraise_toggle:17'
    });
    expect(unselected.buttons.find((button) => button.id === 'reraise_toggle:17').selected).toBe(false);
    expect(unselected.buttons.some((button) => button.id === 'reraise_done')).toBe(false);
  });
});
