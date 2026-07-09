const express = require('express');
const request = require('supertest');

jest.mock('../../../shareds/codes-db', () => ({
  getAllTriggers: jest.fn(),
  getTriggerById: jest.fn(),
  createTrigger: jest.fn(),
  updateTrigger: jest.fn(),
}));

const codesDb = require('../../../shareds/codes-db');
const triggersRouter = require('../../routes/triggers');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api', triggersRouter);
  return app;
}

describe('smeta_a trigger routes', () => {
  let app;

  beforeEach(() => {
    app = createApp();
    jest.clearAllMocks();
  });

  it('returns trigger list', async () => {
    codesDb.getAllTriggers.mockResolvedValue([{ id: 1, trigger_code: '1.2.3' }]);

    const res = await request(app).get('/api/triggers');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
  });

  it('returns 400 for invalid trigger id', async () => {
    const res = await request(app).get('/api/triggers/not-a-number');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Неверный ID/);
  });

  it('returns 400 when creating trigger without code', async () => {
    const res = await request(app).post('/api/triggers').send({ mode: 'block' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Код триггера обязателен/);
  });

  it('toggles trigger state', async () => {
    codesDb.getTriggerById
      .mockResolvedValueOnce({ id: 5, is_active: 1 })
      .mockResolvedValueOnce({ id: 5, is_active: 0 });
    codesDb.updateTrigger.mockResolvedValue(true);

    const res = await request(app).post('/api/triggers/5/toggle');

    expect(res.status).toBe(200);
    expect(codesDb.updateTrigger).toHaveBeenCalledWith(5, { isActive: 0 });
    expect(res.body.success).toBe(true);
  });
});
