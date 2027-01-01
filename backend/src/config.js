require('dotenv').config({ path: require('node:path').resolve(__dirname, '../.env') });

const parsedAiTimeout = Number(process.env.AI_TIMEOUT_MS);

module.exports = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || 'roomify-dev-secret-key-32-bytes-long-123456',
  jwtExpiresIn: '7d',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: process.env.SMTP_PORT === undefined ? 587 : Number(process.env.SMTP_PORT),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPassword: process.env.SMTP_PASSWORD || '',
  smtpFrom: process.env.SMTP_FROM || '',
  frontendUrl: process.env.FRONTEND_URL || '',
  ai: {
    apiKey: (process.env.AI_API_KEY || '').trim(),
    model: (process.env.AI_MODEL || 'gemini-2.0-flash').trim(),
    timeoutMs: Number.isFinite(parsedAiTimeout) && parsedAiTimeout > 0 ? parsedAiTimeout : 8000,
  },
};
