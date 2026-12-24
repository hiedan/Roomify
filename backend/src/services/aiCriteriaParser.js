const HOW_TO_PATTERNS = [
  /làm sao/i,
  /như thế nào/i,
  /hướng dẫn/i,
  /cách\s+(tìm|lưu|đăng|sử dụng|liên hệ|xem)/i,
  /how\s+(do|to|can)/i,
  /có hỗ trợ/i,
];

const RECOMMENDATION_CUE_PATTERNS = [
  /tìm\s*(phòng|trọ|chỗ ở|studio|căn hộ)/i,
  /kiếm\s*(phòng|trọ|chỗ ở|studio|căn hộ)/i,
  /gợi ý/i,
  /đề xuất/i,
  /tư vấn\s*(phòng|chỗ ở|thuê)/i,
  /so sánh\s*(phòng|trọ)/i,
  /cần\s*(thuê|tìm)\s*(phòng|trọ|studio|căn hộ)/i,
  /muốn\s*(thuê|tìm)\s*(phòng|trọ|studio|căn hộ)/i,
  /\brecommend/i,
  /\bsuggest\b/i,
  /\bfind\s+(a\s+)?(room|apartment|studio|boarding)/i,
];

const CLARIFICATION_CUE_PATTERNS = [
  /khu vực/i,
  /ngân sách/i,
  /tầm giá/i,
  /trường/i,
  /bao nhiêu/i,
  /area/i,
  /budget/i,
];

const DISTRICT_PATTERNS = [
  { regex: /(?:quận|quan|q\.?)\s*(1[0-2]|[1-9])(?!\d)/i, format: (m) => `Quận ${m[1]}` },
  { regex: /\bthủ đức\b|\bthu duc\b/i, format: () => 'Thủ Đức' },
  { regex: /\bbình thạnh\b|\bbinh thanh\b/i, format: () => 'Bình Thạnh' },
  { regex: /\bgò vấp\b|\bgo vap\b/i, format: () => 'Gò Vấp' },
  { regex: /\btân bình\b|\btan binh\b/i, format: () => 'Tân Bình' },
  { regex: /\btân phú\b|\btan phu\b/i, format: () => 'Tân Phú' },
  { regex: /\bphú nhuận\b|\bphu nhuan\b/i, format: () => 'Phú Nhuận' },
  { regex: /\bbình tân\b|\bbinh tan\b/i, format: () => 'Bình Tân' },
  { regex: /\bhóc môn\b|\bhoc mon\b/i, format: () => 'Hóc Môn' },
  { regex: /\bbình chánh\b|\bbinh chanh\b/i, format: () => 'Bình Chánh' },
  { regex: /\bnhà bè\b|\bnha be\b/i, format: () => 'Nhà Bè' },
  { regex: /\bcủ chi\b|\bcu chi\b/i, format: () => 'Củ Chi' },
  { regex: /\bcần giờ\b|\bcan gio\b/i, format: () => 'Cần Giờ' },
  { regex: /\bcầu giấy\b|\bcau giay\b/i, format: () => 'Cầu Giấy' },
  { regex: /\bđống đa\b|\bdong da\b/i, format: () => 'Đống Đa' },
  { regex: /\bhải bà trưng\b|\bhai bà trưng\b|\bhai ba trung\b/i, format: () => 'Hai Bà Trưng' },
  { regex: /\bthanh xuân\b|\bthanh xuan\b/i, format: () => 'Thanh Xuân' },
  { regex: /\bhoàng mai\b|\bhoang mai\b/i, format: () => 'Hoàng Mai' },
  { regex: /\bhà đông\b|\bha dong\b/i, format: () => 'Hà Đông' },
];

const KNOWN_LANDMARKS = [
  { regex: /bách khoa|bach khoa|hcmut/i, label: 'Bách Khoa' },
  { regex: /khoa học tự nhiên|khoa hoc tu nhien|\bkhtn\b|hcmus/i, label: 'Khoa học Tự nhiên' },
  { regex: /công nghệ thông tin|\buit\b/i, label: 'UIT' },
  { regex: /kinh tế|\bueh\b/i, label: 'Kinh tế' },
  { regex: /sư phạm|\bhcmue\b/i, label: 'Sư phạm' },
  { regex: /\bhutech\b/i, label: 'HUTECH' },
  { regex: /\bfpt\b/i, label: 'FPT' },
  { regex: /làng đại học|lang dai hoc/i, label: 'Làng Đại học' },
  { regex: /ngoại thương|\bftu\b/i, label: 'Ngoại thương' },
  { regex: /tôn đức thắng|ton duc thang|\btdtu\b/i, label: 'Tôn Đức Thắng' },
  { regex: /văn lang|van lang/i, label: 'Văn Lang' },
  { regex: /y dược|y duoc/i, label: 'Y Dược' },
];

