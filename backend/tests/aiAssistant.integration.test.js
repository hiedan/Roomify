jest.mock('../src/services/llmClient', () => ({
  generateCompletion: jest.fn(),
}));

const { assertTestTarget } = require('../src/databaseConfig');
const request = require('supertest');
const { randomUUID } = require('node:crypto');
const llmClient = require('../src/services/llmClient');
const { query } = require('../src/db');
const { createApp } = require('../src/app');

jest.setTimeout(25000);

const api = request(createApp());
const userIds = [];
const listingIds = [];
let roomTypeIds = {};
let amenityIds = {};

async function seedLandlord(phone = '0901234567') {
  const res = await query(
    `INSERT INTO users (full_name, email, password_hash, phone, role, is_active)
     VALUES ('AI Test Landlord', $1, 'fixture-hash', $2, 'landlord', true)
     RETURNING id, email, phone`,
    [`ai-landlord-${randomUUID()}@example.test`, phone]
  );
  const row = res.rows[0];
  const id = String(row.id);
  userIds.push(id);
  return { id, email: row.email, phone: row.phone };
}

async function seedListing({
  ownerId,
  title,
  price = 3500000,
  areaM2 = 25,
  address = '268 Lý Thường Kiệt, Phường 14',
  district = 'Quận 10',
  roomTypeCode = 'private_room',
  status = 'approved',
  rejectReason = null,
  thumbnailUrl = 'https://example.com/photos/ai-room.jpg',
  amenities = [],
}) {
  const roomTypeId = roomTypeCode ? roomTypeIds[roomTypeCode] || null : null;
  const res = await query(
    `INSERT INTO listings (
       owner_id, title, description, price, area_m2, address, district,
       room_type_id, lat, lng, geom, status, reject_reason
     )
     VALUES (
       $1, $2, 'Synthetic AI recommendation fixture', $3, $4, $5, $6,
       $7, 10.772583, 106.657806, ST_SetSRID(ST_MakePoint(106.657806, 10.772583), 4326)::geography, $8, $9
     )
     RETURNING id`,
    [ownerId, title, price, areaM2, address, district, roomTypeId, status, rejectReason]
  );
  const id = String(res.rows[0].id);
  listingIds.push(id);

  if (thumbnailUrl) {
    await query(
      `INSERT INTO listing_images (listing_id, url, is_cover, sort_order)
       VALUES ($1, $2, true, 0)`,
      [id, thumbnailUrl]
    );
  }
  for (const amenityId of amenities) {
    await query(
      `INSERT INTO listing_amenities (listing_id, amenity_id)
       VALUES ($1, $2)`,
      [id, amenityId]
    );
  }
  return id;
}

function expectError(response, status, code) {
  expect(response.status).toBe(status);
  expect(response.body).toEqual({
    success: false,
    error: { code, message: expect.any(String) },
  });
}

beforeAll(async () => {
  assertTestTarget();
  const rtRes = await query('SELECT id, code FROM room_types WHERE is_active = true');
  roomTypeIds = Object.fromEntries(rtRes.rows.map((r) => [r.code, r.id]));
  const amRes = await query('SELECT id, name FROM amenities ORDER BY id');
  amenityIds = Object.fromEntries(amRes.rows.map((r) => [r.name, r.id]));
});

beforeEach(() => {
  llmClient.generateCompletion.mockReset();
});

afterEach(async () => {
  if (listingIds.length) {
    await query('DELETE FROM listings WHERE id = ANY($1::bigint[])', [listingIds]);
    listingIds.length = 0;
  }
  if (userIds.length) {
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [userIds]);
    userIds.length = 0;
  }
});

