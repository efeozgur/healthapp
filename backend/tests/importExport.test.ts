import { jest } from '@jest/globals';
import Papa from 'papaparse';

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
const { importRecords, exportRecords } = require('../src/modules/importExport/importExport.service.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports, import/first
const mocks = require('./mocks/pg.js');

beforeEach(() => {
  mocks.resetState();
  // Seed user + a category
  mocks.state.users.push({
    id: 1, email: 'a@a.com', password_hash: 'x', display_name: 'A',
    locale: 'en', theme: 'system', units: 'metric',
    created_at: new Date(), deleted_at: null,
  });
  mocks.state.categories.push({ id: 1, user_id: 1, name: 'General', color: null, icon: null });
});

describe('importRecords CSV', () => {
  it('imports valid rows', async () => {
    const csv = Papa.unparse([
      { recordDate: '2026-01-01', weightKg: '70', heightCm: '170', categoryName: 'General', notes: 'ok' },
      { recordDate: '2026-01-02', weightKg: '71', heightCm: '170', categoryName: 'General', notes: '' },
    ]);
    const result = await importRecords(1, csv, 'csv', 'merge');
    expect(result.imported).toBe(2);
    expect(result.errors.length).toBe(0);
    expect(mocks.state.records.length).toBe(2);
  });

  it('reports INVALID_ROW errors for bad rows but still imports valid ones', async () => {
    const csv = Papa.unparse([
      { recordDate: '2026-01-01', weightKg: '70', heightCm: '170' },
      { recordDate: 'not-a-date', weightKg: '71', heightCm: '170' },
    ]);
    const result = await importRecords(1, csv, 'csv', 'merge');
    expect(result.imported).toBe(1);
    expect(result.errors.length).toBeGreaterThanOrEqual(1);
    expect(result.errors[0].code).toBe('errors.INVALID_ROW');
  });

  it('replace mode deletes existing records first', async () => {
    mocks.state.records.push({
      id: 1, user_id: 1, record_date: new Date('2026-01-01'),
      height_cm: '170', weight_kg: '70', bmi: '24.2',
      category_id: 1, metrics: {}, notes: null,
      created_at: new Date(), updated_at: new Date(),
    });
    const csv = Papa.unparse([{ recordDate: '2026-05-01', weightKg: '68' }]);
    const result = await importRecords(1, csv, 'csv', 'replace');
    expect(result.imported).toBe(1);
    expect(mocks.state.records.length).toBe(1);
    expect(mocks.state.records[0].record_date.toISOString().slice(0, 10)).toBe('2026-05-01');
  });
});

describe('importRecords JSON', () => {
  it('rejects non-array top-level with INVALID_JSON', async () => {
    const result = await importRecords(1, JSON.stringify({ not: 'array' }), 'json', 'merge');
    expect(result.imported).toBe(0);
    expect(result.errors[0].code).toBe('errors.INVALID_JSON');
  });

  it('imports array of valid objects', async () => {
    const json = JSON.stringify([
      { recordDate: '2026-01-01', weightKg: '70' },
      { recordDate: '2026-01-02', weightKg: '71' },
    ]);
    const result = await importRecords(1, json, 'json', 'merge');
    expect(result.imported).toBe(2);
    expect(mocks.state.records.length).toBe(2);
  });

  it('creates new categories on the fly', async () => {
    const csv = Papa.unparse([{ recordDate: '2026-01-01', weightKg: '70', categoryName: 'NewCat' }]);
    const result = await importRecords(1, csv, 'csv', 'merge');
    expect(result.imported).toBe(1);
    const names = (mocks.state.categories as Array<{ name: string }>).map((c) => c.name);
    expect(names).toContain('NewCat');
  });
});

describe('exportRecords', () => {
  it('exports user records as CSV with date desc ordering', async () => {
    mocks.state.records.push(
      { id: 1, user_id: 1, record_date: new Date('2026-01-01'), height_cm: null, weight_kg: '70', bmi: null, category_id: null, metrics: {}, notes: null, created_at: new Date(), updated_at: new Date() },
      { id: 2, user_id: 1, record_date: new Date('2026-01-02'), height_cm: null, weight_kg: '71', bmi: null, category_id: null, metrics: {}, notes: null, created_at: new Date(), updated_at: new Date() }
    );
    const { stream, contentType } = await exportRecords(1, 'csv', {});
    expect(contentType).toContain('text/csv');
    let body = '';
    for await (const chunk of stream) body += chunk;
    const lines = body.trim().split('\r\n');
    expect(lines.length).toBe(3); // header + 2 rows
    expect(lines[0]).toContain('recordDate');
    expect(lines[1]).toContain('2026-01-02'); // newest first
  });

  it('excludes other users records', async () => {
    mocks.state.users.push({
      id: 2, email: 'b@b.com', password_hash: 'x', display_name: 'B',
      locale: 'en', theme: 'system', units: 'metric',
      created_at: new Date(), deleted_at: null,
    });
    mocks.state.records.push(
      { id: 1, user_id: 1, record_date: new Date('2026-01-01'), height_cm: null, weight_kg: '70', bmi: null, category_id: null, metrics: {}, notes: null, created_at: new Date(), updated_at: new Date() },
      { id: 2, user_id: 2, record_date: new Date('2026-01-01'), height_cm: null, weight_kg: '99', bmi: null, category_id: null, metrics: {}, notes: null, created_at: new Date(), updated_at: new Date() }
    );
    const { stream } = await exportRecords(1, 'json', {});
    let body = '';
    for await (const chunk of stream) body += chunk;
    const parsed = JSON.parse(body);
    expect(parsed.length).toBe(1);
    expect(parsed[0].weightKg).toBe('70');
  });
});
