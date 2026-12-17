import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/server.js';
import { getInitialGreeting } from '../src/flow/flowEngine.js';
import { formatRemaining, normalizeCode } from '../src/services/stagingService.js';

describe('chatbot-backend unit & flow checks', () => {
  it('greets with the four support options', async () => {
    const greeting = await getInitialGreeting();
    expect(greeting.buttons).toHaveLength(4);
    expect(greeting.buttons.map((b) => b.label)).toEqual([
      'Get details',
      'Create new issue',
      'Add in the existing issue',
      'Ticket reraise'
    ]);
  });

  it('normalizes codes and formats remaining time', () => {
    expect(normalizeCode(' dl5420x9a1 ')).toBe('DL5420X9A1');
    expect(formatRemaining(110)).toBe('1 minute 50 seconds');
    expect(formatRemaining(45)).toBe('45 seconds');
  });

  it('responds ok on GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.service).toBe('chatbot-backend');
    expect(res.body.status).toBe('ok');
  });

  it('does not expose the manual flush route', async () => {
    const res = await request(app).post('/api/chat/flush-now');
    expect(res.status).toBe(404);
  });

  it('creates a chat session and returns 4 menu buttons', async () => {
    const res = await request(app).post('/api/chat/session').send({});
    expect(res.status).toBe(200);
    expect(res.body.sessionId).toBeTruthy();
    expect(res.body.reply.buttons).toHaveLength(4);
  });
});
