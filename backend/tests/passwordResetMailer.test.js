jest.mock('../src/config', () => ({
  smtpHost: 'smtp.synthetic.test',
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: 'synthetic-user',
  smtpPassword: 'synthetic-password',
  smtpFrom: 'Roomify <no-reply@example.test>',
  frontendUrl: 'http://localhost:5173',
}));
jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const nodemailer = require('nodemailer');
const config = require('../src/config');
const AppError = require('../src/utils/AppError');
const { sendPasswordResetEmail } = require('../src/services/passwordResetMailer');

const SMTP_CONFIG = {
  smtpHost: 'smtp.synthetic.test',
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: 'synthetic-user',
  smtpPassword: 'synthetic-password',
  smtpFrom: 'Roomify <no-reply@example.test>',
  frontendUrl: 'http://localhost:5173',
};
let transport;

beforeEach(() => {
  Object.assign(config, SMTP_CONFIG);
  transport = { sendMail: jest.fn().mockResolvedValue({}), close: jest.fn() };
  nodemailer.createTransport.mockReset().mockReturnValue(transport);
});

test('sends an expiring reset link without exposing SMTP details', async () => {
  await sendPasswordResetEmail('user@gmail.com', 'synthetic-token');
  expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({
    host: 'smtp.synthetic.test', port: 587, secure: false,
  }));
  expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({
    to: 'user@gmail.com',
    from: 'Roomify <no-reply@example.test>',
    text: expect.stringContaining('http://localhost:5173/reset-password?token=synthetic-token'),
  }));
  expect(transport.close).toHaveBeenCalledTimes(1);
});

test('maps SMTP failures to a safe explicit delivery error', async () => {
  transport.sendMail.mockRejectedValue(new Error('private SMTP response'));
  const failure = sendPasswordResetEmail('user@gmail.com', 'synthetic-token');
  await expect(failure)
    .rejects.toMatchObject({
      status: 502,
      code: 'EMAIL_DELIVERY_FAILED',
      message: 'Unable to send the password reset email. Please try again.',
    });
  await expect(failure).rejects.toBeInstanceOf(AppError);
  expect(transport.close).toHaveBeenCalledTimes(1);
});

test('rejects missing SMTP settings before creating a transport', async () => {
  config.smtpHost = '';
  await expect(sendPasswordResetEmail('user@gmail.com', 'synthetic-token'))
    .rejects.toMatchObject({ name: 'AppError', status: 500, code: 'EMAIL_CONFIG_ERROR' });
  expect(nodemailer.createTransport).not.toHaveBeenCalled();
});
