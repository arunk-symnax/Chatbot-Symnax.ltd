import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/server.js';
import {
  normalizeCode,
  normalizePhone,
  priorityRank,
  getInitials,
  getLaptopBrandFilterKey
} from '../src/utils/normalize.js';
import { attachLatestHolderEmailStatus } from '../src/utils/holderEmailStatus.js';

describe('dashboard-backend unit & health checks', () => {
  it('normalizes serials and employee IDs to trimmed uppercase', () => {
    expect(normalizeCode('  emp1042 ')).toBe('EMP1042');
    expect(normalizeCode('dl5420x9a1')).toBe('DL5420X9A1');
  });

  it('normalizes Indian 10-digit phone numbers to +91 format', () => {
    expect(normalizePhone('9876543210')).toBe('+919876543210');
    expect(normalizePhone('+919876543210')).toBe('+919876543210');
    expect(normalizePhone('')).toBeNull();
  });

  it('ranks priorities correctly', () => {
    expect(priorityRank('high')).toBeGreaterThan(priorityRank('medium'));
    expect(priorityRank('medium')).toBeGreaterThan(priorityRank('low'));
  });

  it('extracts initials cleanly', () => {
    expect(getInitials('Rahul Sharma')).toBe('RS');
    expect(getInitials('Mariam')).toBe('MA');
  });

  it('maps laptop models to brand filters and groups unrecognized brands as Other', () => {
    expect(getLaptopBrandFilterKey('Dell Latitude')).toBe('dell');
    expect(getLaptopBrandFilterKey('Apple MacBook')).toBe('apple');
    expect(getLaptopBrandFilterKey('Unknown Brand')).toBe('other');
  });

  it('attaches the latest holder email outcome and leaves holders without attempts unmarked', () => {
    const holders = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const emailLogs = [
      { id: 1, holder_id: 1, success: false, sent_at: '2026-12-13T10:00:00Z' },
      { id: 2, holder_id: 1, success: true, sent_at: '2026-12-13T10:01:00Z' },
      { id: 3, holder_id: 2, success: false, sent_at: '2026-12-13T10:02:00Z' }
    ];

    expect(attachLatestHolderEmailStatus(holders, emailLogs)).toEqual([
      { id: 1, laptop_email_status: 'sent' },
      { id: 2, laptop_email_status: 'failed' },
      { id: 3, laptop_email_status: null }
    ]);
  });

  it('responds ok on GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.service).toBe('dashboard-backend');
    expect(res.body.status).toBe(res.body.databaseConnected ? 'ok' : 'degraded');
  });

  it('rejects chatbot bridge requests without valid x-api-key', async () => {
    const res = await request(app).get('/api/chatbot/categories');
    expect(res.status).toBe(401);
  });
});
