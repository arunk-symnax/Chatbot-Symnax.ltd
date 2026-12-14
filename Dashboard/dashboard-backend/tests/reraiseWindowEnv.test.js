import { describe, expect, it, vi } from 'vitest';

describe('reraise window environment configuration', () => {
  it('reads RERAISE_WINDOW_DAYS', async () => {
    const previousValue = process.env.RERAISE_WINDOW_DAYS;
    process.env.RERAISE_WINDOW_DAYS = '2';
    vi.resetModules();

    try {
      const { env } = await import('../src/config/env.js');
      expect(env.reraiseWindowDays).toBe(2);
    } finally {
      if (previousValue === undefined) delete process.env.RERAISE_WINDOW_DAYS;
      else process.env.RERAISE_WINDOW_DAYS = previousValue;
      vi.resetModules();
    }
  });
});
