# AI Chat Assistant & Recommendations API Contract

**Feature**: [spec.md](../spec.md)  
**Data Model**: [data-model.md](../data-model.md)  
**Plan**: [plan.md](../plan.md)

This contract is the single source of truth for parallel implementation by **Backend (TV4)** and **Frontend (TV3)**.

All endpoints reside under `/api/v1`, use strict `camelCase` JSON property names, and return Roomify's standardized envelopes:
- **Success (`sendSuccess`)**: `{ "success": true, "data": <payload> }`
- **Error (`errorHandler`)**: `{ "success": false, "error": { "code": "<ERROR_CODE>", "message": "<Descriptive error text>" } }`

### Endpoint Summary

| Use Case | Method & Path | Auth Middleware | Primary Purpose |
|---|---|---|---|
| UC-11 & UC-12 | `POST /api/v1/ai/chat` | Public (none) | Send a natural-language chat message (with optional bounded session history) and receive a grounded AI reply plus `recommendedListings[]` sourced strictly from `approved` PostgreSQL listings. |

> **Security & Secret Boundary**: All external LLM HTTP calls execute exclusively on the Backend using server-side environment variables (`AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS` in `backend/.env`). No API keys, JWT tokens, user credentials, or landlord contact details (`phone`, `email`) are ever exposed to the frontend or forwarded to the external LLM.

---

## 1. `POST /api/v1/ai/chat` (UC-11 General Chat & UC-12 Grounded Recommendations)

Processes a user's natural-language message for either general rental/platform Q&A (UC-11) or room recommendation/comparison (UC-12).

### Request

- **Authentication**: None required (accessible to both unauthenticated Guests and signed-in users).
- **Headers**:
  ```http
  Content-Type: application/json
  ```
- **Body Schema (`application/json`, Zod `.strict()` — unknown keys rejected with `400 VALIDATION_ERROR`)**:
  ```json
  {
    "message": "Tìm phòng trọ dưới 4 triệu gần ĐH Bách Khoa Quận 10, trên 20m2, có máy lạnh và wifi",
    "history": [
      {
        "role": "user",
        "content": "Chào bạn, gợi ý phòng giúp mình nhé"
      },
      {
        "role": "assistant",
        "content": "Chào bạn! Bạn muốn tìm phòng ở khu vực/gần trường nào và tầm giá bao nhiêu mỗi tháng ạ?"
      }
    ]
  }
  ```

| Field | Type | Required | Validation Rules |
|---|---|:---:|---|
| `message` | string | Yes | Trimmed; 1 to 1000 characters. Empty or whitespace-only strings are rejected with `400 VALIDATION_ERROR`. |
| `history` | array[object] | No | Optional array of 0 to 10 prior conversation turns. Defaults to `[]`. |
| `history[].role` | string | Yes (if item present) | Must be `'user'` or `'assistant'`. |
| `history[].content` | string | Yes (if item present) | Trimmed; 1 to 2000 characters. |

---

### Responses

#### 1.1 Success — UC-11 General Chat (`200 OK`)
```json
{
  "success": true,
  "data": {
    "reply": "Bạn có thể vào trang Tìm kiếm (/search), chọn khu vực Thủ Đức và đặt mức giá tối đa phù hợp để lọc nhanh các phòng trọ đã được duyệt trên Roomify.",
    "intent": "general_chat",
    "relaxed": false,
    "fallbackUsed": false,
    "recommendedListings": []
  }
}
```

#### 1.2 Success — UC-12 Grounded Room Recommendations (`200 OK`)
```json
{
  "success": true,
  "data": {
    "reply": "Dưới đây là các phòng trọ đã duyệt phù hợp với yêu cầu dưới 4 triệu, trên 20m², có máy lạnh và wifi gần khu vực Quận 10 / ĐH Bách Khoa:",
    "intent": "recommendation",
    "relaxed": false,
    "fallbackUsed": false,
    "recommendedListings": [
      {
        "id": "101",
        "title": "Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM",
        "price": 3500000,
        "area": 25.5,
        "address": "268 Lý Thường Kiệt, Phường 14",
        "district": "Quận 10",
        "roomType": {
          "code": "private_room",
          "name": "Phòng trọ riêng"
        },
        "thumbnailUrl": "https://example.com/photos/room-main.jpg"
      }
    ]
  }
}
```

#### 1.3 Success — UC-12 Clarification Needed (`200 OK`, Alternative Flow 2a)
When the user asks for room recommendations without enough criteria (e.g., *"Gợi ý phòng trọ cho mình"*):
```json
{
  "success": true,
  "data": {
    "reply": "Để gợi ý phòng phù hợp nhất, bạn cho mình biết khu vực hoặc trường học bạn muốn ở gần và ngân sách tối đa mỗi tháng nhé!",
    "intent": "clarification",
    "relaxed": false,
    "fallbackUsed": false,
    "recommendedListings": []
  }
}
```

