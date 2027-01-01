jest.mock('../src/services/passwordResetMailer', () => ({
  sendPasswordResetEmail: jest.fn(),
}));

const { assertTestTarget } = require('../src/databaseConfig');
const expressRequest = require('supertest');
const { randomUUID, createHash } = require('node:crypto');
const bcrypt = require('bcryptjs');
const { query } = require('../src/db');
const { createApp } = require('../src/app');
const auth = require('../src/services/authService');
const mailer = require('../src/services/passwordResetMailer');
const AppError = require('../src/utils/AppError');

const api = expressRequest(createApp());
const emails = [];
const originalPassword = 'CurrentPass!123';
const resetPassword = 'NewPassword!456';
let passwordHash;

beforeAll(async () => {
  assertTestTarget();
  passwordHash = await auth.hashPassword(originalPassword);
});

beforeEach(() => {
  mailer.sendPasswordResetEmail.mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
  if (emails.length) {
    await query('DELETE FROM users WHERE email = ANY($1::text[])', [emails]);
    emails.length = 0;
  }
});

function freshEmail() {
  const email = `profile-reset-${randomUUID()}@gmail.com`;
  emails.push(email);
  return email;
}

async function fixture() {
  const email = freshEmail();
  const { rows } = await query(
    `INSERT INTO users (full_name, email, password_hash, phone, role, is_active)
     VALUES ($1, $2, $3, $4, 'tenant', true)
     RETURNING id, full_name, email, phone, role, is_active`,
    ['Synthetic Profile User', email, passwordHash, '0901 234 567']
  );
  return { user: rows[0], token: auth.issueToken(rows[0]).token };
}

function expectError(res, status, code) {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({
    success: false,
    error: { code, message: expect.any(String) },
  });
}

test('GET and PATCH /auth/me expose and update only the authenticated user profile', async () => {
  const { user, token } = await fixture();
  const headers = { Authorization: `Bearer ${token}` };

  const current = await api.get('/api/v1/auth/me').set(headers);
  expect(current.body.data).toEqual({
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    role: 'tenant',
    isActive: true,
  });

  const updated = await api.patch('/api/v1/auth/me').set(headers)
    .send({ fullName: '  Updated Profile  ', phone: '  +84 (901) 222-333  ' });
  expect(updated.status).toBe(200);
  expect(updated.body.data).toEqual({
    id: user.id,
    fullName: 'Updated Profile',
    email: user.email,
    phone: '+84 (901) 222-333',
    role: 'tenant',
    isActive: true,
  });

  const persisted = await query('SELECT full_name, email, phone, role FROM users WHERE id = $1', [user.id]);
  expect(persisted.rows[0]).toEqual({
    full_name: 'Updated Profile',
    email: user.email,
    phone: '+84 (901) 222-333',
    role: 'tenant',
  });
});

test.each([
  {},
  { fullName: 'A' },
  { phone: 'phone-with-letters' },
  { phone: '----' },
  { email: 'changed@gmail.com' },
  { role: 'admin' },
  { avatarUrl: 'https://example.com/avatar.png' },
])('rejects invalid or unsupported profile changes: %p', async (body) => {
  const { user, token } = await fixture();
  const response = await api.patch('/api/v1/auth/me')
    .set('Authorization', `Bearer ${token}`).send(body);
  expectError(response, 400, 'VALIDATION_ERROR');
  const persisted = await query('SELECT full_name, phone, email, role FROM users WHERE id = $1', [user.id]);
  expect(persisted.rows[0]).toEqual({
    full_name: user.full_name,
    phone: user.phone,
    email: user.email,
    role: user.role,
  });
});

test('allows clearing an optional profile phone number', async () => {
  const { user, token } = await fixture();
  const response = await api.patch('/api/v1/auth/me')
    .set('Authorization', `Bearer ${token}`).send({ phone: '' });
  expect(response.status).toBe(200);
  expect(response.body.data.phone).toBeNull();
  expect((await query('SELECT phone FROM users WHERE id = $1', [user.id])).rows[0].phone).toBeNull();
});

test('profile updates require a valid authenticated session', async () => {
  expectError(await api.patch('/api/v1/auth/me').send({ fullName: 'Updated Name' }), 401, 'UNAUTHORIZED');
});

