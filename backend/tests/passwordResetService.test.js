jest.mock('../src/db', () => ({
  pool: { connect: jest.fn() },
  query: jest.fn(),
}));
jest.mock('../src/services/authService', () => ({
  validatePassword: jest.fn(),
  hashPassword: jest.fn().mockResolvedValue('synthetic-password-hash'),
}));
jest.mock('../src/services/passwordResetMailer', () => ({
  sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
}));

const { createHash } = require('node:crypto');
const { ZodError } = require('zod');
const db = require('../src/db');
const auth = require('../src/services/authService');
const mailer = require('../src/services/passwordResetMailer');
const { requestPasswordReset, resetPassword } = require('../src/services/passwordResetService');

let client;

beforeEach(() => {
  jest.clearAllMocks();
  client = { query: jest.fn(), release: jest.fn() };
  db.pool.connect.mockResolvedValue(client);
  client.query.mockImplementation(async (sql) => {
    if (sql === 'SELECT id, email FROM users WHERE email = $1 FOR UPDATE') {
      return { rows: [{ id: '41', email: 'synthetic@gmail.com' }] };
    }
    if (sql.includes('SELECT 1 FROM password_reset_tokens')) return { rows: [] };
    if (sql.includes('SELECT user_id FROM password_reset_tokens')) return { rows: [{ user_id: '41' }] };
    if (sql.includes('UPDATE users SET password_hash')) return { rows: [{ id: '41' }] };
    return { rows: [] };
  });
});

test('stores only a token digest and sends the raw token through the email service', async () => {
  expect(await requestPasswordReset({ email: ' SYNTHETIC@GMAIL.COM ' })).toEqual({ emailSent: true });
  const insert = client.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO password_reset_tokens'));
  const token = mailer.sendPasswordResetEmail.mock.calls[0][1];
  expect(insert[1][1]).toBe(createHash('sha256').update(token, 'utf8').digest('hex'));
  expect(insert[1]).not.toContain(token);
  expect(insert[0]).toContain("INTERVAL '15 minutes'");
  expect(mailer.sendPasswordResetEmail).toHaveBeenCalledWith('synthetic@gmail.com', token);
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
});

test('rate-limits reset requests and does not send another email', async () => {
  client.query.mockImplementation(async (sql) => {
    if (sql === 'SELECT id, email FROM users WHERE email = $1 FOR UPDATE') {
      return { rows: [{ id: '41', email: 'synthetic@gmail.com' }] };
    }
    if (sql.includes('SELECT 1 FROM password_reset_tokens')) return { rows: [{ '?column?': 1 }] };
    return { rows: [] };
  });
  await expect(requestPasswordReset({ email: 'synthetic@gmail.com' }))
    .rejects.toMatchObject({ status: 429, code: 'RESET_REQUEST_RATE_LIMITED' });
  expect(mailer.sendPasswordResetEmail).not.toHaveBeenCalled();
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
});

test('invalidates reset tokens if email delivery fails', async () => {
  const error = Object.assign(new Error('Synthetic delivery failure'), { code: 'EMAIL_DELIVERY_FAILED', status: 502 });
  mailer.sendPasswordResetEmail.mockRejectedValue(error);
  db.query.mockResolvedValue({ rows: [] });
  await expect(requestPasswordReset({ email: 'synthetic@gmail.com' })).rejects.toBe(error);
  expect(db.query).toHaveBeenCalledWith(
    expect.stringContaining('SET used_at = CURRENT_TIMESTAMP'),
    [expect.any(String)]
  );
});

test('consumes the valid token and updates the password hash transactionally', async () => {
  expect(await resetPassword({ token: 'x'.repeat(43), newPassword: 'NewPassword!123' }))
    .toEqual({ passwordReset: true });
  expect(auth.hashPassword).toHaveBeenCalledWith('NewPassword!123');
  expect(client.query.mock.calls[1][0]).toContain('FOR UPDATE');
  expect(client.query.mock.calls.some(([sql, params]) =>
    sql.includes('UPDATE users SET password_hash') && params[0] === 'synthetic-password-hash'
  )).toBe(true);
  expect(client.query.mock.calls.some(([sql]) =>
    sql.includes('UPDATE password_reset_tokens SET used_at')
  )).toBe(true);
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
});

test('rejects invalid reset tokens and strict payload errors', async () => {
  client.query.mockImplementation(async (sql) => {
    if (sql.includes('SELECT user_id FROM password_reset_tokens')) return { rows: [] };
    return { rows: [] };
  });
  await expect(resetPassword({ token: 'x'.repeat(43), newPassword: 'NewPassword!123' }))
    .rejects.toMatchObject({ status: 400, code: 'INVALID_RESET_TOKEN' });
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
  await expect(resetPassword({ token: 'short', newPassword: 'NewPassword!123' }))
    .rejects.toBeInstanceOf(ZodError);
  await expect(resetPassword({ token: 'x'.repeat(43), newPassword: 'NewPassword!123', role: 'admin' }))
    .rejects.toBeInstanceOf(ZodError);
});
