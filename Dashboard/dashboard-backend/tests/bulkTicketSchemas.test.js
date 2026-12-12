import { describe, expect, it } from 'vitest';
import { bulkDeleteTicketsSchema, bulkTicketStatusSchema } from '../src/validators/schemas.js';

describe('bulk ticket request schemas', () => {
  it('accepts valid category-scoped status updates', () => {
    expect(
      bulkTicketStatusSchema.safeParse({
        ticketIds: [1, 2],
        categoryCodes: ['battery', 'screen'],
        status: 'completed'
      }).success
    ).toBe(true);
  });

  it('rejects empty categories, duplicate IDs, and requests over 200 tickets', () => {
    expect(
      bulkTicketStatusSchema.safeParse({
        ticketIds: [1],
        categoryCodes: [],
        status: 'pending'
      }).success
    ).toBe(false);
    expect(
      bulkTicketStatusSchema.safeParse({
        ticketIds: [1, 1],
        categoryCodes: ['battery'],
        status: 'pending'
      }).success
    ).toBe(false);
    expect(
      bulkDeleteTicketsSchema.safeParse({
        ticketIds: Array.from({ length: 201 }, (_, index) => index + 1)
      }).success
    ).toBe(false);
  });

  it('rejects duplicate category codes without regard to case', () => {
    expect(
      bulkTicketStatusSchema.safeParse({
        ticketIds: [1],
        categoryCodes: ['battery', 'Battery'],
        status: 'pending'
      }).success
    ).toBe(false);
  });
});
