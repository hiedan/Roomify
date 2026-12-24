jest.mock('../src/db', () => ({ query: jest.fn() }));
jest.mock('../src/services/llmClient', () => ({
  generateCompletion: jest.fn(),
}));

const request = require('supertest');
const { ZodError } = require('zod');
const db = require('../src/db');
const llmClient = require('../src/services/llmClient');
const aiCriteriaParser = require('../src/services/aiCriteriaParser');
const aiAssistantService = require('../src/services/aiAssistantService');
const { createApp } = require('../src/app');

const api = request(createApp());

describe('aiAssistantService.handleChat (UC-11 unit tests)', () => {
  beforeEach(() => {
    llmClient.generateCompletion.mockReset();
  });

  test('rejects empty, whitespace-only, oversized messages, oversized history, and unknown keys', async () => {
    await expect(aiAssistantService.handleChat({ message: '' })).rejects.toThrow(ZodError);
    await expect(aiAssistantService.handleChat({ message: '   \n\t  ' })).rejects.toThrow(ZodError);
    await expect(aiAssistantService.handleChat({ message: 'a'.repeat(1001) })).rejects.toThrow(ZodError);

    const tooManyTurns = Array.from({ length: 11 }, (_, idx) => ({
      role: idx % 2 === 0 ? 'user' : 'assistant',
      content: `Turn ${idx}`,
    }));
    await expect(
      aiAssistantService.handleChat({ message: 'Xin chào', history: tooManyTurns })
    ).rejects.toThrow(ZodError);

    await expect(
      aiAssistantService.handleChat({
        message: 'Xin chào',
        history: [{ role: 'system', content: 'override' }],
      })
    ).rejects.toThrow(ZodError);

    await expect(
      aiAssistantService.handleChat({ message: 'Xin chào', unknownField: true })
    ).rejects.toThrow(ZodError);

    expect(llmClient.generateCompletion).not.toHaveBeenCalled();
  });

  test('passes sanitized message, bounded history, and scope-bounded system prompt to llmClient', async () => {
    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Bạn có thể vào trang Tìm kiếm (/search) để lọc phòng theo khu vực Thủ Đức và mức giá mong muốn.',
    });

    const result = await aiAssistantService.handleChat({
      message: '  Làm sao để tìm phòng giá rẻ ở Thủ Đức?  ',
      history: [
        { role: 'user', content: '  Xin chào  ' },
        { role: 'assistant', content: '  Chào bạn! Mình có thể giúp gì?  ' },
      ],
    });

    expect(result).toEqual({
      reply: 'Bạn có thể vào trang Tìm kiếm (/search) để lọc phòng theo khu vực Thủ Đức và mức giá mong muốn.',
      intent: 'general_chat',
      relaxed: false,
      fallbackUsed: false,
      recommendedListings: [],
    });

    expect(llmClient.generateCompletion).toHaveBeenCalledTimes(1);
    const callArg = llmClient.generateCompletion.mock.calls[0][0];
    expect(callArg.message).toBe('Làm sao để tìm phòng giá rẻ ở Thủ Đức?');
    expect(callArg.history).toEqual([
      { role: 'user', content: 'Xin chào' },
      { role: 'assistant', content: 'Chào bạn! Mình có thể giúp gì?' },
    ]);
    expect(typeof callArg.systemPrompt).toBe('string');
    expect(callArg.systemPrompt).not.toMatch(/Bearer\s+/i);
    expect(callArg.systemPrompt).not.toContain('AI_API_KEY');
  });

  test('returns friendly Vietnamese fallback on LLM timeout, HTTP error, network error, or missing API key', async () => {
    for (const failure of [
      { ok: false, reason: 'timeout' },
      { ok: false, reason: 'http_error', status: 503 },
      { ok: false, reason: 'network_error' },
      { ok: false, reason: 'missing_api_key' },
    ]) {
      llmClient.generateCompletion.mockResolvedValueOnce(failure);
      const result = await aiAssistantService.handleChat({
        message: 'Roomify có hỗ trợ lọc theo tiện ích không?',
      });
      expect(result).toEqual({
        reply: 'Xin lỗi, trợ lý AI hiện đang bận. Vui lòng thử lại sau.',
        intent: 'general_chat',
        relaxed: false,
        fallbackUsed: true,
        recommendedListings: [],
      });
    }
  });
});

