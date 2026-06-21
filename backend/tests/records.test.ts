import { jest } from '@jest/globals';
import request from 'supertest';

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

// eslint-disable-next-line @typescript-eslint/no-require-imports, import/first
const { createApp } = require('../src/app.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports, import/first
const mocks = require('./mocks/pg.js');

const app = createApp();

async function registerAndLogin(email: string, password: string, displayName: string): Promise<string> {
  await request(app).post('/api/auth/register').send({ email, password, displayName });
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.data.accessToken as string;
}

beforeEach(() => {
  mocks.resetState();
});

describe('records multi-user isolation', () => {
  it('Alice cannot see Bob records', async () => {
    const aliceToken = await registerAndLogin('alice@x.com', 'Sup3rSecret!', 'Alice');
    const bobToken = await registerAndLogin('bob@x.com', 'Sup3rSecret!', 'Bob');

    // Alice creates one record
    const create = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ recordDate: '2026-01-15', weightKg: '70' });
    if (create.status !== 201) console.error('CREATE FAILED:', create.status, JSON.stringify(create.body));
    expect(create.status).toBe(201);

    // Bob lists records — must be empty
    const list = await request(app)
      .get('/api/records')
      .set('Authorization', `Bearer ${bobToken}`);
    if (list.status !== 200) console.error('LIST FAILED:', list.status, JSON.stringify(list.body));
    expect(list.status).toBe(200);
    expect(list.body.data).toEqual([]);
    expect(list.body.meta.total).toBe(0);
  });

  it('Bob cannot read, update or delete Alice records by id', async () => {
    const aliceToken = await registerAndLogin('alice@x.com', 'Sup3rSecret!', 'Alice');
    const bobToken = await registerAndLogin('bob@x.com', 'Sup3rSecret!', 'Bob');

    const create = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ recordDate: '2026-02-10', weightKg: '72' });
    const aliceRecordId = create.body.data.id;

    const getRes = await request(app)
      .get(`/api/records/${aliceRecordId}`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(getRes.status).toBe(404);

    const patchRes = await request(app)
      .patch(`/api/records/${aliceRecordId}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ weightKg: '99' });
    expect(patchRes.status).toBe(404);

    const delRes = await request(app)
      .delete(`/api/records/${aliceRecordId}`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(delRes.status).toBe(404);

    // Alice's record is untouched
    const aliceGet = await request(app)
      .get(`/api/records/${aliceRecordId}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(aliceGet.status).toBe(200);
    expect(aliceGet.body.data.weightKg).toBe('72'); // mock returns "72", real PG would return "72.00"
  });

  it('bulk-delete only removes the requester\'s records', async () => {
    const aliceToken = await registerAndLogin('alice@x.com', 'Sup3rSecret!', 'Alice');
    const bobToken = await registerAndLogin('bob@x.com', 'Sup3rSecret!', 'Bob');

    const a1 = await request(app).post('/api/records').set('Authorization', `Bearer ${aliceToken}`).send({ recordDate: '2026-03-01', weightKg: '70' });
    await request(app).post('/api/records').set('Authorization', `Bearer ${aliceToken}`).send({ recordDate: '2026-03-02', weightKg: '71' });
    const b1 = await request(app).post('/api/records').set('Authorization', `Bearer ${bobToken}`).send({ recordDate: '2026-03-01', weightKg: '85' });

    const del = await request(app)
      .post('/api/records/bulk-delete')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ ids: [a1.body.data.id, b1.body.data.id] }); // Bob's id is included, must NOT be deleted
    expect(del.status).toBe(200);
    expect(del.body.data.deleted).toBe(1);

    // Alice: only the second record remains
    const aliceList = await request(app).get('/api/records').set('Authorization', `Bearer ${aliceToken}`);
    expect(aliceList.body.data.length).toBe(1);
    expect(aliceList.body.data[0].id).not.toBe(a1.body.data.id);

    // Bob: still has his
    const bobList = await request(app).get('/api/records').set('Authorization', `Bearer ${bobToken}`);
    expect(bobList.body.data.length).toBe(1);
    expect(bobList.body.data[0].id).toBe(b1.body.data.id);
  });
});

describe('records validation', () => {
  it('rejects invalid category id', async () => {
    const aliceToken = await registerAndLogin('alice@x.com', 'Sup3rSecret!', 'Alice');
    const res = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ recordDate: '2026-01-01', weightKg: '70', categoryId: 999 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('errors.INVALID_CATEGORY');
  });

  it('returns localized 401 from validation', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Accept-Language', 'tr')
      .send({ email: 'bad', password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('İstek doğrulaması başarısız');
  });
});