const ROOM_TYPE_PATTERNS = [
  { regex: /\bstudio\b|căn hộ mini|can ho mini/i, code: 'studio' },
  { regex: /ở ghép|o ghep|phòng ghép|phong ghep|shared\s*room/i, code: 'shared_room' },
  { regex: /căn hộ|can ho|chung cư|chung cu|\bapartment\b/i, code: 'apartment' },
  { regex: /phòng trọ riêng|phong tro rieng|phòng riêng|phong rieng|private\s*room/i, code: 'private_room' },
];

const AMENITY_PATTERNS = [
  { regex: /máy lạnh|may lanh|điều hòa|điều hoà|dieu hoa|\bac\b/i, name: 'Máy lạnh' },
  { regex: /\bwifi\b|wi-fi/i, name: 'Wifi' },
  { regex: /chỗ để xe|cho de xe|gửi xe|gui xe|bãi xe|bai xe|\bparking\b/i, name: 'Chỗ để xe' },
  { regex: /gác lửng|gac lung|có gác|co gac|gác xép|gac xep|\bloft\b/i, name: 'Gác lửng' },
  { regex: /vệ sinh riêng|ve sinh rieng|wc riêng|wc rieng|toilet riêng|tolet riêng/i, name: 'Nhà vệ sinh riêng' },
  { regex: /máy giặt|may giat|\bwasher\b/i, name: 'Máy giặt' },
  { regex: /nóng lạnh|nong lanh|máy nước nóng|may nuoc nong|nước nóng|nuoc nong/i, name: 'Nóng lạnh' },
  { regex: /giờ giấc tự do|gio giac tu do|tự do giờ|không chung chủ|khong chung chu/i, name: 'Giờ giấc tự do' },
];

