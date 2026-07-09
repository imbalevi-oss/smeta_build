const express = require('express');
const request = require('supertest');

jest.mock('../../../shareds/users-db', () => ({
  authenticate: jest.fn(),
  getUserById: jest.fn(),
}));

const usersDb = require('../../../shareds/users-db');
const authRouter = require('../../routes/auth');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api', authRouter);
  return app;
}

describe('smeta auth routes', () => {
  let app;

  beforeEach(() => {
    app = createApp();
    jest.clearAllMocks();
  });

  it('returns 400 when login payload is incomplete', async () => {
    const res = await request(app).post('/api/login').send({ username: 'user' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(usersDb.authenticate).not.toHaveBeenCalled();
  });

  it('returns 401 when credentials are invalid', async () => {
    usersDb.authenticate.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/login')
      .send({ username: 'user', password: 'bad-pass' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns 200 and normalized user payload on successful login', async () => {
    usersDb.authenticate.mockResolvedValue({ id: 7, is_active: 1 });
    usersDb.getUserById.mockResolvedValue({
      id: 7,
      username: 'user7',
      fullname: '',
      role: null,
      institution: 'School #1',
      avatar: null,
    });

    const res = await request(app)
      .post('/api/login')
      .send({ username: 'user7', password: 'pass123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user).toEqual({
      id: 7,
      username: 'user7',
      fullname: 'user7',
      role: 'user',
      institution: 'School #1',
      avatar: 'default',
    });
  });

  it('returns 400 for invalid user id in GET /users/:id', async () => {
    const res = await request(app).get('/api/users/not-a-number');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
