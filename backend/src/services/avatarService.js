const { createHmac } = require('node:crypto');
const config = require('../config');
const { query } = require('../db');
const AppError = require('../utils/AppError');
const { safeProfile } = require('./authAccountService');
const { MESSAGE } = require('../middlewares/avatarUpload');

// Trust the file's own first bytes, never the name or type the client declares.
function imageType(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

async function store(path, type, body) {
  const { projectRef, key } = config.storage;
  const objects = `https://${projectRef}.supabase.co/storage/v1/object`;
  let response;
  try {
    response = await fetch(`${objects}/${path}`, {
      method: 'POST',
      headers: {
        apikey: key,
        // New sb_secret_ keys are not JWTs and go in apikey only.
        ...(key.startsWith('eyJ') && { Authorization: `Bearer ${key}` }),
        'Content-Type': type,
        'x-upsert': 'true',
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
  } catch { /* Reported below; the raw error could carry request details. */ }
  if (!response?.ok) throw new AppError(502, 'AVATAR_UPLOAD_FAILED', 'The image could not be stored');
  // A new query string makes browsers and the CDN fetch the replaced file.
  return `${objects}/public/${path}?v=${Date.now()}`;
}

async function uploadAvatar(userId, file) {
  const type = file && imageType(file.buffer);
  if (!type) throw new AppError(400, 'VALIDATION_ERROR', MESSAGE);
  const { projectRef, key } = config.storage;
  if (!projectRef || !key) throw new AppError(503, 'AVATAR_UNAVAILABLE', 'Avatar upload is not configured');

  // One unguessable name per user: a new upload overwrites the old file, leaving no orphans.
  const name = createHmac('sha256', key).update(String(userId)).digest('hex');
  const url = await store(`avatars/${name}`, type, file.buffer);
  const { rows } = await query(
    `UPDATE users SET avatar_url = $1 WHERE id = $2
     RETURNING id, full_name, email, phone, role, is_active, avatar_url`,
    [url, userId]
  );
  if (!rows[0]) throw new AppError(401, 'UNAUTHORIZED', 'Session account no longer exists');
  return safeProfile(rows[0]);
}

module.exports = { uploadAvatar };
