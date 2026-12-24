# Research & Technical Decisions: AI Chat Assistant & Grounded Room Recommendations

**Feature**: [spec.md](./spec.md)  
**Plan**: [plan.md](./plan.md)  
**Date**: 2026-12-06

---

## 1. Backend-Only LLM Integration & Secret Management

- **Decision**: Integrate the external LLM service (Google Gemini Generative Language REST API, configurable via `AI_API_KEY`, `AI_MODEL`, and `AI_TIMEOUT_MS` in `backend/.env`) exclusively inside the Node.js Backend (`backend/src/services/llmClient.js`) using Node 18+'s native `fetch` API with `AbortController` timeouts.
- **Rationale**:
  - Guarantees the LLM API key is never bundled into the Vite/React SPA or exposed to browser DevTools (Constitution Principle V).
  - Using native `fetch` + `AbortController` avoids adding heavy third-party SDK dependencies (Constitution Principle II) and makes unit/integration mocking trivial via dependency injection or Jest spies.
  - Enforcing a strict server-side timeout (default `8000ms`, configurable via `AI_TIMEOUT_MS`) ensures the API responds well within the 5–10s UX budget and triggers deterministic Vietnamese fallback paths reliably when the external provider stalls.
- **Alternatives Considered**:
  - *Calling Gemini/LLM directly from React frontend*: Rejected due to severe API key exposure risk and inability to ground recommendations in PostgreSQL `approved` rows server-side.
  - *Installing a vendor-specific SDK package*: Unnecessary for a single `generateContent` JSON HTTPS call; native `fetch` keeps the provider adapter thin and replaceable.

---

## 2. Deterministic Natural-Language Criteria Extraction + Grounded RAG Pipeline (UC-12)

- **Decision**: Implement a two-stage server-side pipeline in `backend/src/services/aiAssistantService.js`:
  1. **Deterministic Intent & Criteria Parser (`aiCriteriaParser.js`)**: Analyzes the current `message` (and recent `history` when replying to a clarifying turn) using Vietnamese + English rental regex/dictionary rules to classify `intent` (`general_chat`, `recommendation`, `clarification`) and extract `maxPrice`, `minPrice`, `minAreaM2`, `maxAreaM2`, `district`, `locationKeywords` (including university/landmark aliases like `"Bách Khoa"`, `"KHTN"`, `"Thủ Đức"`, `"Quận 10"`), `roomType`, and `amenityNames`.
  2. **Strict Approved-Only PostgreSQL Query + Deterministic Relaxation**: Queries PostgreSQL (`listings` with `status = 'approved'`) using parameterized SQL, returning up to 5 top matching listings (`ORDER BY created_at DESC, id DESC`). If 0 rows match strict criteria, automatically relaxes secondary constraints in ordered steps (Step 1: expand `maxPrice` by +15% and relax `minAreaM2` by -15%; Step 2: drop optional amenity filters while retaining location/budget; Step 3: broaden location match across `title`/`address`/`district`), always keeping `status = 'approved'`.
  3. **Grounded LLM Synthesis with Resilient Fallback**: Sends only the sanitized prompt, bounded history, and compact public summaries of the retrieved `approved` listings to `llmClient.js`. If the LLM succeeds, returns `{ reply, intent, relaxed, fallbackUsed: false, recommendedListings }`. If the LLM times out, fails, or `AI_API_KEY` is missing, returns deterministic Vietnamese fallback copy with `fallbackUsed: true` **and still returns the PostgreSQL-matched `recommendedListings`**.
- **Rationale**:
  - Because extraction and database retrieval do not strictly depend on an external LLM round-trip, UC-12 can **always** deliver database-backed `recommendedListings` cards even during a complete LLM outage (fulfilling UC-12 Alternative Flow 4a).
  - Grounding `recommendedListings` strictly from PostgreSQL rows makes fabricated listings, invented prices, or `pending`/`rejected` leakage structurally impossible (Constitution Principle V).
- **Alternatives Considered**:
  - *Pure LLM tool-calling / JSON extraction before DB query*: Rejected as the sole mechanism because an LLM timeout during extraction would prevent the DB fallback from returning `recommendedListings`.

---

## 3. Session Chat History & Zero Schema Changes

- **Decision**: Maintain conversation history in the client browser session (`sessionStorage` / React state inside `AiChatWidget.jsx`) and send a bounded window of recent turns (`history`, max 10 items) with each `POST /api/v1/ai/chat` request. Do not add new PostgreSQL tables.
- **Rationale**:
  - Matches `UseCaseSpecification.md` UC-11 Postcondition 5.1 (*"chat history is maintained for the duration of the current session"*) and allows unauthenticated Guests to converse seamlessly without needing a server-side session store or `users` foreign key.
  - Keeps database schema invariant with zero migration risk.
- **Alternatives Considered**:
  - *Persisting chat logs in a new `chat_messages` table*: Rejected because Guests have no `user_id` and persistent cross-device chat history is outside UC-11/UC-12 scope.

---

## 4. Parallel Backend (TV4) & Frontend (TV3) Alignment

- **Decision**: Lock `POST /api/v1/ai/chat` with exact `camelCase` request/response schemas in `contracts/ai-assistant-api.md`, explicitly exposing `recommendedListings[]` with `{ id, title, price, area, address, district, roomType, thumbnailUrl }`.
- **Rationale**:
  - TV4 (Backend) can build the parser, PostgreSQL retrieval/relaxation queries, `llmClient`, and Jest/Supertest tests (with mocked LLM responses + timeout simulations) against the contract.
  - TV3 (Frontend) can build the floating `AiChatWidget.jsx`, `RecommendedListingCard.jsx`, and `aiApi.js` concurrently with zero schema mismatch.