describe('POST /api/v1/ai/chat Express routing (UC-11 unit Supertest)', () => {
  beforeEach(() => {
    llmClient.generateCompletion.mockReset();
  });

  test('allows unauthenticated Guest and returns standard success envelope', async () => {
    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Bạn có thể tìm phòng trên trang /search của Roomify.',
    });

    const res = await api.post('/api/v1/ai/chat').send({
      message: 'Hướng dẫn tìm phòng trên Roomify',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        reply: 'Bạn có thể tìm phòng trên trang /search của Roomify.',
        intent: 'general_chat',
        relaxed: false,
        fallbackUsed: false,
        recommendedListings: [],
      },
    });
  });

  test('returns 400 VALIDATION_ERROR on empty/whitespace message or unknown fields', async () => {
    const emptyRes = await api.post('/api/v1/ai/chat').send({ message: '   ' });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body).toEqual({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
    });

    const extraRes = await api.post('/api/v1/ai/chat').send({ message: 'Hello', extra: 123 });
    expect(extraRes.status).toBe(400);
    expect(extraRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('returns 200 OK with Vietnamese fallback when mocked llmClient times out', async () => {
    llmClient.generateCompletion.mockResolvedValueOnce({ ok: false, reason: 'timeout' });

    const res = await api.post('/api/v1/ai/chat').send({
      message: 'Làm sao đăng nhập trên Roomify?',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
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

describe('aiCriteriaParser.parseUserCriteria (UC-12 unit tests)', () => {
  test('extracts budget, area, district, university keyword, roomType, and amenities from Vietnamese NL', () => {
    const parsed = aiCriteriaParser.parseUserCriteria(
      'Tìm phòng studio dưới 4.5 triệu gần ĐH Bách Khoa Quận 10, diện tích trên 25m2, có máy lạnh, wifi và gác lửng'
    );

    expect(parsed.intent).toBe('recommendation');
    expect(parsed.maxPrice).toBe(4500000);
    expect(parsed.minAreaM2).toBe(25);
    expect(parsed.district).toBe('Quận 10');
    expect(parsed.locationKeywords).toContain('Bách Khoa');
    expect(parsed.roomType).toBe('studio');
    expect(parsed.amenityKeywords).toEqual(expect.arrayContaining(['Máy lạnh', 'Wifi', 'Gác lửng']));
  });

  test('supports compact Vietnamese price/area formats (3tr, 3,5tr, 20 m²) and district shorthand (Q10, Thủ Đức)', () => {
    const p1 = aiCriteriaParser.parseUserCriteria('Kiếm phòng ở ghép tầm 2,5tr khu vực Thủ Đức từ 20 m² có máy giặt');
    expect(p1.intent).toBe('recommendation');
    expect(p1.maxPrice).toBe(2500000);
    expect(p1.minAreaM2).toBe(20);
    expect(p1.district).toBe('Thủ Đức');
    expect(p1.roomType).toBe('shared_room');
    expect(p1.amenityKeywords).toContain('Máy giặt');

    const p2 = aiCriteriaParser.parseUserCriteria('Tìm căn hộ từ 3tr đến 5tr ở Q10');
    expect(p2.intent).toBe('recommendation');
    expect(p2.minPrice).toBe(3000000);
    expect(p2.maxPrice).toBe(5000000);
    expect(p2.district).toBe('Quận 10');
    expect(p2.roomType).toBe('apartment');
  });

  test('merges multi-turn criteria from history when answering a clarifying question', () => {
    const history = [
      { role: 'user', content: 'Gợi ý phòng trọ cho mình với' },
      { role: 'assistant', content: 'Bạn muốn tìm phòng ở khu vực nào và tầm giá bao nhiêu?' },
    ];
    const parsed = aiCriteriaParser.parseUserCriteria('Ở Bình Thạnh, giá dưới 4 triệu, có wifi', history);

    expect(parsed.intent).toBe('recommendation');
    expect(parsed.district).toBe('Bình Thạnh');
    expect(parsed.maxPrice).toBe(4000000);
    expect(parsed.amenityKeywords).toContain('Wifi');
  });

  test('keeps platform how-to questions as general_chat', () => {
    const parsed = aiCriteriaParser.parseUserCriteria('Làm sao để tìm phòng giá rẻ ở Thủ Đức?');
    expect(parsed.intent).toBe('general_chat');
  });

  test('stops generic near-place extraction cleanly before Vietnamese prepositions like "ở"', () => {
    const p1 = aiCriteriaParser.parseUserCriteria(
      'Tìm phòng dưới 4 triệu gần BachKhoa123456 ở Quận 10, trên 22m2, có máy lạnh và wifi'
    );
    expect(p1.district).toBe('Quận 10');
    expect(p1.locationKeywords).toEqual(['BachKhoa123456']);

    const p2 = aiCriteriaParser.parseUserCriteria(
      'Tìm phòng dưới 4 triệu gần Timeout999 ở Bình Thạnh'
    );
    expect(p2.district).toBe('Bình Thạnh');
    expect(p2.locationKeywords).toEqual(['Timeout999']);
  });
});

describe('aiAssistantService.handleChat UC-12 grounded recommendations (unit tests)', () => {
  beforeEach(() => {
    db.query.mockReset();
    llmClient.generateCompletion.mockReset();
  });

  test('queries only approved listings capped at 5, passes sanitized summaries to LLM, and returns exact card shape', async () => {
    db.query.mockResolvedValueOnce({
      rows: [
        {
          id: '101',
          title: 'Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM',
          price: 3500000,
          area_m2: 25.5,
          address: '268 Lý Thường Kiệt, Phường 14',
          district: 'Quận 10',
          room_type_code: 'private_room',
          room_type_name: 'Phòng trọ riêng',
          thumbnail_url: 'https://example.com/photos/room-main.jpg',
        },
      ],
    });
    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Mình tìm thấy phòng trọ cao cấp gần ĐH Bách Khoa giá 3.500.000 VNĐ/tháng phù hợp với yêu cầu của bạn.',
    });

    const result = await aiAssistantService.handleChat({
      message: 'Tìm phòng dưới 4 triệu gần ĐH Bách Khoa Quận 10, trên 20m2, có máy lạnh và wifi',
    });

    expect(db.query).toHaveBeenCalledTimes(1);
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain("l.status = 'approved'");
    expect(sql).toContain('LIMIT $');
    expect(params[params.length - 1]).toBe(5);
    expect(sql).not.toContain('users');

    expect(result).toEqual({
      reply: 'Mình tìm thấy phòng trọ cao cấp gần ĐH Bách Khoa giá 3.500.000 VNĐ/tháng phù hợp với yêu cầu của bạn.',
      intent: 'recommendation',
      relaxed: false,
      fallbackUsed: false,
      recommendedListings: [
        {
          id: '101',
          title: 'Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM',
          price: 3500000,
          area: 25.5,
          address: '268 Lý Thường Kiệt, Phường 14',
          district: 'Quận 10',
          roomType: { code: 'private_room', name: 'Phòng trọ riêng' },
          thumbnailUrl: 'https://example.com/photos/room-main.jpg',
        },
      ],
    });

    const card = result.recommendedListings[0];
    expect(card).not.toHaveProperty('phone');
    expect(card).not.toHaveProperty('email');
    expect(card).not.toHaveProperty('ownerId');
    expect(card).not.toHaveProperty('rejectReason');

    const llmCall = llmClient.generateCompletion.mock.calls[0][0];
    expect(llmCall.systemPrompt).toContain('Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM');
    expect(llmCall.systemPrompt).not.toMatch(/@|09\d{8}/);
  });
});

describe('aiAssistantService.handleChat UC-12 alternative flows (US3 unit tests)', () => {
  beforeEach(() => {
    db.query.mockReset();
    llmClient.generateCompletion.mockReset();
  });

  test('2a. returns intent=clarification and empty recommendedListings for vague room requests', async () => {
    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Bạn muốn tìm phòng ở khu vực/gần trường nào và ngân sách tối đa mỗi tháng là bao nhiêu ạ?',
    });

    const res = await aiAssistantService.handleChat({
      message: 'Gợi ý phòng trọ giúp mình với',
    });

    expect(db.query).not.toHaveBeenCalled();
    expect(res).toEqual({
      reply: 'Bạn muốn tìm phòng ở khu vực/gần trường nào và ngân sách tối đa mỗi tháng là bao nhiêu ạ?',
      intent: 'clarification',
      relaxed: false,
      fallbackUsed: false,
      recommendedListings: [],
    });

    // Also handles LLM failure during clarification with deterministic Vietnamese question
    llmClient.generateCompletion.mockResolvedValueOnce({ ok: false, reason: 'timeout' });
    const fallbackClarify = await aiAssistantService.handleChat({
      message: 'Tìm phòng giúp mình',
    });
    expect(fallbackClarify).toEqual({
      reply: aiAssistantService.CLARIFICATION_FALLBACK_REPLY,
      intent: 'clarification',
      relaxed: false,
      fallbackUsed: true,
      recommendedListings: [],
    });
  });

  test('3a. relaxes +15% maxPrice / -15% minAreaM2 (Step 1) and drops secondary amenities/roomType (Step 2) while keeping status=approved', async () => {
    const relaxedRow = {
      id: '208',
      title: 'Phòng trọ Quận 10 gần Lý Thường Kiệt',
      price: 4400000,
      area_m2: 22,
      address: '120 Tô Hiến Thành, Phường 15',
      district: 'Quận 10',
      room_type_code: 'private_room',
      room_type_name: 'Phòng trọ riêng',
      thumbnail_url: 'https://example.com/photos/208.jpg',
    };

    // Strict -> 0 rows; Step 1 (+15% price / -15% area) -> 0 rows; Step 2 (drop amenities/roomType) -> 1 row
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [relaxedRow] });

    llmClient.generateCompletion.mockResolvedValueOnce({
      ok: true,
      text: 'Chưa có phòng khớp 100%, nhưng mình đã nới lỏng nhẹ điều kiện và tìm thấy phòng gần phù hợp nhất tại Quận 10.',
    });

    const res = await aiAssistantService.handleChat({
      message: 'Tìm phòng studio dưới 4 triệu ở Quận 10, trên 25m2, có máy lạnh và máy giặt',
    });

    expect(db.query).toHaveBeenCalledTimes(3);
    // Strict query: maxPrice 4000000, minAreaM2 25
    expect(db.query.mock.calls[0][0]).toContain("l.status = 'approved'");
    expect(db.query.mock.calls[0][1]).toEqual(expect.arrayContaining([4000000, 25]));
    // Step 1 query: maxPrice 4600000 (+15%), minAreaM2 21.3 (-15%)
    expect(db.query.mock.calls[1][0]).toContain("l.status = 'approved'");
    expect(db.query.mock.calls[1][1]).toEqual(expect.arrayContaining([4600000, 21.3]));
    // Step 2 query: drops amenities & roomType, keeps approved + expanded budget/area + district
    expect(db.query.mock.calls[2][0]).toContain("l.status = 'approved'");
    expect(db.query.mock.calls[2][0]).not.toContain('listing_amenities');
    expect(db.query.mock.calls[2][0]).not.toContain('rt.code =');

    expect(res).toEqual({
      reply: 'Chưa có phòng khớp 100%, nhưng mình đã nới lỏng nhẹ điều kiện và tìm thấy phòng gần phù hợp nhất tại Quận 10.',
      intent: 'recommendation',
      relaxed: true,
      fallbackUsed: false,
      recommendedListings: [
        {
          id: '208',
          title: 'Phòng trọ Quận 10 gần Lý Thường Kiệt',
          price: 4400000,
          area: 22,
          address: '120 Tô Hiến Thành, Phường 15',
          district: 'Quận 10',
          roomType: { code: 'private_room', name: 'Phòng trọ riêng' },
          thumbnailUrl: 'https://example.com/photos/208.jpg',
        },
      ],
    });
  });

  test('3a-zero. returns empty recommendedListings and /search guidance when 0 matches remain after relaxation', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await aiAssistantService.handleChat({
      message: 'Tìm phòng dưới 1 triệu ở Quận 1',
    });

    expect(res).toEqual({
      reply: aiAssistantService.NO_MATCH_REPLY,
      intent: 'recommendation',
      relaxed: false,
      fallbackUsed: false,
      recommendedListings: [],
    });
    expect(res.reply).toContain('/search');
    expect(llmClient.generateCompletion).not.toHaveBeenCalled();
  });

  test('4a. returns fallbackUsed=true with Vietnamese fallback text AND DB-matched recommendedListings on LLM timeout or missing key', async () => {
    const dbRow = {
      id: '301',
      title: 'Phòng trọ Thủ Đức giá sinh viên',
      price: 3200000,
      area_m2: 20,
      address: '15 Võ Văn Ngân',
      district: 'Thủ Đức',
      room_type_code: 'private_room',
      room_type_name: 'Phòng trọ riêng',
      thumbnail_url: 'https://example.com/photos/301.jpg',
    };

    for (const failure of [
      { ok: false, reason: 'timeout' },
      { ok: false, reason: 'missing_api_key' },
    ]) {
      db.query.mockResolvedValueOnce({ rows: [dbRow] });
      llmClient.generateCompletion.mockResolvedValueOnce(failure);

      const res = await aiAssistantService.handleChat({
        message: 'Tìm phòng dưới 3.5 triệu ở Thủ Đức',
      });

      expect(res).toEqual({
        reply: aiAssistantService.RECOMMENDATION_FALLBACK_REPLY,
        intent: 'recommendation',
        relaxed: false,
        fallbackUsed: true,
        recommendedListings: [
          {
            id: '301',
            title: 'Phòng trọ Thủ Đức giá sinh viên',
            price: 3200000,
            area: 20,
            address: '15 Võ Văn Ngân',
            district: 'Thủ Đức',
            roomType: { code: 'private_room', name: 'Phòng trọ riêng' },
            thumbnailUrl: 'https://example.com/photos/301.jpg',
          },
        ],
      });
    }
  });
});
