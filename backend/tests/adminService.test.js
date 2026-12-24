jest.mock('../src/db', () => ({ pool: { connect: jest.fn(), end: jest.fn() }, query: jest.fn() }));

const { ZodError } = require('zod');
const { pool, query } = require('../src/db');
const { findAccount, changeRole, changeStatus } = require('../src/services/adminService');

const ACTOR = { id: '9007199254740993', role: 'admin', is_active: true };
const TARGET = { id: '9223372036854775807', full_name: 'Synthetic Target', email: 'synthetic@gmail.com',
  role: 'tenant', is_active: true, password_hash: 'private-hash' };
let client;

beforeEach(() => {
  jest.clearAllMocks();
  client = { release: jest.fn(), query: jest.fn(async (sql, params) => {
    if (sql.startsWith('SELECT id, id_front_image')) return { rows: [{ id: '11', has_front_document: true, has_back_document: true }] };
    if (sql.includes('FOR UPDATE')) return { rows: [{ ...ACTOR }, { ...TARGET }] };
    if (sql.startsWith('UPDATE users SET role')) return { rows: [{ ...TARGET, role: params[0] }] };
    if (sql.startsWith('UPDATE users SET is_active')) return { rows: [{ ...TARGET, is_active: params[0] }] };
    return { rows: [] };
  }) };
  pool.connect.mockResolvedValue(client);
});

test.each([
  ['9007199254740993', 'id', '9007199254740993'],
  [' 9223372036854775807 ', 'id', '9223372036854775807'],
  [' SYNTHETIC@GMAIL.COM ', 'email', 'synthetic@gmail.com'],
])('lookup parameterizes an exact ID or normalized email without rounding: %s', async (identifier, field, value) => {
  query.mockResolvedValueOnce({ rows: [TARGET] });
  expect(await findAccount({ identifier })).toEqual({ user: {
    id: TARGET.id, fullName: TARGET.full_name, email: TARGET.email, role: TARGET.role, isActive: TARGET.is_active,
  } });
  expect(query).toHaveBeenCalledWith(`SELECT id, full_name, email, role, is_active FROM users WHERE ${field} = $1`, [value]);
  expect(pool.connect).not.toHaveBeenCalled();
});

test.each(['0', '01', '9223372036854775808', 'not-an-email', "x@gmail.com' OR 1=1 --", 'x'.repeat(256)])('lookup rejects malformed identifiers before SQL: %s', async identifier => {
  await expect(findAccount({ identifier })).rejects.toBeInstanceOf(ZodError);
  expect(query).not.toHaveBeenCalled();
});

test('lookup reports an unknown account without echoing its identifier', async () => {
  query.mockResolvedValueOnce({ rows: [] });
  await expect(findAccount({ identifier: 'unknown@gmail.com' })).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
});

