const nodemailer = require('nodemailer');
const config = require('../config');
const AppError = require('../utils/AppError');

function getResetUrl(token) {
  let base;
  try {
    base = new URL(config.frontendUrl);
  } catch {
    throw new AppError(500, 'EMAIL_CONFIG_ERROR', 'Password reset email delivery is not configured');
  }
  if (!['http:', 'https:'].includes(base.protocol)) {
    throw new AppError(500, 'EMAIL_CONFIG_ERROR', 'Password reset email delivery is not configured');
  }
  const resetUrl = new URL('/reset-password', base);
  resetUrl.searchParams.set('token', token);
  return resetUrl.toString();
}

function getTransportOptions() {
  if (
    !config.smtpHost ||
    !Number.isInteger(config.smtpPort) ||
    config.smtpPort < 1 ||
    config.smtpPort > 65535 ||
    !config.smtpFrom ||
    !config.smtpUser ||
    !config.smtpPassword
  ) {
    throw new AppError(500, 'EMAIL_CONFIG_ERROR', 'Password reset email delivery is not configured');
  }
  return {
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: { user: config.smtpUser, pass: config.smtpPassword },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  };
}

async function sendPasswordResetEmail(email, token) {
  const resetUrl = getResetUrl(token);
  const transport = nodemailer.createTransport(getTransportOptions());
  try {
    await transport.sendMail({
      from: config.smtpFrom,
      to: email,
      subject: 'Reset your Roomify password',
      text: `Use this link to reset your Roomify password. It expires in 15 minutes:\n\n${resetUrl}`,
      html: `<p>Use this link to reset your Roomify password. It expires in 15 minutes:</p><p><a href="${resetUrl}">Reset password</a></p>`,
    });
  } catch {
    throw new AppError(502, 'EMAIL_DELIVERY_FAILED', 'Unable to send the password reset email. Please try again.');
  } finally {
    transport.close();
  }
}

module.exports = { sendPasswordResetEmail };