#### 1.4 Success — UC-12 Relaxed Alternatives (`200 OK`, Alternative Flow 3a)
When strict criteria match 0 `approved` rows, but relaxed criteria (`+15%` price / `-15%` area / relaxed secondary filters) find close `approved` rooms:
```json
{
  "success": true,
  "data": {
    "reply": "Hiện chưa có phòng khớp 100% với tất cả tiêu chí của bạn, nhưng mình đã nới lỏng nhẹ điều kiện và tìm thấy các phòng đã duyệt gần phù hợp nhất:",
    "intent": "recommendation",
    "relaxed": true,
    "fallbackUsed": false,
    "recommendedListings": [
      {
        "id": "108",
        "title": "Phòng trọ mới xây Quận 10 gần Lý Thường Kiệt",
        "price": 4300000,
        "area": 22,
        "address": "120 Tô Hiến Thành, Phường 15",
        "district": "Quận 10",
        "roomType": {
          "code": "private_room",
          "name": "Phòng trọ riêng"
        },
        "thumbnailUrl": "https://example.com/photos/room-108.jpg"
      }
    ]
  }
}
```

#### 1.5 Success — Graceful Fallback on LLM Timeout/Error (`200 OK`, UC-11 6a & UC-12 4a)
- **UC-11 General Chat Fallback** (`recommendedListings: []`):
  ```json
  {
    "success": true,
    "data": {
      "reply": "Xin lỗi, trợ lý AI hiện đang bận. Vui lòng thử lại sau.",
      "intent": "general_chat",
      "relaxed": false,
      "fallbackUsed": true,
      "recommendedListings": []
    }
  }
  ```
- **UC-12 Recommendation Fallback** (PostgreSQL matched `approved` listings, LLM timed out):
  ```json
  {
    "success": true,
    "data": {
      "reply": "Trợ lý AI hiện đang phản hồi chậm, dưới đây là các phòng trọ đã duyệt phù hợp nhất từ hệ thống dành cho bạn:",
      "intent": "recommendation",
      "relaxed": false,
      "fallbackUsed": true,
      "recommendedListings": [
        {
          "id": "101",
          "title": "Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM",
          "price": 3500000,
          "area": 25.5,
          "address": "268 Lý Thường Kiệt, Phường 14",
          "district": "Quận 10",
          "roomType": {
            "code": "private_room",
            "name": "Phòng trọ riêng"
          },
          "thumbnailUrl": "https://example.com/photos/room-main.jpg"
        }
      ]
    }
  }
  ```

### Response Field Guarantees

| Field | Type | Guarantee |
|---|---|---|
| `reply` | string | Non-empty user-facing response text (never exposes stack traces or provider secrets). |
| `intent` | `'general_chat' \| 'recommendation' \| 'clarification'` | Indicates how the backend handled the turn. |
| `relaxed` | boolean | `true` only when secondary criteria were relaxed to find close `approved` alternatives. |
| `fallbackUsed` | boolean | `true` when deterministic Vietnamese fallback copy was used due to LLM error/timeout/unconfigured key. |
| `recommendedListings` | array (0..5 items) | Sourced **exclusively** from PostgreSQL rows where `status = 'approved'`. Each item contains `id`, `title`, `price`, `area`, `address`, `district`, `roomType`, `thumbnailUrl`. **Never** contains `phone`, `email`, `ownerId`, or `rejectReason`. |

---

### Error Responses

#### Error: `400 Bad Request` (Empty message, oversized input, invalid history, unknown keys, or malformed JSON)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "message: Message cannot be empty"
  }
}
```

#### Error: `500 Internal Server Error` (Unexpected database failure)
```json
{
  "success": false,
  "error": {
    "code": "INTERNAL",
    "message": "Internal server error"
  }
}
```

---

## 2. Server-Side Environment Configuration (`backend/.env.example`)

| Variable | Required | Default | Description |
|---|:---:|---|---|
| `AI_API_KEY` | Optional in local dev (triggers graceful fallback if unset) | *(empty)* | Server-side LLM provider API key (e.g., Gemini API key). Stored strictly in `backend/.env`; never committed and never exposed to `frontend/`. |
| `AI_MODEL` | No | `gemini-2.0-flash` | Target LLM model identifier used by `backend/src/services/llmClient.js`. |
| `AI_TIMEOUT_MS` | No | `8000` | Maximum wait time (ms) before aborting an external LLM HTTP request and returning the Vietnamese fallback response. |