function parseNumericValue(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/\s+/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parsePriceAmount(numStr, unitStr) {
  const unit = (unitStr || '').toLowerCase().trim();
  if (unit === 'tr' || unit === 'triệu' || unit === 'trieu' || unit === 'm' || unit === 'million') {
    const val = parseNumericValue(numStr);
    return val ? Math.round(val * 1000000) : null;
  }
  if (unit === 'k' || unit === 'nghìn' || unit === 'nghin') {
    const val = parseNumericValue(numStr);
    return val ? Math.round(val * 1000) : null;
  }
  const digits = String(numStr).replace(/[.,\s]/g, '');
  const intVal = Number(digits);
  return Number.isInteger(intVal) && intVal >= 100000 ? intVal : null;
}

function extractPriceRange(text) {
  let minPrice = null;
  let maxPrice = null;

  // Range: "từ 3tr đến 5tr" or "3 - 5 triệu" or "3.5tr - 4.5tr"
  const rangeRegex = /(?:từ\s*)?(\d+(?:[.,]\d+)?)\s*(tr|triệu|trieu|m|k)?\s*(?:đến|den|tới|toi|-|~|to)\s*(\d+(?:[.,]\d+)?)\s*(tr|triệu|trieu|m|million|k|nghìn|nghin)/i;
  const rangeMatch = rangeRegex.exec(text);
  if (rangeMatch) {
    const unit2 = rangeMatch[4];
    const unit1 = rangeMatch[2] || unit2;
    minPrice = parsePriceAmount(rangeMatch[1], unit1);
    maxPrice = parsePriceAmount(rangeMatch[3], unit2);
    if (minPrice && maxPrice && minPrice > maxPrice) {
      [minPrice, maxPrice] = [maxPrice, minPrice];
    }
    return { minPrice, maxPrice };
  }

  // Max price: "dưới 4 triệu", "<= 3.5tr", "tầm 4tr", "khoảng 3,5tr", "tối đa 4 triệu", "under 4m"
  const maxRegex = /(?:dưới|duoi|<=|không quá|khong qua|tối đa|toi da|tầm|tam|khoảng|khoang|giá|gia|under|below|max|budget)\s*(\d+(?:[.,]\d+)?)\s*(tr|triệu|trieu|m|million|k|nghìn|nghin)/i;
  const maxMatch = maxRegex.exec(text);
  if (maxMatch) {
    maxPrice = parsePriceAmount(maxMatch[1], maxMatch[2]);
    return { minPrice, maxPrice };
  }

  // Min price: "trên 3 triệu", "từ 3tr"
  const minRegex = /(?:trên|tren|>=|từ|tu|tối thiểu|toi thieu|above|over|min)\s*(\d+(?:[.,]\d+)?)\s*(tr|triệu|trieu|m|million|k|nghìn|nghin)/i;
  const minMatch = minRegex.exec(text);
  if (minMatch) {
    minPrice = parsePriceAmount(minMatch[1], minMatch[2]);
    return { minPrice, maxPrice };
  }

  // Standalone million/vnd price: "3.5tr", "4 triệu", "3.500.000"
  const standaloneUnit = /(\d+(?:[.,]\d+)?)\s*(tr|triệu|trieu|million)/i.exec(text);
  if (standaloneUnit) {
    maxPrice = parsePriceAmount(standaloneUnit[1], standaloneUnit[2]);
    return { minPrice, maxPrice };
  }

  const standaloneVnd = /(\d{1,2}(?:[.,]\d{3}){2})\s*(?:vnđ|vnd|đ|d)?/i.exec(text);
  if (standaloneVnd) {
    maxPrice = parsePriceAmount(standaloneVnd[1], '');
  }

  return { minPrice, maxPrice };
}

function extractAreaRange(text) {
  let minAreaM2 = null;
  let maxAreaM2 = null;

  const rangeRegex = /(?:từ\s*)?(\d+(?:[.,]\d+)?)\s*(?:m2|m²|mét vuông)?\s*(?:đến|den|-|~|to)\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²|mét vuông)/i;
  const rangeMatch = rangeRegex.exec(text);
  if (rangeMatch) {
    minAreaM2 = parseNumericValue(rangeMatch[1]);
    maxAreaM2 = parseNumericValue(rangeMatch[2]);
    if (minAreaM2 && maxAreaM2 && minAreaM2 > maxAreaM2) {
      [minAreaM2, maxAreaM2] = [maxAreaM2, minAreaM2];
    }
    return { minAreaM2, maxAreaM2 };
  }

  const minRegex = /(?:trên|tren|>=|từ|tu|tối thiểu|toi thieu|rộng|ít nhất|at least|over|above|min)\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²|mét vuông)/i;
  const minMatch = minRegex.exec(text);
  if (minMatch) {
    minAreaM2 = parseNumericValue(minMatch[1]);
    return { minAreaM2, maxAreaM2 };
  }

  const maxRegex = /(?:dưới|duoi|<=|tối đa|toi da|under|below|max)\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²|mét vuông)/i;
  const maxMatch = maxRegex.exec(text);
  if (maxMatch) {
    maxAreaM2 = parseNumericValue(maxMatch[1]);
    return { minAreaM2, maxAreaM2 };
  }

  const standalone = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|mét vuông)/i.exec(text);
  if (standalone) {
    minAreaM2 = parseNumericValue(standalone[1]);
  }

  return { minAreaM2, maxAreaM2 };
}

function extractDistrict(text) {
  for (const item of DISTRICT_PATTERNS) {
    const match = item.regex.exec(text);
    if (match) {
      return item.format(match);
    }
  }
  return null;
}

function extractLocationKeywords(text, district) {
  const keywords = new Set();

  for (const landmark of KNOWN_LANDMARKS) {
    if (landmark.regex.test(text)) {
      keywords.add(landmark.label);
    }
  }

  // Generic "gần <place>" extraction, stopping before Vietnamese/English clause markers.
  // Avoid ASCII-only \b after accented words (e.g. "ở", "quận", "giá", "dưới") because JS \b fails on non-ASCII letters.
  const nearRegex = /(?:gần|gan|cạnh|canh|near)\s+(?:(?:đh|đại học|dai hoc|trường|truong)\s+)?([^,.;\n]+?)(?=\s+(?:ở|o|tại|tai|khu vực|khu vuc|quận|quan|q\.?\d|giá|gia|dưới|duoi|trên|tren|từ|tu|tầm|tam|khoảng|khoang|diện tích|dien tich|có|co|với|voi)(?=\s|$|[,.;\n])|[,.;\n]|$)/gi;
  let match = nearRegex.exec(text);
  while (match) {
    let candidate = match[1].trim().replace(/\s+/g, ' ');
    if (district) {
      const escapedDistrict = district.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      candidate = candidate.replace(new RegExp(`\\s+${escapedDistrict}$`, 'i'), '').trim();
    }
    if (
      candidate.length >= 2 &&
      candidate.length <= 60 &&
      (!district || candidate.toLowerCase() !== district.toLowerCase())
    ) {
      const alreadyCovered = [...keywords].some(
        (kw) => candidate.toLowerCase().includes(kw.toLowerCase()) || kw.toLowerCase().includes(candidate.toLowerCase())
      );
      if (!alreadyCovered) {
        keywords.add(candidate);
      }
    }
    match = nearRegex.exec(text);
  }

  return [...keywords];
}

