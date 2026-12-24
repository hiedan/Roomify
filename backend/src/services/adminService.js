const { z } = require('zod');
const { pool, query } = require('../db');
const AppError = require('../utils/AppError');
const { isDatabaseId } = require('../utils/databaseId');
const { safeProfile } = require('./authAccountService');

const targetSchema = z.string().refine(isDatabaseId, 'A valid target account ID is required');
const roleSchema = z.object({ role: z.enum(['tenant', 'landlord']) }).strict();
const statusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().min(1).max(500).optional(),
}).strict().superRefine((input, context) => {
  if (!input.isActive && !input.reason) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A reason is required to lock an account' });
  }
  if (input.isActive && input.reason !== undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A reason is only accepted when locking an account' });
  }
});
const lookupSchema = z.object({
  identifier: z.string().trim().max(255).refine(value =>
    isDatabaseId(value) || z.string().email().safeParse(value).success, 'A valid account ID or email is required'),
}).strict();
const listSchema = z.object({
  search: z.string().trim().max(100).default(''),
  role: z.enum(['all', 'tenant', 'landlord', 'admin']).default('all'),
  status: z.enum(['all', 'active', 'locked']).default('all'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
}).strict();

function safeAccount(row) {
  return {
    id: String(row.id),
    fullName: row.full_name,
    email: row.email,
    phone: row.phone ?? null,
    role: row.role,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

function accountFilters({ search, role, status }) {
  const values = [];
  const conditions = [];
  if (role !== 'all') {
    values.push(role);
    conditions.push(`role = $${values.length}`);
  }
  if (status !== 'all') {
    values.push(status === 'active');
    conditions.push(`is_active = $${values.length}`);
  }
  if (search) {
    values.push(search);
    const parameter = `$${values.length}`;
    conditions.push(`(POSITION(LOWER(${parameter}) IN LOWER(full_name)) > 0
      OR POSITION(LOWER(${parameter}) IN LOWER(email)) > 0
      OR POSITION(LOWER(${parameter}) IN LOWER(COALESCE(phone, ''))) > 0)`);
  }
  return { values, where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '' };
}

function safeCount(value) {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('Database returned an invalid account count');
  }
  return count;
}

async function listAccounts(input) {
  const filters = listSchema.parse(input);
  const { values, where } = accountFilters(filters);
  const [summaryResult, countResult] = await Promise.all([
    query(`SELECT COUNT(*) AS total_users,
              COUNT(*) FILTER (WHERE role = 'tenant') AS tenants,
              COUNT(*) FILTER (WHERE role = 'landlord') AS landlords,
              COUNT(*) FILTER (WHERE is_active = false) AS locked_accounts
           FROM users`),
    query(`SELECT COUNT(*) AS total FROM users ${where}`, values),
  ]);
  const summary = summaryResult.rows[0];
  const total = safeCount(countResult.rows[0].total);
  const pageCount = Math.max(1, Math.ceil(total / filters.limit));
  const page = Math.min(filters.page, pageCount);
  const accountResult = await query(`SELECT id, full_name, email, phone, role, is_active, created_at
      FROM users ${where}
      ORDER BY created_at DESC, id DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
  [...values, filters.limit, (page - 1) * filters.limit]);
  return {
    users: accountResult.rows.map(safeAccount),
    summary: {
      totalUsers: safeCount(summary.total_users),
      tenants: safeCount(summary.tenants),
      landlords: safeCount(summary.landlords),
      lockedAccounts: safeCount(summary.locked_accounts),
    },
    pagination: {
      page,
      limit: filters.limit,
      total,
    },
  };
}

async function findAccount(input) {
  const { identifier } = lookupSchema.parse(input);
  const byId = isDatabaseId(identifier);
  const { rows } = await query(
    byId
      ? 'SELECT id, full_name, email, role, is_active FROM users WHERE id = $1'
      : 'SELECT id, full_name, email, role, is_active FROM users WHERE email = $1',
    [byId ? identifier : identifier.toLowerCase()]
  );
  if (!rows[0]) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản với ID hoặc email này.');
  return { user: safeProfile(rows[0]) };
}

async function changeAccount(actorId, targetId, kind, value, reason = null) {
  if (!isDatabaseId(actorId)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
  }
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query('BEGIN');
    // Lock both users in numeric ID order. Concurrent admin requests follow the
    // same order, and authorization stays stable until update + audit commit.
    const { rows } = await client.query(
      `SELECT id, full_name, email, role, is_active FROM users
       WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE`, [[actorId, targetId]]
    );
    const actor = rows.find(row => row.id === actorId);
    if (!actor) throw new AppError(401, 'UNAUTHORIZED', 'Session account no longer exists');
    if (!actor.is_active) throw new AppError(403, 'INACTIVE_ACCOUNT', 'Account is inactive');
    if (actor.role !== 'admin') throw new AppError(403, 'FORBIDDEN', 'Administrator access is required');

    const target = rows.find(row => row.id === targetId);
    if (!target) throw new AppError(404, 'NOT_FOUND', 'Target account not found');
    if (target.role === 'admin') throw new AppError(403, 'FORBIDDEN', 'Administrator accounts cannot be managed');
    const previous = kind === 'role' ? target.role : target.is_active;
    if (previous === value) {
      await client.query('COMMIT');
      return { user: safeProfile(target), changed: false };
    }

    // The legacy role endpoint also acts as approval; it cannot bypass an application.
    let landlordRequestId;
    if (kind === 'role' && value === 'landlord') {
      const pending = await client.query(
        `SELECT id, id_front_image IS NOT NULL AS has_front_document,
           id_back_image IS NOT NULL AS has_back_document
         FROM landlord_requests WHERE user_id = $1 AND status = 'pending' FOR UPDATE`, [targetId]
      );
      if (!pending.rows.length) {
        throw new AppError(409, 'LANDLORD_REQUEST_REQUIRED', 'A pending landlord application is required before granting landlord access');
      }
      if (!pending.rows[0].has_front_document || !pending.rows[0].has_back_document) {
        throw new AppError(409, 'IDENTITY_DOCUMENTS_REQUIRED', 'Both Citizen ID photos must be available before granting landlord access');
      }
      landlordRequestId = pending.rows[0].id;
    }

    // These are fixed statements; no client-supplied SQL identifiers are used.
    const sql = kind === 'role'
      ? 'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, full_name, email, role, is_active'
      : `UPDATE users SET is_active = $1,
           session_version = CASE WHEN $1 = false THEN session_version + 1 ELSE session_version END
         WHERE id = $2 RETURNING id, full_name, email, role, is_active`;
    const updated = await client.query(sql, [value, targetId]);
    if (!updated.rows[0]) throw new Error('Account update did not return a row');
    const action = kind === 'role' ? 'role_change' : value ? 'account_enable' : 'account_disable';
    await client.query(
      `INSERT INTO admin_action_audits
       (actor_user_id, target_user_id, action_type, previous_value, new_value, reason)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [actorId, targetId, action, String(previous), String(value), reason]
    );
    if (landlordRequestId) {
      await client.query(
        "UPDATE landlord_requests SET status = 'approved', reviewed_by = $1, reviewed_at = CURRENT_TIMESTAMP WHERE id = $2",
        [actorId, landlordRequestId]
      );
    }
    await client.query('COMMIT');
    return { user: safeProfile(updated.rows[0]), changed: true };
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

async function changeRole(actorId, targetId, input) {
  const id = targetSchema.parse(targetId);
  const { role } = roleSchema.parse(input);
  return changeAccount(actorId, id, 'role', role);
}

async function changeStatus(actorId, targetId, input) {
  const id = targetSchema.parse(targetId);
  const { isActive, reason } = statusSchema.parse(input);
  return changeAccount(actorId, id, 'status', isActive, isActive ? null : reason);
}

module.exports = { listAccounts, findAccount, changeRole, changeStatus };
