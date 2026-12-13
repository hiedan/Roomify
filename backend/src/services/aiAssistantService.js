const { z } = require('zod');
const { query } = require('../db');
const llmClient = require('./llmClient');
const { parseUserCriteria } = require('./aiCriteriaParser');

const MAX_RECOMMENDATIONS = 5;
const GENERAL_FALLBACK_REPLY = 'Xin lỗi, trợ lý AI hiện đang bận. Vui lòng thử lại sau.';
const CLARIFICATION_FALLBACK_REPLY =
  'Để gợi ý phòng phù hợp nhất, bạn cho mình biết khu vực hoặc trường học bạn muốn ở gần và ngân sách tối đa mỗi tháng nhé!';
const RECOMMENDATION_FALLBACK_REPLY =
  'Trợ lý AI hiện đang phản hồi chậm, dưới đây là các phòng trọ đã duyệt phù hợp nhất từ hệ thống dành cho bạn:';
const RELAXED_FALLBACK_REPLY =
  'Hiện chưa có phòng khớp 100% và trợ lý AI đang phản hồi chậm. Dưới đây là các phòng trọ đã duyệt gần phù hợp nhất sau khi nới lỏng nhẹ điều kiện:';
const NO_MATCH_REPLY =
  'Hiện chưa có phòng trọ đã duyệt nào phù hợp với các tiêu chí của bạn. Bạn có thể thử nới rộng mức giá, khu vực hoặc dùng trang Tìm kiếm (/search) để lọc thêm nhé.';

const BASE_SYSTEM_PROMPT = [
  'Bạn là trợ lý AI của nền tảng tìm phòng trọ Roomify tại Việt Nam.',
  'Trả lời ngắn gọn, lịch sự, hữu ích bằng tiếng Việt (hoặc theo ngôn ngữ người dùng).',
  'Hỗ trợ người dùng cách tìm kiếm phòng trọ (/search), xem bản đồ, xem chi tiết phòng, lưu phòng yêu thích và sử dụng nền tảng Roomify.',
  'Không bao giờ bịa đặt thông tin phòng trọ, giá thuê, tình trạng phòng hoặc thông tin liên hệ chủ trọ (SĐT, email).',
  'Từ chối lịch sự các yêu cầu ngoài phạm vi Roomify như thanh toán/đặt cọc tiền thuê, soạn hợp đồng pháp lý ràng buộc hoặc tư vấn pháp luật, và hướng dẫn người dùng quay lại các tính năng tìm phòng của Roomify.',
].join(' ');

const CLARIFICATION_SYSTEM_PROMPT = [
  BASE_SYSTEM_PROMPT,
  'Người dùng muốn gợi ý phòng trọ nhưng chưa cung cấp đủ tiêu chí.',
  'Hãy hỏi lại ngắn gọn, thân thiện bằng tiếng Việt để xin thêm ít nhất: khu vực/quận hoặc trường học muốn ở gần và mức ngân sách dự kiến mỗi tháng.',
].join(' ');

const historyTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1, 'History content cannot be empty').max(2000),
}).strict();

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(1000),
  history: z.array(historyTurnSchema).max(10).default([]),
}).strict();

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function formatRecommendedListing(row) {
  return {
    id: String(row.id),
    title: row.title,
    price: Number(row.price),
    area: Number(row.area_m2),
    address: row.address,
    district: row.district,
    roomType: row.room_type_code
      ? { code: row.room_type_code, name: row.room_type_name }
      : null,
    thumbnailUrl: row.thumbnail_url || null,
  };
}