function extractRoomType(text) {
  for (const item of ROOM_TYPE_PATTERNS) {
    if (item.regex.test(text)) {
      return item.code;
    }
  }
  return null;
}

function extractAmenities(text) {
  const amenities = [];
  for (const item of AMENITY_PATTERNS) {
    if (item.regex.test(text)) {
      amenities.push(item.name);
    }
  }
  return amenities;
}

function extractSingleTurn(text) {
  const { minPrice, maxPrice } = extractPriceRange(text);
  const { minAreaM2, maxAreaM2 } = extractAreaRange(text);
  const district = extractDistrict(text);
  const locationKeywords = extractLocationKeywords(text, district);
  const roomType = extractRoomType(text);
  const amenityKeywords = extractAmenities(text);
  return {
    minPrice,
    maxPrice,
    minAreaM2,
    maxAreaM2,
    district,
    locationKeywords,
    roomType,
    amenityKeywords,
  };
}

function hasAnyCriteria(c) {
  return Boolean(
    c.minPrice !== null ||
    c.maxPrice !== null ||
    c.minAreaM2 !== null ||
    c.maxAreaM2 !== null ||
    c.district !== null ||
    c.locationKeywords.length > 0 ||
    c.roomType !== null ||
    c.amenityKeywords.length > 0
  );
}

function matchesAny(text, patterns) {
  return patterns.some((re) => re.test(text));
}

function parseUserCriteria(message, history = []) {
  const currentText = String(message || '').trim();
  const isHowTo = matchesAny(currentText, HOW_TO_PATTERNS);
  const currentHasRecCue = !isHowTo && matchesAny(currentText, RECOMMENDATION_CUE_PATTERNS);

  // Check if recent history contains a recommendation or clarification context
  const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
  const historyHasRecContext = recentHistory.some((turn) => {
    if (turn.role === 'user') {
      return !matchesAny(turn.content, HOW_TO_PATTERNS) && matchesAny(turn.content, RECOMMENDATION_CUE_PATTERNS);
    }
    if (turn.role === 'assistant') {
      return matchesAny(turn.content, CLARIFICATION_CUE_PATTERNS);
    }
    return false;
  });

  const current = extractSingleTurn(currentText);
  const isRecommendationContext =
    !isHowTo && (currentHasRecCue || (historyHasRecContext && hasAnyCriteria(current)));

  if (!isRecommendationContext) {
    return {
      intent: 'general_chat',
      minPrice: null,
      maxPrice: null,
      minAreaM2: null,
      maxAreaM2: null,
      district: null,
      locationKeywords: [],
      roomType: null,
      amenityKeywords: [],
    };
  }

  // Merge criteria from recent user turns in history (newer turn overrides scalar values)
  const merged = {
    minPrice: null,
    maxPrice: null,
    minAreaM2: null,
    maxAreaM2: null,
    district: null,
    locationKeywords: [],
    roomType: null,
    amenityKeywords: [],
  };

  const userTexts = [
    ...recentHistory.filter((t) => t.role === 'user').map((t) => t.content),
    currentText,
  ];
  const locationSet = new Set();
  const amenitySet = new Set();

  for (const text of userTexts) {
    const turnCriteria = extractSingleTurn(text);
    if (turnCriteria.minPrice !== null) merged.minPrice = turnCriteria.minPrice;
    if (turnCriteria.maxPrice !== null) merged.maxPrice = turnCriteria.maxPrice;
    if (turnCriteria.minAreaM2 !== null) merged.minAreaM2 = turnCriteria.minAreaM2;
    if (turnCriteria.maxAreaM2 !== null) merged.maxAreaM2 = turnCriteria.maxAreaM2;
    if (turnCriteria.district !== null) merged.district = turnCriteria.district;
    if (turnCriteria.roomType !== null) merged.roomType = turnCriteria.roomType;
    for (const kw of turnCriteria.locationKeywords) locationSet.add(kw);
    for (const am of turnCriteria.amenityKeywords) amenitySet.add(am);
  }

  merged.locationKeywords = [...locationSet];
  merged.amenityKeywords = [...amenitySet];

  if (!hasAnyCriteria(merged)) {
    return {
      intent: 'clarification',
      ...merged,
    };
  }

  return {
    intent: 'recommendation',
    ...merged,
  };
}

module.exports = { parseUserCriteria };