describe('POST /api/v1/ai/chat (UC-11 integration tests with mocked LLM)', () => {
  test('allows unauthenticated Guest to chat and returns 200 OK standard envelope', async () => {
    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Bạn có thể vào trang Tìm kiếm (/search) để lọc phòng theo khu vực Thủ Đức và mức giá mong muốn.',
    });

    const res = await api.post('/api/v1/ai/chat').send({
      message: 'Làm sao để tìm phòng giá rẻ ở Thủ Đức?',
      history: [
        { role: 'user', content: 'Xin chào' },
        { role: 'assistant', content: 'Chào bạn! Mình là trợ lý AI của Roomify.' },
      ],
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        reply: 'Bạn có thể vào trang Tìm kiếm (/search) để lọc phòng theo khu vực Thủ Đức và mức giá mong muốn.',
        intent: 'general_chat',
        relaxed: false,
        fallbackUsed: false,
        recommendedListings: [],
      },
    });
  });

  test('rejects empty, whitespace, oversized, or unknown-field payloads with 400 VALIDATION_ERROR', async () => {
    expectError(await api.post('/api/v1/ai/chat').send({ message: '' }), 400, 'VALIDATION_ERROR');
    expectError(await api.post('/api/v1/ai/chat').send({ message: '   ' }), 400, 'VALIDATION_ERROR');
    expectError(
      await api.post('/api/v1/ai/chat').send({ message: 'x'.repeat(1001) }),
      400,
      'VALIDATION_ERROR'
    );
    expectError(
      await api.post('/api/v1/ai/chat').send({ message: 'Xin chào', extraKey: 'forbidden' }),
      400,
      'VALIDATION_ERROR'
    );
    expect(llmClient.generateCompletion).not.toHaveBeenCalled();
  });

  test('returns 200 OK with friendly Vietnamese fallback when mocked LLM times out or errors', async () => {
    llmClient.generateCompletion.mockResolvedValueOnce({ ok: false, reason: 'timeout' });

    const timeoutRes = await api.post('/api/v1/ai/chat').send({
      message: 'Cách lưu phòng yêu thích trên Roomify?',
    });
    expect(timeoutRes.status).toBe(200);
    expect(timeoutRes.body).toEqual({
      success: true,
      data: {
        reply: 'Xin lỗi, trợ lý AI hiện đang bận. Vui lòng thử lại sau.',
        intent: 'general_chat',
        relaxed: false,
        fallbackUsed: true,
        recommendedListings: [],
      },
    });

    llmClient.generateCompletion.mockResolvedValueOnce({ ok: false, reason: 'http_error', status: 500 });

    const errRes = await api.post('/api/v1/ai/chat').send({
      message: 'Làm sao đăng ký tài khoản chủ trọ?',
    });
    expect(errRes.status).toBe(200);
    expect(errRes.body).toEqual({
      success: true,
      data: {
        reply: 'Xin lỗi, trợ lý AI hiện đang bận. Vui lòng thử lại sau.',
        intent: 'general_chat',
        relaxed: false,
        fallbackUsed: true,
        recommendedListings: [],
      },
    });
  });
});

describe('POST /api/v1/ai/chat (UC-12 grounded recommendations integration tests)', () => {
  test('returns strictly approved listings (capped at 5) with exact card shape and zero PII/moderation leakage', async () => {
    const landlord = await seedLandlord('0908887776');
    const acId = amenityIds['Máy lạnh'];
    const wifiId = amenityIds.Wifi;
    const tag = `BachKhoa${randomUUID().slice(0, 6)}`;

    // Seed 6 approved matching listings to verify 5-card cap
    const approvedIds = [];
    for (let i = 0; i < 6; i += 1) {
      const id = await seedListing({
        ownerId: landlord.id,
        title: `Phòng ${tag} số ${i + 1} gần ĐH Bách Khoa`,
        price: 3400000 + i * 50000,
        areaM2: 24 + i,
        address: `${100 + i} Lý Thường Kiệt, Phường 14`,
        district: 'Quận 10',
        roomTypeCode: 'private_room',
        status: 'approved',
        thumbnailUrl: `https://example.com/photos/${tag}-${i + 1}.jpg`,
        amenities: [acId, wifiId].filter(Boolean),
      });
      approvedIds.push(id);
    }

    const pendingId = await seedListing({
      ownerId: landlord.id,
      title: `Phòng ${tag} Pending gần ĐH Bách Khoa`,
      price: 3000000,
      areaM2: 26,
      district: 'Quận 10',
      status: 'pending',
      amenities: [acId, wifiId].filter(Boolean),
    });

    const rejectedId = await seedListing({
      ownerId: landlord.id,
      title: `Phòng ${tag} Rejected gần ĐH Bách Khoa`,
      price: 2900000,
      areaM2: 26,
      district: 'Quận 10',
      status: 'rejected',
      rejectReason: 'Ảnh không rõ nét',
      amenities: [acId, wifiId].filter(Boolean),
    });

    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Dưới đây là các phòng trọ đã duyệt gần khu vực ĐH Bách Khoa Quận 10 phù hợp với yêu cầu của bạn.',
    });

    const res = await api.post('/api/v1/ai/chat').send({
      message: `Tìm phòng dưới 4 triệu gần ${tag} ở Quận 10, trên 22m2, có máy lạnh và wifi`,
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.intent).toBe('recommendation');
    expect(res.body.data.relaxed).toBe(false);
    expect(res.body.data.fallbackUsed).toBe(false);
    expect(res.body.data.recommendedListings.length).toBeLessThanOrEqual(5);
    expect(res.body.data.recommendedListings.length).toBeGreaterThan(0);

    const returnedIds = res.body.data.recommendedListings.map((item) => item.id);
    expect(returnedIds).not.toContain(pendingId);
    expect(returnedIds).not.toContain(rejectedId);
    for (const id of returnedIds) {
      expect(approvedIds).toContain(id);
    }

    const firstCard = res.body.data.recommendedListings[0];
    expect(firstCard).toEqual({
      id: expect.any(String),
      title: expect.any(String),
      price: expect.any(Number),
      area: expect.any(Number),
      address: expect.any(String),
      district: 'Quận 10',
      roomType: { code: 'private_room', name: expect.any(String) },
      thumbnailUrl: expect.any(String),
    });
    expect(firstCard).not.toHaveProperty('phone');
    expect(firstCard).not.toHaveProperty('email');
    expect(firstCard).not.toHaveProperty('ownerId');
    expect(firstCard).not.toHaveProperty('rejectReason');

    const serializedBody = JSON.stringify(res.body);
    expect(serializedBody).not.toContain(landlord.phone);
    expect(serializedBody).not.toContain(landlord.email);
    expect(serializedBody).not.toContain('Ảnh không rõ nét');

    const llmCall = llmClient.generateCompletion.mock.calls[0][0];
    expect(llmCall.systemPrompt).not.toContain(pendingId);
    expect(llmCall.systemPrompt).not.toContain(rejectedId);
    expect(llmCall.systemPrompt).not.toContain(landlord.phone);
    expect(llmCall.systemPrompt).not.toContain(landlord.email);
  });
});

