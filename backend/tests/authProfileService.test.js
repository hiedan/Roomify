jest.mock('../src/db', () => ({ pool: { connect: jest.fn() } }));
jest.mock('../src/services/authAccountService', () => ({
  safeProfile: jest.fn(user => ({
    id: String(user.id),
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.is_active,
  })),
}));

const { ZodError } = require('zod');
const db = require('../src/db');
const { updateProfile } = require('../src/services/authProfileService');

const ROW = {
  id: '9007199254740993',
  full_name: 'Updated Name',
  email: 'synthetic@gmail.com',
  phone: '0901 234 567',
  role: 'tenant',
  is_active: true,
};
let client;

beforeEach(() => {
  jest.clearAllMocks();
  client = { query: jest.fn().mockResolvedValue({ rows: [] }), release: jest.fn() };
  client.query.mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ id: ROW.id, is_active: true }] })
    .mockResolvedValueOnce({ rows: [{ ...ROW }] })
    .mockResolvedValueOnce({ rows: [] });
  db.pool.connect.mockResolvedValue(client);
});

test('updates only supplied profile fields within a locked transaction', async () => {
  const result = await updateProfile(ROW.id, { fullName: ' Updated Name ', phone: '0901 234 567' });
  expect(result).toEqual({
    id: ROW.id, fullName: ROW.full_name, email: ROW.email, phone: ROW.phone,
    role: ROW.role, isActive: true,
  });
  expect(client.query.mock.calls[0]).toEqual(['BEGIN']);
  expect(client.query.mock.calls[1]).toEqual([
    'SELECT id, is_active FROM users WHERE id = $1 FOR UPDATE', [ROW.id],
  ]);
  expect(client.query.mock.calls[2][0]).toMatch(/UPDATE users SET full_name = \$1, phone = \$2\s+WHERE id = \$3/i);
  expect(client.query.mock.calls[2][1]).toEqual(['Updated Name', '0901 234 567', ROW.id]);
  expect(client.query.mock.calls[3]).toEqual(['COMMIT']);
  expect(client.release).toHaveBeenCalledTimes(1);
});

test('rejects empty, invalid and privileged profile changes before database access', async () => {
  for (const input of [{}, { fullName: undefined }, { fullName: 'x' }, { phone: 'call-me' }, { phone: '----' },
    { email: 'other@gmail.com' }, { role: 'admin' }, { avatarUrl: 'https://example.com/a.png' }]) {
    await expect(updateProfile(ROW.id, input)).rejects.toBeInstanceOf(ZodError);
  }
  expect(db.pool.connect).not.toHaveBeenCalled();
});

test('normalizes a cleared phone number to null', async () => {
  await updateProfile(ROW.id, { phone: ' ' });
  expect(client.query.mock.calls[2][1]).toEqual([null, ROW.id]);
});

test('rolls back and releases when the current account is missing or inactive', async () => {
  client.query.mockReset().mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
  await expect(updateProfile(ROW.id, { fullName: 'Updated Name' }))
    .rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);

  client.query.mockReset().mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ id: ROW.id, is_active: false }] })
    .mockResolvedValueOnce({ rows: [] });
  await expect(updateProfile(ROW.id, { fullName: 'Updated Name' }))
    .rejects.toMatchObject({ status: 403, code: 'INACTIVE_ACCOUNT' });
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
  expect(client.release).toHaveBeenCalledTimes(2);
});