async function queryApprovedRecommendations(criteria) {
  const conditions = ["l.status = 'approved'"];
  const params = [];

  if (criteria.maxPrice !== null) {
    params.push(criteria.maxPrice);
    conditions.push(`l.price <= $${params.length}`);
  }
  if (criteria.minPrice !== null) {
    params.push(criteria.minPrice);
    conditions.push(`l.price >= $${params.length}`);
  }
  if (criteria.minAreaM2 !== null) {
    params.push(criteria.minAreaM2);
    conditions.push(`l.area_m2 >= $${params.length}`);
  }
  if (criteria.maxAreaM2 !== null) {
    params.push(criteria.maxAreaM2);
    conditions.push(`l.area_m2 <= $${params.length}`);
  }
  if (criteria.district) {
    params.push(`%${escapeLikePattern(criteria.district)}%`);
    conditions.push(`l.district ILIKE $${params.length} ESCAPE E'\\\\'`);
  }
  if (criteria.locationKeywords.length) {
    const locClauses = [];
    for (const kw of criteria.locationKeywords) {
      params.push(`%${escapeLikePattern(kw)}%`);
      const p = `$${params.length}`;
      locClauses.push(
        `(l.title ILIKE ${p} ESCAPE E'\\\\' OR l.address ILIKE ${p} ESCAPE E'\\\\' OR l.district ILIKE ${p} ESCAPE E'\\\\' OR EXISTS (SELECT 1 FROM nearby_places np WHERE np.listing_id = l.id AND np.name ILIKE ${p} ESCAPE E'\\\\'))`
      );
    }
    conditions.push(`(${locClauses.join(' OR ')})`);
  }
  if (criteria.roomType) {
    params.push(criteria.roomType);
    conditions.push(`rt.code = $${params.length} AND rt.is_active = true`);
  }
  if (criteria.amenityKeywords.length) {
    const normalizedAmenities = [...new Set(criteria.amenityKeywords.map((name) => name.toLowerCase()))];
    params.push(normalizedAmenities);
    const amNamesParam = `$${params.length}`;
    params.push(normalizedAmenities.length);
    const amCountParam = `$${params.length}`;
    conditions.push(`l.id IN (
      SELECT la.listing_id
      FROM listing_amenities la
      INNER JOIN amenities a ON a.id = la.amenity_id
      WHERE LOWER(a.name) = ANY(${amNamesParam}::text[])
      GROUP BY la.listing_id
      HAVING COUNT(DISTINCT LOWER(a.name)) = ${amCountParam}
    )`);
  }

  const where = conditions.join(' AND ');
  params.push(MAX_RECOMMENDATIONS);
  const limitParam = `$${params.length}`;

  const result = await query(
    `SELECT l.id, l.title, l.price, l.area_m2, l.address, l.district,
        rt.code AS room_type_code, rt.name AS room_type_name,
        (SELECT image.url
          FROM listing_images image
          WHERE image.listing_id = l.id
          ORDER BY image.is_cover DESC, image.sort_order ASC, image.id ASC
          LIMIT 1) AS thumbnail_url
      FROM listings l
      LEFT JOIN room_types rt ON rt.id = l.room_type_id
      WHERE ${where}
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT ${limitParam}`,
    params
  );

  return result.rows.map(formatRecommendedListing);
}

function relaxCriteriaStep1(criteria) {
  const hasNumericBounds =
    criteria.maxPrice !== null ||
    criteria.minPrice !== null ||
    criteria.minAreaM2 !== null ||
    criteria.maxAreaM2 !== null;

  if (!hasNumericBounds) return null;

  return {
    ...criteria,
    maxPrice: criteria.maxPrice !== null ? Math.round(criteria.maxPrice * 1.15) : null,
    minPrice: criteria.minPrice !== null ? Math.round(criteria.minPrice * 0.85) : null,
    minAreaM2: criteria.minAreaM2 !== null ? Math.round(criteria.minAreaM2 * 0.85 * 10) / 10 : null,
    maxAreaM2: criteria.maxAreaM2 !== null ? Math.round(criteria.maxAreaM2 * 1.15 * 10) / 10 : null,
  };
}

function relaxCriteriaStep2(criteria) {
  if (!criteria.amenityKeywords.length && criteria.roomType === null) {
    return null;
  }

  return {
    ...criteria,
    roomType: null,
    amenityKeywords: [],
  };
}

async function queryWithRelaxation(criteria) {
  const strictMatches = await queryApprovedRecommendations(criteria);
  if (strictMatches.length) {
    return { recommendedListings: strictMatches, relaxed: false };
  }

  const step1Criteria = relaxCriteriaStep1(criteria);
  if (step1Criteria) {
    const step1Matches = await queryApprovedRecommendations(step1Criteria);
    if (step1Matches.length) {
      return { recommendedListings: step1Matches, relaxed: true };
    }
  }

  const step2Base = step1Criteria || criteria;
  const step2Criteria = relaxCriteriaStep2(step2Base);
  if (step2Criteria) {
    const step2Matches = await queryApprovedRecommendations(step2Criteria);
    if (step2Matches.length) {
      return { recommendedListings: step2Matches, relaxed: true };
    }
  }

  return { recommendedListings: [], relaxed: false };
}