describe('POST /api/v1/ai/chat (UC-12 alternative flows integration tests)', () => {
  test('2a. asks clarifying question with intent=clarification and empty recommendedListings for vague prompt', async () => {
    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Bạn muốn tìm phòng ở khu vực nào và tầm giá bao nhiêu mỗi tháng ạ?',
    });

    const res = await api.post('/api/v1/ai/chat').send({
      message: 'Gợi ý phòng trọ cho mình với',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        reply: 'Bạn muốn tìm phòng ở khu vực nào và tầm giá bao nhiêu mỗi tháng ạ?',
        intent: 'clarification',
        relaxed: false,
        fallbackUsed: false,
        recommendedListings: [],
      },
    });
  });

  test('3a. automatically relaxes constraints (+15% budget) to return closest approved listing and handles 0-match guidance', async () => {
    const landlord = await seedLandlord('0907776655');
    const tag = `Relax${randomUUID().slice(0, 6)}`;

    // Priced at 4.3M (within +15% of 4.0M = 4.6M), approved
    const closeId = await seedListing({
      ownerId: landlord.id,
      title: `Phòng ${tag} Quận 10`,
      price: 4300000,
      areaM2: 24,
      district: 'Quận 10',
      roomTypeCode: 'private_room',
      status: 'approved',
    });

    // Priced at 3.5M (exact budget), but pending -> MUST NOT be returned
    await seedListing({
      ownerId: landlord.id,
      title: `Phòng ${tag} Pending`,
      price: 3500000,
      areaM2: 25,
      district: 'Quận 10',
      status: 'pending',
    });

    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Hiện chưa có phòng khớp 100%, đây là phòng đã duyệt gần phù hợp nhất sau khi nới lỏng điều kiện:',
    });

    const relaxedRes = await api.post('/api/v1/ai/chat').send({
      message: `Tìm phòng studio dưới 4 triệu gần ${tag} ở Quận 10`,
    });

    expect(relaxedRes.status).toBe(200);
    expect(relaxedRes.body.data.intent).toBe('recommendation');
    expect(relaxedRes.body.data.relaxed).toBe(true);
    expect(relaxedRes.body.data.fallbackUsed).toBe(false);
    expect(relaxedRes.body.data.recommendedListings.map((i) => i.id)).toEqual([closeId]);

    // Zero match even after relaxation
    const noMatchRes = await api.post('/api/v1/ai/chat').send({
      message: `Tìm phòng dưới 500k gần KhongTonTai${randomUUID().slice(0, 6)} ở Quận 1`,
    });
    expect(noMatchRes.status).toBe(200);
    expect(noMatchRes.body.data.recommendedListings).toEqual([]);
    expect(noMatchRes.body.data.reply).toContain('/search');
  });

  test('4a. returns fallbackUsed=true AND DB-matched approved recommendedListings when mocked LLM times out', async () => {
    const landlord = await seedLandlord('0906665544');
    const tag = `Timeout${randomUUID().slice(0, 6)}`;

    const approvedId = await seedListing({
      ownerId: landlord.id,
      title: `Phòng ${tag} Bình Thạnh`,
      price: 3600000,
      areaM2: 22,
      district: 'Bình Thạnh',
      status: 'approved',
    });

    llmClient.generateCompletion.mockResolvedValueOnce({ ok: false, reason: 'timeout' });

    const res = await api.post('/api/v1/ai/chat').send({
      message: `Tìm phòng dưới 4 triệu gần ${tag} ở Bình Thạnh`,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.intent).toBe('recommendation');
    expect(res.body.data.fallbackUsed).toBe(true);
    expect(res.body.data.recommendedListings.map((i) => i.id)).toEqual([approvedId]);
  });
});
