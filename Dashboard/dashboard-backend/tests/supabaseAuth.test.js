import { afterEach, describe, expect, it, vi } from 'vitest';

const { getSupabaseAdmin } = vi.hoisted(() => ({
  getSupabaseAdmin: vi.fn()
}));

vi.mock('../src/config/supabase.js', () => ({ getSupabaseAdmin }));

import { supabaseAuth } from '../src/middleware/supabaseAuth.js';

describe('Supabase authentication middleware', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['agent', null, 'agent'],
    ['admin', { it_user_id: 'it-user-id' }, 'admin']
  ])('uses the admins table membership for the effective role', async (storedRole, membership, effectiveRole) => {
    const profile = {
      id: 'it-user-id',
      auth_user_id: 'auth-user-id',
      email: 'it@example.com',
      is_active: true,
      role: storedRole
    };
    const makeQuery = (result) => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: result, error: null })
    });
    const supabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'auth-user-id', email: 'it@example.com' } },
          error: null
        })
      },
      from: vi.fn((table) => makeQuery(table === 'admins' ? membership : profile))
    };
    getSupabaseAdmin.mockReturnValue(supabase);

    const req = { header: vi.fn().mockReturnValue('Bearer valid-token') };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    };
    const next = vi.fn();

    await supabaseAuth(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(req.itUser.role).toBe(effectiveRole);
    expect(supabase.from).toHaveBeenCalledWith('admins');
  });

  it('returns a diagnostic service error when the IT profile cannot be queried', async () => {
    const databaseError = {
      code: '42501',
      message: 'permission denied for table it_users',
      details: null,
      hint: 'Grant permissions to service_role'
    };
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: databaseError })
    };
    getSupabaseAdmin.mockReturnValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'auth-user-id', email: 'it@example.com' } },
          error: null
        })
      },
      from: vi.fn().mockReturnValue(query)
    });

    const req = { header: vi.fn().mockReturnValue('Bearer valid-token') };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    };
    const next = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await supabaseAuth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.stringContaining('service-role permissions')
    });
    expect(console.error).toHaveBeenCalledWith(
      '[dashboard-backend auth] IT user profile lookup failed',
      expect.objectContaining({ code: '42501' })
    );
    expect(next).not.toHaveBeenCalled();
  });
});