test('legacy role assignment cannot grant landlord access without a pending application', async () => {
  const original = client.query.getMockImplementation();
  client.query.mockImplementation((sql, params) => sql.startsWith('SELECT id, id_front_image')
    ? Promise.resolve({ rows: [] }) : original(sql, params));
  await expect(changeRole(ACTOR.id, TARGET.id, { role: 'landlord' }))
    .rejects.toMatchObject({ status: 409, code: 'LANDLORD_REQUEST_REQUIRED' });
  expect(client.query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
});

test('legacy role assignment requires both identity documents on the pending application', async () => {
  const original = client.query.getMockImplementation();
  client.query.mockImplementation((sql, params) => sql.startsWith('SELECT id, id_front_image')
    ? Promise.resolve({ rows: [{ id: '11', has_front_document: true, has_back_document: false }] })
    : original(sql, params));
  await expect(changeRole(ACTOR.id, TARGET.id, { role: 'landlord' }))
    .rejects.toMatchObject({ status: 409, code: 'IDENTITY_DOCUMENTS_REQUIRED' });
  expect(client.query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
});

test.each([
  ['role', 'landlord', 'role_change', 'tenant', 'landlord', { role: 'landlord' }],
  ['status', false, 'account_disable', 'true', 'false', { isActive: false, reason: 'Repeated policy violations' }],
])('changes %s and audits on the same locked transaction', async (kind, value, action, previous, nextValue, body) => {
  const result = kind === 'role'
    ? await changeRole(ACTOR.id, TARGET.id, body)
    : await changeStatus(ACTOR.id, TARGET.id, body);
  expect(client.query.mock.calls[0]).toEqual(['BEGIN']);
  const lock = client.query.mock.calls[1];
  expect(lock[0]).toMatch(/ORDER BY id FOR UPDATE/);
  expect(lock[1]).toEqual([[ACTOR.id, TARGET.id]]);
  const audit = client.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO admin_action_audits'));
  expect(audit[1]).toEqual([ACTOR.id, TARGET.id, action, previous, nextValue,
    kind === 'status' ? 'Repeated policy violations' : null]);
  expect(audit[0]).not.toMatch(/password|token/i);
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
  expect(client.release).toHaveBeenCalledTimes(1);
  expect(query).not.toHaveBeenCalled();
  expect(result.changed).toBe(true);
  expect(result.user).toEqual({ id: TARGET.id, fullName: TARGET.full_name, email: TARGET.email,
    role: kind === 'role' ? value : 'tenant', isActive: kind === 'status' ? value : true });
});

test.each([
  ['role', { role: 'tenant' }], ['status', { isActive: true }],
])('a %s no-op is authorized and committed without mutation/audit', async (kind, body) => {
  const result = await (kind === 'role' ? changeRole : changeStatus)(ACTOR.id, TARGET.id, body);
  expect(result.changed).toBe(false);
  expect(client.query.mock.calls.map(([sql]) => sql).some(sql => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
});

test.each([
  [undefined, 401, 'UNAUTHORIZED'],
  [{ ...ACTOR, role: 'tenant' }, 403, 'FORBIDDEN'],
  [{ ...ACTOR, is_active: false }, 403, 'INACTIVE_ACCOUNT'],
])('re-checks actor authorization from the locked rows', async (actor, status, code) => {
  client.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: actor ? [actor, TARGET] : [TARGET] });
  await expect(changeRole(ACTOR.id, TARGET.id, { role: 'landlord' })).rejects.toMatchObject({ status, code });
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
  expect(client.query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
});

test.each(['role', 'status'])('never mutates an admin target in a %s request', async (kind) => {
  client.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [ACTOR, { ...TARGET, role: 'admin' }] });
  await expect((kind === 'role' ? changeRole : changeStatus)(ACTOR.id, TARGET.id,
    kind === 'role' ? { role: 'landlord' } : { isActive: true }))
    .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  expect(client.query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
});

test('missing target uses NOT_FOUND after actor authorization', async () => {
  client.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [ACTOR] });
  await expect(changeStatus(ACTOR.id, TARGET.id, { isActive: false, reason: 'Repeated policy violations' }))
    .rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
});

test.each([undefined, null, 1, '0', '-1', '01', '1.5', '9223372036854775808', "1' OR 1=1 --"])(
  'rejects invalid target IDs before DB work', async (id) => {
    await expect(changeRole(ACTOR.id, id, { role: 'landlord' })).rejects.toBeInstanceOf(ZodError);
    expect(pool.connect).not.toHaveBeenCalled();
  }
);

test.each([undefined, null, {}, { role: 'admin' }, { role: 'guest' }, { role: 1 },
  { role: 'landlord', isActive: true }, { role: 'landlord', actorId: ACTOR.id }])(
  'strictly validates role payloads before connecting', async (body) => {
    await expect(changeRole(ACTOR.id, TARGET.id, body)).rejects.toBeInstanceOf(ZodError);
    expect(pool.connect).not.toHaveBeenCalled();
  }
);

test.each([undefined, null, {}, { isActive: 'false' }, { isActive: 0 }, { isActive: null },
  { isActive: [] }, { isActive: false, role: 'tenant' }, { isActive: false },
  { isActive: false, reason: '   ' }, { isActive: false, reason: 'x'.repeat(501) },
  { isActive: true, reason: 'not applicable' }])(
  'strictly validates boolean status payloads before connecting', async (body) => {
    await expect(changeStatus(ACTOR.id, TARGET.id, body)).rejects.toBeInstanceOf(ZodError);
    expect(pool.connect).not.toHaveBeenCalled();
  }
);