test('forgot-password issues only a hashed, short-lived token and reset consumes it once', async () => {
  const { user } = await fixture();
  const requested = await api.post('/api/v1/auth/forgot-password').send({ email: user.email });
  expect(requested.status).toBe(200);
  expect(requested.body).toEqual({ success: true, data: { emailSent: true } });
  expect(mailer.sendPasswordResetEmail).toHaveBeenCalledTimes(1);

  const [sentTo, token] = mailer.sendPasswordResetEmail.mock.calls[0];
  expect(sentTo).toBe(user.email);
  expect(token).toHaveLength(43);
  expect(JSON.stringify(requested.body)).not.toContain(token);
  const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
  const stored = await query(
    'SELECT token_hash, expires_at > CURRENT_TIMESTAMP AS is_valid, used_at FROM password_reset_tokens WHERE user_id = $1',
    [user.id]
  );
  expect(stored.rows).toEqual([{ token_hash: tokenHash, is_valid: true, used_at: null }]);

  const reset = await api.post('/api/v1/auth/reset-password').send({ token, newPassword: resetPassword });
  expect(reset.status).toBe(200);
  expect(reset.body).toEqual({ success: true, data: { passwordReset: true } });
  expect(await bcrypt.compare(resetPassword, (await query(
    'SELECT password_hash FROM users WHERE id = $1', [user.id]
  )).rows[0].password_hash)).toBe(true);

  const oldPassword = await api.post('/api/v1/auth/login').send({ email: user.email, password: originalPassword });
  expectError(oldPassword, 401, 'INVALID_CREDENTIALS');
  expect((await api.post('/api/v1/auth/login').send({ email: user.email, password: resetPassword })).status).toBe(200);
  expectError(
    await api.post('/api/v1/auth/reset-password').send({ token, newPassword: 'AnotherPassword!789' }),
    400,
    'INVALID_RESET_TOKEN'
  );
});

test('forgot-password reports unknown addresses and rate-limits repeated requests', async () => {
  expectError(
    await api.post('/api/v1/auth/forgot-password').send({ email: freshEmail() }),
    404,
    'ACCOUNT_NOT_FOUND'
  );

  const { user } = await fixture();
  expect((await api.post('/api/v1/auth/forgot-password').send({ email: user.email })).status).toBe(200);
  expectError(
    await api.post('/api/v1/auth/forgot-password').send({ email: user.email }),
    429,
    'RESET_REQUEST_RATE_LIMITED'
  );
  expect(mailer.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
});

test('invalid reset tokens and invalid reset payloads do not change the password', async () => {
  const { user } = await fixture();
  expectError(
    await api.post('/api/v1/auth/reset-password').send({ token: 'x'.repeat(43), newPassword: resetPassword }),
    400,
    'INVALID_RESET_TOKEN'
  );
  expectError(
    await api.post('/api/v1/auth/reset-password').send({ token: 'short', newPassword: resetPassword }),
    400,
    'VALIDATION_ERROR'
  );
  expectError(
    await api.post('/api/v1/auth/reset-password').send({ token: 'x'.repeat(43), newPassword: 'short' }),
    400,
    'VALIDATION_ERROR'
  );
  expect(await bcrypt.compare(originalPassword, (await query(
    'SELECT password_hash FROM users WHERE id = $1', [user.id]
  )).rows[0].password_hash)).toBe(true);
});

test('expired reset tokens cannot change the password', async () => {
  const { user } = await fixture();
  await api.post('/api/v1/auth/forgot-password').send({ email: user.email });
  const token = mailer.sendPasswordResetEmail.mock.calls[0][1];
  const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
  await query(
    'UPDATE password_reset_tokens SET expires_at = CURRENT_TIMESTAMP - INTERVAL \'1 second\' WHERE token_hash = $1',
    [tokenHash]
  );

  expectError(
    await api.post('/api/v1/auth/reset-password').send({ token, newPassword: resetPassword }),
    400,
    'INVALID_RESET_TOKEN'
  );
  expect(await bcrypt.compare(originalPassword, (await query(
    'SELECT password_hash FROM users WHERE id = $1', [user.id]
  )).rows[0].password_hash)).toBe(true);
});

test('failed email delivery invalidates the token and reports an explicit error', async () => {
  const { user } = await fixture();
  mailer.sendPasswordResetEmail.mockRejectedValueOnce(new AppError(
    502, 'EMAIL_DELIVERY_FAILED', 'Unable to send the password reset email. Please try again.'
  ));
  expectError(
    await api.post('/api/v1/auth/forgot-password').send({ email: user.email }),
    502,
    'EMAIL_DELIVERY_FAILED'
  );
  const tokens = await query(
    'SELECT used_at FROM password_reset_tokens WHERE user_id = $1', [user.id]
  );
  expect(tokens.rows).toHaveLength(1);
  expect(tokens.rows[0].used_at).not.toBeNull();
});