function buildGroundedPrompt(listings, relaxed = false) {
  const summaries = listings.map(
    (item, idx) =>
      `${idx + 1}. [ID ${item.id}] ${item.title} | Giá: ${item.price.toLocaleString('vi-VN')} VNĐ/tháng | Diện tích: ${item.area}m² | Địa chỉ: ${item.address}, ${item.district}${item.roomType ? ` | Loại: ${item.roomType.name}` : ''}`
  );

  const instruction = relaxed
    ? 'Hiện chưa có phòng khớp 100% tất cả tiêu chí, hệ thống đã tự động nới lỏng nhẹ điều kiện. Hãy thông báo rõ điều này và chỉ giới thiệu các phòng trọ ĐÃ DUYỆT gần phù hợp nhất dưới đây (không bịa thêm phòng, không thay đổi giá/diện tích, không nêu SĐT/email):'
    : 'Chỉ giới thiệu và giải thích dựa trên danh sách phòng trọ ĐÃ DUYỆT dưới đây từ hệ thống Roomify. Không tự bịa thêm phòng, không thay đổi giá hoặc diện tích, không đề cập thông tin liên hệ cá nhân:';

  return [BASE_SYSTEM_PROMPT, instruction, ...summaries].join('\n');
}

async function handleChat(input) {
  const parsed = chatRequestSchema.parse(input ?? {});
  const criteria = parseUserCriteria(parsed.message, parsed.history);

  if (criteria.intent === 'clarification') {
    const completion = await llmClient.generateCompletion({
      systemPrompt: CLARIFICATION_SYSTEM_PROMPT,
      message: parsed.message,
      history: parsed.history,
    });

    if (!completion || !completion.ok || !completion.text) {
      return {
        reply: CLARIFICATION_FALLBACK_REPLY,
        intent: 'clarification',
        relaxed: false,
        fallbackUsed: true,
        recommendedListings: [],
      };
    }

    return {
      reply: completion.text,
      intent: 'clarification',
      relaxed: false,
      fallbackUsed: false,
      recommendedListings: [],
    };
  }

  if (criteria.intent === 'recommendation') {
    const { recommendedListings, relaxed } = await queryWithRelaxation(criteria);

    if (!recommendedListings.length) {
      return {
        reply: NO_MATCH_REPLY,
        intent: 'recommendation',
        relaxed: false,
        fallbackUsed: false,
        recommendedListings: [],
      };
    }

    const completion = await llmClient.generateCompletion({
      systemPrompt: buildGroundedPrompt(recommendedListings, relaxed),
      message: parsed.message,
      history: parsed.history,
    });

    if (!completion || !completion.ok || !completion.text) {
      return {
        reply: relaxed ? RELAXED_FALLBACK_REPLY : RECOMMENDATION_FALLBACK_REPLY,
        intent: 'recommendation',
        relaxed,
        fallbackUsed: true,
        recommendedListings,
      };
    }

    return {
      reply: completion.text,
      intent: 'recommendation',
      relaxed,
      fallbackUsed: false,
      recommendedListings,
    };
  }

  const completion = await llmClient.generateCompletion({
    systemPrompt: BASE_SYSTEM_PROMPT,
    message: parsed.message,
    history: parsed.history,
  });

  if (!completion || !completion.ok || !completion.text) {
    return {
      reply: GENERAL_FALLBACK_REPLY,
      intent: 'general_chat',
      relaxed: false,
      fallbackUsed: true,
      recommendedListings: [],
    };
  }

  return {
    reply: completion.text,
    intent: 'general_chat',
    relaxed: false,
    fallbackUsed: false,
    recommendedListings: [],
  };
}

module.exports = {
  MAX_RECOMMENDATIONS,
  GENERAL_FALLBACK_REPLY,
  CLARIFICATION_FALLBACK_REPLY,
  RECOMMENDATION_FALLBACK_REPLY,
  RELAXED_FALLBACK_REPLY,
  NO_MATCH_REPLY,
  chatRequestSchema,
  queryApprovedRecommendations,
  handleChat,
};
