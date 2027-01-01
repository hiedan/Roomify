jest.mock('../src/db', () => ({ pool: { connect: jest.fn() }, query: jest.fn() }));

const { pool, query } = require('../src/db');
const service = require('../src/services/landlordRequestService');
const { ZodError } = require('zod');

const form = {
  contactName: 'Synthetic Applicant',
  citizenId: '012345678901',
  phone: '0901 234 567',
  permanentAddress: '123 Synthetic Street',
  message: '',
};
const validPhoto = { buffer: Buffer.from([0xff, 0xd8, 0xff, 0x10]), mimetype: 'image/jpeg' };
const files = {
  frontIdPhoto: [validPhoto],
  backIdPhoto: [{ buffer: Buffer.from([0xff, 0xd8, 0xff, 0x20]), mimetype: 'image/jpeg' }],
};

beforeEach(() => jest.clearAllMocks());

test.each([
  ['missing front photo', { ...files, frontIdPhoto: undefined }],
  ['invalid file signature', { ...files, frontIdPhoto: [{ buffer: Buffer.from('not an image'), mimetype: 'image/jpeg' }] }],
  ['mismatched MIME type', { ...files, frontIdPhoto: [{ buffer: validPhoto.buffer, mimetype: 'image/png' }] }],
  ['oversized file', { ...files, frontIdPhoto: [{ buffer: Buffer.alloc(5 * 1024 * 1024 + 1), mimetype: 'image/jpeg' }] }],
])('rejects %s before opening a database transaction', async (_description, inputFiles) => {
  await expect(service.submit('1', form, inputFiles))
    .rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  expect(pool.connect).not.toHaveBeenCalled();
});

test.each(['12345678', '1234567890123', '12-3456789012'])('rejects invalid Citizen ID format before database work: %s', async citizenId => {
  await expect(service.submit('1', { ...form, citizenId }, files))
    .rejects.toBeInstanceOf(ZodError);
  expect(pool.connect).not.toHaveBeenCalled();
});

test('admin request list leaves identity details for the protected detail endpoint', async () => {
  query.mockResolvedValueOnce({ rows: [{
    id: '1', user_id: '2', contact_name: 'Synthetic Applicant', phone: '0901234567',
    message: '', status: 'pending', created_at: new Date(), full_name: 'Synthetic Applicant',
    email: 'applicant@example.test', role: 'tenant', is_active: true,
  }] });

  const result = await service.list({ status: 'pending' });

  expect(query.mock.calls[0][0]).not.toMatch(/r\.citizen_id|r\.permanent_address/);
  expect(result.applications[0]).toMatchObject({ citizenId: null, permanentAddress: null });
});
