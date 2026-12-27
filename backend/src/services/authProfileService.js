const { z } = require('zod');
const { pool } = require('../db');
const AppError = require('../utils/AppError');
const { isDatabaseId } = require('../utils/databaseId');
const { safeProfile } = require('./authAccountService');

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(20).regex(/^\+?[0-9 ()-]*$/)
    .refine(value => value === '' || (value.replace(/\D/g, '').length >= 7 &&
      value.replace(/\D/g, '').length <= 15), 'A valid phone number is required')
    .nullable().optional(),
}).strict().refine(
  input => Object.values(input).some(value => value !== undefined),
  'At least one profile field is required'
);

async function updateProfile(userId, input) {
  if (!isDatabaseId(userId)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
  }

  const values = profileSchema.parse(input);
  const columns = [];
  const params = [];
  if (Object.hasOwn(values, 'fullName')) {
    params.push(values.fullName);
    columns.push(`full_name = $${params.length}`);
  }
  if (Object.hasOwn(values, 'phone')) {
    params.push(values.phone === '' ? null : values.phone);
    columns.push(`phone = $${params.length}`);
  }

  const client = await pool.connect();
  let releaseError;
  try {
    await client.query('BEGIN');
    const { rows: accounts } = await client.query(
      'SELECT id, is_active FROM users WHERE id = $1 FOR UPDATE', [userId]
    );
    const account = accounts[0];
    if (!account) throw new AppError(401, 'UNAUTHORIZED', 'Session account no longer exists');
    if (!account.is_active) throw new AppError(403, 'INACTIVE_ACCOUNT', 'Account is inactive');

    params.push(userId);
    const { rows } = await client.query(
      `UPDATE users SET ${columns.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, full_name, email, phone, role, is_active, avatar_url`,
      params
    );
    if (!rows[0]) throw new Error('Profile update did not return a row');
    await client.query('COMMIT');
    return safeProfile(rows[0]);
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw err;
  } finally {
    client.release(releaseError);
  }
}

module.exports = { updateProfile };
