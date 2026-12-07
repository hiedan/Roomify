# Quickstart & Validation Guide: AI Chat Assistant & Grounded Room Recommendations

**Feature**: [spec.md](./spec.md)  
**Plan**: [plan.md](./plan.md)  
**API Contract**: [contracts/ai-assistant-api.md](./contracts/ai-assistant-api.md)  
**Data Model**: [data-model.md](./data-model.md)

This guide defines runnable verification commands and end-to-end validation scenarios for **UC-11 (Chat with AI Assistant)** and **UC-12 (Get Listing Recommendations)**.

---

## 1. Prerequisites

1. Node.js 18+ and npm installed.
2. Backend `.env` configured with `DATABASE_URL`, `TEST_DATABASE_URL`, `TEST_SUPABASE_PROJECT_REF`, `JWT_SECRET`, and optional `AI_API_KEY` / `AI_MODEL` / `AI_TIMEOUT_MS` (never commit real secrets; leaving `AI_API_KEY` empty allows testing deterministic fallback paths).
3. Existing database migrations applied (no new migrations required).

---

## 2. Automated Verification Commands

### Backend (TV4)
Run from `backend/`:
```powershell
npm.cmd run lint
npm.cmd run test:unit
npm.cmd test -- --runInBand
```

### Frontend (TV3)
Run from `frontend/`:
```powershell
npm.cmd run lint
npm.cmd run build
```

---

## 3. End-to-End Validation Scenarios

### Scenario A — UC-11: Floating Chat, Empty Input Blocking & General Fallback
1. Open `http://localhost:5173/search` as an unauthenticated **Guest** (and repeat as a signed-in user).
2. Click the floating AI chat icon in the bottom-right corner:
   - **Expected**: Chat window opens with a Vietnamese welcome message.
3. Leave the input blank or enter `"   "` and click Send / press Enter:
   - **Expected**: Send is blocked on the frontend; sending `{ "message": "   " }` directly to `POST /api/v1/ai/chat` returns `400 VALIDATION_ERROR`.
4. Send `"Làm sao để tìm phòng giá rẻ ở Thủ Đức?"`:
   - **Expected**: User bubble appears, typing indicator displays while waiting, and `200 OK` returns `{ reply, intent: "general_chat", relaxed: false, fallbackUsed: false, recommendedListings: [] }`.
5. Simulate LLM timeout/error (or unset `AI_API_KEY`) and send a general question:
   - **Expected**: `200 OK` with `fallbackUsed: true`, friendly Vietnamese fallback message (`"Xin lỗi, trợ lý AI hiện đang bận. Vui lòng thử lại sau."`), and prior session messages remain intact.

### Scenario B — UC-12: Grounded Recommendations & Strict Approved-Only Isolation
1. Seed PostgreSQL with `approved`, `pending`, and `rejected` listings matching `"Quận 10"` and price `<= 4000000`.
2. Send `"Tìm phòng dưới 4 triệu ở Quận 10, diện tích trên 20m2, có máy lạnh và wifi"` to `POST /api/v1/ai/chat`:
   - **Expected**: `200 OK` with `intent: "recommendation"`, grounded `reply`, and `recommendedListings[]` containing **only** `approved` listings (each having `id`, `title`, `price`, `area`, `address`, `thumbnailUrl`).
   - **Verify Zero Leakage**: 0 `pending`/`rejected` listings; 0 `phone`/`email`/`rejectReason` fields anywhere in the response.
3. Click **View Details** on a rendered recommendation card in the chat widget:
   - **Expected**: Navigates directly to `/listings/:id` (UC-08).

### Scenario C — UC-12 Alternative Flows (Clarification, Relaxation & LLM Timeout DB Fallback)
1. **Clarification (2a)**: Send `"Gợi ý phòng trọ cho mình với"`:
   - **Expected**: `200 OK`, `intent: "clarification"`, `recommendedListings: []`, and `reply` asks for preferred area/school and monthly budget.
2. **Constraint Relaxation (3a)**: Send strict criteria with 0 exact `approved` matches where an `approved` listing exists within `+15%` budget:
   - **Expected**: `200 OK`, `intent: "recommendation"`, `relaxed: true`, `recommendedListings` contains the closest `approved` alternative(s), and `reply` notes that constraints were relaxed.
3. **No Match After Relaxation**: Send criteria matching 0 `approved` listings even after relaxation:
   - **Expected**: `200 OK`, `recommendedListings: []`, and `reply` advises broadening criteria or using `/search`.
4. **LLM Timeout Fallback (4a)**: Simulate an LLM timeout on a valid recommendation query that matches `approved` listings in PostgreSQL:
   - **Expected**: `200 OK`, `fallbackUsed: true`, friendly Vietnamese fallback `reply`, and `recommendedListings` **still populated** with the PostgreSQL-matched `approved` rooms.

### Scenario D — Secret Isolation Audit
1. Run `npm.cmd run build` in `frontend/` and inspect the generated bundle (`frontend/dist/`):
   - **Expected**: Zero occurrences of `AI_API_KEY` or any LLM provider secret; browser DevTools Network tab shows requests going exclusively to `/api/v1/ai/chat`, never directly to an external LLM endpoint.
