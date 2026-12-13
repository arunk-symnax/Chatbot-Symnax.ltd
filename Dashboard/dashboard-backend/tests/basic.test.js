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