test('lists accounts with filtered pagination and safe profile fields', async () => {
  query
    .mockResolvedValueOnce({ rows: [{ total_users: '25', tenants: '18', landlords: '6', locked_accounts: '2' }] })
    .mockResolvedValueOnce({ rows: [{ total: '7' }] })
    .mockResolvedValueOnce({ rows: [{ ...TARGET, phone: '0901234567', created_at: new Date('2026-01-01T00:00:00Z') }] });
  const result = await require('../src/services/adminService').listAccounts({
    search: '  090%  ', role: 'landlord', status: 'active', page: '2', limit: '5',
  });
  expect(result).toEqual({
    users: [{
      id: TARGET.id, fullName: TARGET.full_name, email: TARGET.email, phone: '0901234567',
      role: TARGET.role, isActive: true, createdAt: new Date('2026-01-01T00:00:00Z'),
    }],
    summary: { totalUsers: 25, tenants: 18, landlords: 6, lockedAccounts: 2 },
    pagination: { page: 2, limit: 5, total: 7 },
  });
  expect(query).toHaveBeenCalledTimes(3);
  expect(query.mock.calls[1][0]).toContain('role = $1 AND is_active = $2');
  expect(query.mock.calls[1][0]).toContain('POSITION(LOWER($3) IN LOWER(full_name))');
  expect(query.mock.calls[1][1]).toEqual(['landlord', true, '090%']);
  expect(query.mock.calls[2][1]).toEqual(['landlord', true, '090%', 5, 5]);
  expect(query.mock.calls[2][0]).toContain('ORDER BY created_at DESC, id DESC');
  expect(query.mock.calls[2][0]).not.toMatch(/password|session_version/i);
  expect(query.mock.calls[2][0]).not.toContain('090%');
});

test('clamps an out-of-range requested page to the final available page', async () => {
  query
    .mockResolvedValueOnce({ rows: [{ total_users: '20', tenants: '15', landlords: '4', locked_accounts: '1' }] })
    .mockResolvedValueOnce({ rows: [{ total: '12' }] })
    .mockResolvedValueOnce({ rows: [] });
  const result = await require('../src/services/adminService').listAccounts({ page: '99', limit: '5' });
  expect(result.pagination).toEqual({ page: 3, limit: 5, total: 12 });
  expect(query.mock.calls[2][1]).toEqual([5, 10]);
});

test.each([
  { role: 'root' }, { status: 'disabled' }, { page: '0' }, { page: '1.5' },
  { limit: '101' }, { search: 'x'.repeat(101) }, { unexpected: 'value' },
])('rejects invalid account list filters before querying: %p', async filters => {
  await expect(require('../src/services/adminService').listAccounts(filters)).rejects.toBeInstanceOf(ZodError);
  expect(query).not.toHaveBeenCalled();
});

test.each(['UPDATE users', 'INSERT INTO admin_action_audits', 'COMMIT'])(
  'rolls back and preserves a %s failure', async (at) => {
    const error = new Error('Synthetic transaction failure');
    const original = client.query.getMockImplementation();
    client.query.mockImplementation((sql, params) => sql.startsWith(at) ? Promise.reject(error) : original(sql, params));
    await expect(changeRole(ACTOR.id, TARGET.id, { role: 'landlord' })).rejects.toBe(error);
    expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
    expect(client.release).toHaveBeenCalledTimes(1);
  }
);

test('preserves the original failure and discards a connection whose rollback fails', async () => {
  const originalError = new Error('Synthetic insert failure');
  const rollbackError = new Error('Synthetic rollback failure');
  const original = client.query.getMockImplementation();
  client.query.mockImplementation((sql, params) => {
    if (sql.startsWith('INSERT')) return Promise.reject(originalError);
    if (sql === 'ROLLBACK') return Promise.reject(rollbackError);
    return original(sql, params);
  });
  await expect(changeStatus(ACTOR.id, TARGET.id, { isActive: false, reason: 'Repeated policy violations' })).rejects.toBe(originalError);
  expect(client.release).toHaveBeenCalledWith(rollbackError);
});

test('preserves connection failures', async () => {
  const error = new Error('Synthetic connect failure');
  pool.connect.mockRejectedValue(error);
  await expect(changeRole(ACTOR.id, TARGET.id, { role: 'landlord' })).rejects.toBe(error);
});

test.each([undefined, null, 1, '0', '9223372036854775808'])(
  'invalid actor identity fails before acquiring a connection', async (actorId) => {
    await expect(changeRole(actorId, TARGET.id, { role: 'landlord' }))
      .rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(pool.connect).not.toHaveBeenCalled();
  }
);
