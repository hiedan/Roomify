// UC-05 avatar upload through the real route; only the database and Supabase Storage are replaced.
jest.mock('../src/db', () => ({ query: jest.fn(), pool: { connect: jest.fn(), end: jest.fn() } }));

const request = require('supertest');
const config = require('../src/config');
const db = require('../src/db');
const { createApp } = require('../src/app');
const { issueToken } = require('../src/services/authService');

const USER = { id: '7', full_name: 'Avatar User', email: 'avatar@gmail.com', phone: null, role: 'tenant', is_active: true, session_version: '0' };
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const REF = 'abcdefghijklmnopqrst';
const OBJECTS = `https://${REF}.supabase.co/storage/v1/object`;
const app = createApp();
let storage;

beforeEach(() => {
  config.storage = { projectRef: REF, key: 'sb_secret_unit' };
  db.query.mockImplementation(async (sql, params) => ({
    rows: [sql.startsWith('UPDATE') ? { ...USER, avatar_url: params[0] } : USER],
  }));
  storage = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true });
});

const upload = (content = JPG, type = 'image/jpeg') => request(app).post('/api/v1/auth/me/avatar')
  .set('Authorization', `Bearer ${issueToken(USER).token}`)
  .attach('avatar', content, { filename: 'me.jpg', contentType: type });
const updates = () => db.query.mock.calls.filter(([sql]) => sql.startsWith('UPDATE'));

test.each([[JPG, 'image/jpeg'], [PNG, 'image/png']])('stores the image and returns its public URL (%#)', async (content, type) => {
  const res = await upload(content, type);

  expect(res.status).toBe(200);
  const [url, options] = storage.mock.calls[0];
  expect(url).toMatch(new RegExp(`^${OBJECTS}/avatars/[0-9a-f]{64}$`));
  expect(options.method).toBe('POST');
  expect(options.headers).toEqual({ apikey: 'sb_secret_unit', 'Content-Type': type, 'x-upsert': 'true' });
  expect(options.body.equals(content)).toBe(true);
  const publicUrl = url.replace('/object/', '/object/public/');
  expect(res.body.data.avatarUrl.startsWith(`${publicUrl}?v=`)).toBe(true);
  expect(updates()[0][1]).toEqual([res.body.data.avatarUrl, '7']);
});

test('a second upload overwrites the same object', async () => {
  await upload();
  await upload();
  expect(storage.mock.calls[1][0]).toBe(storage.mock.calls[0][0]);
});

test('a legacy service_role JWT key is also sent as a bearer token', async () => {
  config.storage.key = 'eyJhbGciOi.legacy.key';
  await upload();
  expect(storage.mock.calls[0][1].headers.Authorization).toBe('Bearer eyJhbGciOi.legacy.key');
});

test.each([
  ['bytes that are not an image', Buffer.from('<script>'), 'image/jpeg'],
  ['a GIF', Buffer.from('GIF89a'), 'image/gif'],
  ['a file over 2 MB', Buffer.concat([JPG, Buffer.alloc(2 * 1024 * 1024)]), 'image/jpeg'],
])('rejects %s without storing it', async (_name, content, type) => {
  const res = await upload(content, type);
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_ERROR');
  expect(storage).not.toHaveBeenCalled();
  expect(updates()).toHaveLength(0);
});

test('requires a session', async () => {
  const res = await request(app).post('/api/v1/auth/me/avatar').attach('avatar', JPG, 'me.jpg');
  expect(res.status).toBe(401);
  expect(storage).not.toHaveBeenCalled();
});

test('reports a missing storage key without calling storage', async () => {
  config.storage.key = '';
  const res = await upload();
  expect(res.status).toBe(503);
  expect(res.body.error.code).toBe('AVATAR_UNAVAILABLE');
  expect(storage).not.toHaveBeenCalled();
});

test.each([
  ['refuses the file', () => Promise.resolve({ ok: false })],
  ['is unreachable', () => Promise.reject(new Error('offline'))],
])('keeps the old avatar when storage %s', async (_name, reply) => {
  storage.mockImplementation(reply);
  const res = await upload();
  expect(res.status).toBe(502);
  expect(res.body.error.code).toBe('AVATAR_UPLOAD_FAILED');
  expect(updates()).toHaveLength(0);
});
