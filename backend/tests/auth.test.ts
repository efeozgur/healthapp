import { jest } from '@jest/globals';
import request from 'supertest';

// Hoisted mocks — must be set BEFORE importing app modules.
jest.mock('../src/db/pool.js', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mocks = require('./mocks/pg.js');
  return { pool: mocks.poolMock, pingDatabase: () => Promise.resolve(true) };
});

jest.mock('../src/utils/cache.js', () => ({
  cacheGet: () => Promise.resolve(null),
  cacheSet: () => Promise.resolve(undefined),
  cacheDel: () => Promise.resolve(undefined),
}));

// Now safe to import the app
// eslint-disable-next-line @typescript-eslint/no-require-imports, import/first
const { createApp } = require('../src/app.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports, import/first
const mocks = require('./mocks/pg.js');

const app = createApp();

beforeEach(() => {
  mocks.resetState();
});

describe('POST /api/auth/register', () => {
  it('rejects weak password', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@a.com', password: 'short', displayName: 'A' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('errors.VALIDATION_ERROR');
  });

  it('rejects duplicate email', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@a.com', password: 'Sup3rSecret!', displayName: 'A' });
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@a.com', password: 'Sup3rSecret!', displayName: 'A2' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('auth.EMAIL_IN_USE');
  });

  it('registers a new user and seeds default categories', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@a.com', password: 'Sup3rSecret!', displayName: 'Alice' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe('a@a.com');
    // seedDefaultsForUser runs INSERT INTO categories 4 times
    expect(mocks.state.categories.length).toBeGreaterThanOrEqual(1);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@a.com', password: 'Sup3rSecret!', displayName: 'Alice' });
  });

  it('returns TR error for tr-accepting client with wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Accept-Language', 'tr')
      .send({ email: 'a@a.com', password: 'WrongP@ss1!' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('auth.INVALID_CREDENTIALS');
    expect(res.body.error.message).toBe('E-posta veya parola hatalı');
  });

  it('returns EN error for en-accepting client with wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Accept-Language', 'en')
      .send({ email: 'a@a.com', password: 'WrongP@ss1!' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('auth.INVALID_CREDENTIALS');
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  it('returns 200 + access token for valid creds', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@a.com', password: 'Sup3rSecret!' });
    if (res.status !== 200) console.error('LOGIN FAILED:', res.status, JSON.stringify(res.body));
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.headers['set-cookie']).toBeDefined();
  });
});

describe('Auth route returns localized 401 when no token', () => {
  it('TR locale', async () => {
    const res = await request(app).get('/api/auth/me').set('Accept-Language', 'tr');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Kimlik doğrulama gerekli');
  });
  it('EN locale', async () => {
    const res = await request(app).get('/api/auth/me').set('Accept-Language', 'en');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Authentication required');
  });
});
