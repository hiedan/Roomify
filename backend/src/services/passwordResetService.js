const { createHash, randomBytes } = require('node:crypto');
const { z } = require('zod');
const { pool, query } = require('../db');
const authService = require('./authService');
const AppError = require('../utils/AppError');
const { sendPasswordResetEmail } = require('./passwordResetMailer');

const emailSchema = z.string().trim().toLowerCase().max(255).email().endsWith('@gmail.com');
const passwordSchema = z.string().superRefine((password, context) => {
  try {
    authService.validatePassword(password);
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    context.addIssue({ code: z.ZodIssueCode.custom, message: err.message });
  }
});
const requestSchema = z.object({ email: emailSchema }).strict();
const resetSchema = z.object({
  token: z.string().min(43).max(128),
  newPassword: passwordSchema,
}).strict();

function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

async function requestPasswordReset(input) {
  const { email } = requestSchema.parse(input);
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const client = await pool.connect();
  let releaseError;
  let user;

  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT id, email FROM users WHERE email = $1 FOR UPDATE', [email]
    );
    user = rows[0];
    if (!user) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'No account is registered with this email');

    const recent = await client.query(
      `SELECT 1 FROM password_reset_tokens
       WHERE user_id = $1 AND created_at > CURRENT_TIMESTAMP - INTERVAL '1 minute'
       LIMIT 1`,
      [user.id]
    );
    if (recent.rows.length) {
      throw new AppError(429, 'RESET_REQUEST_RATE_LIMITED', 'Please wait before requesting another reset link');
    }

    await client.query(
      'DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL', [user.id]
    );
    await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '15 minutes')`,
      [user.id, tokenHash]
    );
    await client.query('COMMIT');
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

  try {
    await sendPasswordResetEmail(user.email, token);
  } catch (err) {
    await query(
      `UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP
       WHERE token_hash = $1 AND used_at IS NULL`,
      [tokenHash]
    );
    throw err;
  }
  return { emailSent: true };
}

async function resetPassword(input) {
  const { token, newPassword } = resetSchema.parse(input);
  const tokenHash = hashToken(token);
  const passwordHash = await authService.hashPassword(newPassword);
  const client = await pool.connect();
  let releaseError;

  try {
    await client.query('BEGIN');
    const { rows: tokens } = await client.query(
      `SELECT user_id FROM password_reset_tokens
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP
       FOR UPDATE`,
      [tokenHash]
    );
    const resetToken = tokens[0];
    if (!resetToken) {
      throw new AppError(400, 'INVALID_RESET_TOKEN', 'The password reset link is invalid or expired');
    }

    const updated = await client.query(
      'UPDATE users SET password_hash = $1, session_version = session_version + 1 WHERE id = $2 RETURNING id',
      [passwordHash, resetToken.user_id]
    );
    if (!updated.rows[0]) {
      throw new AppError(400, 'INVALID_RESET_TOKEN', 'The password reset link is invalid or expired');
    }
    await client.query(
      `UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND used_at IS NULL`,
      [resetToken.user_id]
    );
    await client.query('COMMIT');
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

  return { passwordReset: true };
}

module.exports = { requestPasswordReset, resetPassword };
