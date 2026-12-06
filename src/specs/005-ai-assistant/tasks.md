---
description: "Implementation tasks for AI Chat Assistant (UC-11) and Grounded Room Recommendations (UC-12)"
---

# Tasks: AI Chat Assistant & Grounded Room Recommendations

**Input**: Design documents from `src/specs/005-ai-assistant/`

**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [API contract](./contracts/ai-assistant-api.md), and [quickstart.md](./quickstart.md)

---

## Team Ownership and Conflict Avoidance

To maximize parallel velocity and avoid Git merge conflicts, file ownership is strictly segregated into two parallel tracks:

| Track / Owner | Role & Assigned Scope | Exclusive File Ownership | Prohibited Areas |
|---|---|---|---|
| **TV4 (Backend Track)** | Backend REST API, PostgreSQL Grounding Queries, Backend-Only LLM Integration & Jest/Supertest Tests (with Mocked LLM) | `backend/.env.example`<br>`backend/src/config.js`<br>`backend/src/app.js`<br>`backend/src/routes/aiRoutes.js`<br>`backend/src/controllers/aiController.js`<br>`backend/src/services/aiCriteriaParser.js`<br>`backend/src/services/llmClient.js`<br>`backend/src/services/aiAssistantService.js`<br>`backend/tests/aiAssistant.unit.test.js`<br>`backend/tests/aiAssistant.integration.test.js` | Strictly NO edits to `frontend/` files.<br>Strictly NO new database migrations.<br>Never commit real `AI_API_KEY` values to Git. |
| **TV3 (Frontend Track)** | Floating AI Chat Widget, Recommended Listing Cards, Session History & API Client | `frontend/src/App.jsx`<br>`frontend/src/api/aiApi.js`<br>`frontend/src/components/AiChatWidget.jsx`<br>`frontend/src/components/RecommendedListingCard.jsx`<br>`frontend/src/styles.css` | Strictly NO edits to `backend/` files.<br>Strictly NO external LLM API keys or direct LLM HTTP calls from browser code. |
| **Both (TV4 & TV3)** | Shared API Contract & Verification | `src/specs/005-ai-assistant/contracts/ai-assistant-api.md` (Coordinate before any contract change) | Strictly adhere to `POST /api/v1/ai/chat` `camelCase` envelopes and `recommendedListings[]` shape. |

---

## Format Guidelines

Every task strictly adheres to the Spec-Kit checklist format:
- Checkbox: `- [ ]`
- Task ID: Sequential numbering (`T001`, `T002`, `T003`...)
- `[P]` Marker: Parallelizable task (independent files, no dependency on incomplete tasks)
- `[Story]` Label: Target user story (`[US1]` = UC-11 Floating Chat, `[US2]` = UC-12 Grounded Recommendations, `[US3]` = UC-12 Clarification, Relaxation & LLM Fallback) — omitted for Setup, Foundational, and Polish phases
- Description: Concrete action with exact repository-relative file path and assigned track (`TV4` or `TV3`)

---

## Phase 1: Setup & Shared Infrastructure

**Purpose**: Lock the `POST /api/v1/ai/chat` contract, configure backend-only LLM environment placeholders, and initialize test/client stubs so TV4 and TV3 can work simultaneously.

- [ ] T001 Confirm and freeze request (`message`, `history`) and response (`reply`, `intent`, `relaxed`, `fallbackUsed`, `recommendedListings[]` with `id`, `title`, `price`, `area`, `address`, `district`, `roomType`, `thumbnailUrl`) schemas in `src/specs/005-ai-assistant/contracts/ai-assistant-api.md` (Owner: TV4 & TV3).
- [ ] T002 [P] Add placeholder server-side LLM configuration variables (`AI_API_KEY=`, `AI_MODEL=gemini-2.0-flash`, `AI_TIMEOUT_MS=8000`) to `backend/.env.example` and export `ai: { apiKey, model, timeoutMs }` from `backend/src/config.js` without committing any secret (Owner: TV4).
- [ ] T003 [P] Create the frontend AI chat API client module stub implementing `sendAiChatMessage({ message, history }, signal)` against `POST /api/v1/ai/chat` with `{ success, data }` envelope validation and `ApiError` handling in `frontend/src/api/aiApi.js` (Owner: TV3).

---

## Phase 2: Foundational Prerequisites (Blocking)

**Purpose**: Establish backend LLM client + route mounting and frontend global floating widget mounting before story implementation begins.

**⚠️ CRITICAL**: Complete Phase 2 before starting user story tasks.

- [ ] T004 Implement the backend-only external LLM adapter `generateCompletion({ systemPrompt, message, history })` using Node 18+ native `fetch` and `AbortController` timeout (`config.ai.timeoutMs`), returning structured error/timeout outcomes without exposing `AI_API_KEY`, in `backend/src/services/llmClient.js` (Owner: TV4; depends on T002).
- [ ] T005 [P] Mount `/api/v1/ai` in `backend/src/app.js` pointing to a new public Express router in `backend/src/routes/aiRoutes.js` with strict Zod request schema (`message` trimmed 1–1000 chars, `history` optional array of 0–10 `{ role: 'user' | 'assistant', content: 1..2000 chars }`, `.strict()`) (Owner: TV4; depends on T001).
- [ ] T006 [P] Mount the global floating `<AiChatWidget />` component inside `AppShell` in `frontend/src/App.jsx` so it is accessible to both unauthenticated Guests and authenticated users across all routes (Owner: TV3; depends on T003).

**Checkpoint**: Foundation ready — TV4 (Backend) and TV3 (Frontend) can implement US1, US2, and US3 in parallel.

---

## Phase 3: User Story 1 — Chat with Floating AI Assistant (UC-11, Priority: P1) 🎯 MVP

**Goal**: Both Guests and authenticated users can open the floating bottom-right AI chat widget, receive a welcome message, send non-empty rental/platform questions, see a typing indicator, keep session history, and get a friendly Vietnamese fallback message on LLM timeout/error.

**Independent Test**: Open `/search` as a Guest and as a signed-in user; expand the floating widget; verify empty/whitespace input is blocked on frontend and rejected with `400 VALIDATION_ERROR` on `POST /api/v1/ai/chat`; send a general question with mocked LLM success and verify `200 OK` `{ reply, intent: 'general_chat', recommendedListings: [] }`; simulate an LLM timeout/error and verify `200 OK` with `fallbackUsed: true` and Vietnamese fallback copy while preserving session history.

### Backend Track — TV4 (API, LLM Integration & Jest/Supertest with Mocked LLM)

- [ ] T007 [P] [US1] Add Jest unit tests (mocking `llmClient.generateCompletion`) in `backend/tests/aiAssistant.unit.test.js` covering strict input validation (rejecting empty/whitespace `message`, `message > 1000` chars, `history > 10` items, unknown body keys), general chat prompt construction (verifying no credentials/JWTs/PII are sent), and Vietnamese fallback message on LLM timeout, HTTP 5xx, or missing `AI_API_KEY` (Owner: TV4).
- [ ] T008 [P] [US1] Add Supertest integration tests (with mocked `llmClient`) for `POST /api/v1/ai/chat` in `backend/tests/aiAssistant.integration.test.js` verifying public Guest access (`200 OK`), `400 VALIDATION_ERROR` on empty/whitespace or invalid payloads, general chat response envelope (`intent: 'general_chat'`, `fallbackUsed: false`, `recommendedListings: []`), and graceful Vietnamese fallback (`200 OK`, `fallbackUsed: true`) on mocked LLM timeout/error (Owner: TV4).
- [ ] T009 [US1] Implement `handleChat({ message, history })` general-chat flow, Zod `.strict()` payload validation, scope-boundary system prompt (no payments/legal contracts/fabricated facts), and Vietnamese fallback handling in `backend/src/services/aiAssistantService.js` (Owner: TV4; depends on T004, T007, T008).
- [ ] T010 [US1] Implement `chat` controller handler in `backend/src/controllers/aiController.js` returning `sendSuccess(res, result)` and register `router.post('/chat', controller.chat)` in `backend/src/routes/aiRoutes.js` (Owner: TV4; depends on T005, T009).

### Frontend Track — TV3 (Floating Chat Widget & API Integration)

- [ ] T011 [P] [US1] Complete `sendAiChatMessage({ message, history }, signal)` in `frontend/src/api/aiApi.js` to POST `{ message, history }` to `/api/v1/ai/chat`, validate `{ reply, intent, relaxed, fallbackUsed, recommendedListings }`, and surface friendly Vietnamese network error fallback on transport failure (Owner: TV3; depends on T003).
- [ ] T012 [US1] Build `AiChatWidget` in `frontend/src/components/AiChatWidget.jsx` with a floating bottom-right toggle button, expandable chat drawer, initial Vietnamese welcome message, empty/whitespace Send blocking (disabled button + ignored Enter), typing/loading indicator, duplicate-submit prevention while in flight, and `sessionStorage`-backed session conversation history (Owner: TV3; depends on T006, T011).
- [ ] T013 [US1] Add responsive desktop and mobile styles for the floating AI toggle button, expandable chat drawer, user/assistant message bubbles, and typing indicator animation in `frontend/src/styles.css` (Owner: TV3; depends on T012).

**Checkpoint**: User Story 1 (UC-11 MVP) is independently testable end-to-end.

---

## Phase 4: User Story 2 — Get Grounded Room Recommendations from Natural Language (UC-12, Priority: P1)

**Goal**: Detect room-search intent from Vietnamese/English natural language (budget, district/area/university, floor area, room type, amenities), query **strictly `approved`** PostgreSQL listings, return a grounded AI explanation alongside `recommendedListings[]`, and render clickable room cards in the chat thread.

**Independent Test**: Seed `Roomify-Test` with `approved`, `pending`, and `rejected` listings; call `POST /api/v1/ai/chat` (with mocked LLM) using a natural-language search query; verify `recommendedListings[]` contains only matching `approved` rows (`id`, `title`, `price`, `area`, `address`, `district`, `roomType`, `thumbnailUrl`), 0% `pending`/`rejected`, 0% landlord `phone`/`email`; verify clicking a card in `AiChatWidget` navigates to `/listings/:id`.

### Backend Track — TV4 (Parser, Approved-Only PG Retrieval & Jest/Supertest with Mocked LLM)

- [ ] T014 [P] [US2] Add Jest unit tests in `backend/tests/aiAssistant.unit.test.js` covering Vietnamese natural-language extraction in `aiCriteriaParser.js`: budget (`"3tr"`, `"3.5 triệu"`, `"dưới 4 triệu"`), floor area (`"20m2"`, `"trên 25 m²"`), districts/universities (`"Quận 10"`, `"Thủ Đức"`, `"Bách Khoa"`), room types (`private_room`, `shared_room`, `studio`, `apartment`), and amenities (`"máy lạnh"`, `"wifi"`, `"gác lửng"`), plus multi-turn history merging (Owner: TV4).
- [ ] T015 [P] [US2] Add Supertest integration tests (against `Roomify-Test` with mocked `llmClient`) in `backend/tests/aiAssistant.integration.test.js` verifying `intent: 'recommendation'`, strict exclusion of `pending` and `rejected` listings from both the LLM prompt context and `recommendedListings[]`, exact card fields (`id`, `title`, `price`, `area`, `address`, `district`, `roomType`, `thumbnailUrl`), cap of 5 cards, and zero `phone`/`email`/`ownerId`/`rejectReason` leakage (Owner: TV4).
- [ ] T016 [US2] Implement `parseUserCriteria(message, history)` in `backend/src/services/aiCriteriaParser.js` to classify `intent` (`general_chat`, `recommendation`, `clarification`) and extract `maxPrice`, `minPrice`, `minAreaM2`, `maxAreaM2`, `district`, `locationKeywords`, `roomType`, and `amenityKeywords` deterministically (Owner: TV4; depends on T014).
- [ ] T017 [US2] Extend `backend/src/services/aiAssistantService.js` to execute parameterized PostgreSQL queries strictly filtered by `l.status = 'approved'` (joining `listing_images` for cover `thumbnailUrl`, `room_types`, `amenities`/`listing_amenities`, and `nearby_places`), cap to top 5 rows (`ORDER BY l.created_at DESC, l.id DESC`), pass only compact sanitized public summaries to `llmClient.generateCompletion`, and return `{ reply, intent: 'recommendation', relaxed: false, fallbackUsed: false, recommendedListings }` (Owner: TV4; depends on T009, T015, T016).

### Frontend Track — TV3 (Recommendation Cards & Chat Thread Integration)

- [ ] T018 [P] [US2] Build `RecommendedListingCard` in `frontend/src/components/RecommendedListingCard.jsx` rendering `thumbnailUrl` (with image fallback), `title`, formatted monthly `price` (VND), `area` ($\text{m}^2$), `address`/`district`, optional `roomType` badge, and a **View Details** `<Link>` to `/listings/${listing.id}` (Owner: TV3).
- [ ] T019 [US2] Render `recommendedListings[]` cards inside assistant message bubbles in `frontend/src/components/AiChatWidget.jsx` and add compact card layout styles in `frontend/src/styles.css` (Owner: TV3; depends on T012, T018).

**Checkpoint**: User Story 2 (UC-12) delivers grounded `approved`-only recommendations with clickable room cards end-to-end.

---

## Phase 5: User Story 3 — Clarification, Automatic Constraint Relaxation & LLM Timeout DB Fallback (UC-12 Alt Flows, Priority: P2)

**Goal**: Ask clarifying questions for vague room requests, automatically relax secondary criteria when strict queries return 0 `approved` matches, and still return PostgreSQL-matched `recommendedListings[]` with friendly Vietnamese fallback copy if the LLM times out or fails.

**Independent Test**: Run mocked-LLM integration tests for: (1) vague prompt (*"Gợi ý phòng giúp mình"*) -> `intent: 'clarification'`, `recommendedListings: []`; (2) strict query with 0 exact matches but a close `+15%` price `approved` listing -> `relaxed: true` with close alternatives; (3) zero matches even after relaxation -> `recommendedListings: []` + suggestion to use `/search`; (4) mocked LLM timeout on a valid recommendation query -> `200 OK`, `fallbackUsed: true`, Vietnamese fallback `reply`, and non-empty DB-sourced `recommendedListings[]`.

### Backend Track — TV4 (Relaxation Pipeline, Fallback Logic & Jest/Supertest with Mocked LLM)

- [ ] T020 [P] [US3] Add Jest unit tests in `backend/tests/aiAssistant.unit.test.js` covering vague-request detection (`intent: 'clarification'`), deterministic 2-step constraint relaxation (`+15%` `maxPrice` / `-15%` `minAreaM2`, then dropping secondary amenities/roomType while keeping `status = 'approved'`), zero-match messaging, and UC-12 DB-backed fallback when `llmClient` rejects or times out (Owner: TV4).
- [ ] T021 [P] [US3] Add Supertest integration tests (against `Roomify-Test` with mocked `llmClient`) in `backend/tests/aiAssistant.integration.test.js` verifying UC-12 Alternative Flow 2a (`intent: 'clarification'`), Alternative Flow 3a (`relaxed: true` returning close `approved` alternatives, plus 0-match guidance), and Alternative Flow 4a (mocked LLM timeout returning `fallbackUsed: true` + Vietnamese fallback text + PostgreSQL-matched `recommendedListings[]`) (Owner: TV4).
- [ ] T022 [US3] Implement clarifying-question response handling (`intent: 'clarification'`), deterministic 2-step SQL constraint relaxation (`relaxed: true`), zero-match guidance pointing to `/search`, and UC-12 LLM-timeout fallback preserving PostgreSQL `recommendedListings[]` (`fallbackUsed: true`) in `backend/src/services/aiAssistantService.js` (Owner: TV4; depends on T017, T020, T021).

### Frontend Track — TV3 (Relaxed & Fallback UX States)

- [ ] T023 [US3] Enhance `frontend/src/components/AiChatWidget.jsx` and `frontend/src/styles.css` to display subtle contextual notices when `relaxed === true` (relaxed-criteria badge) or `fallbackUsed === true` (fallback notice alongside rendered `recommendedListings` cards) and a quick `/search` link when zero rooms match (Owner: TV3; depends on T019).

**Checkpoint**: All UC-11 and UC-12 basic and alternative flows are independently testable end-to-end.

---

## Phase 6: Polish, Cross-Cutting Verification & Secret Isolation Audit

**Purpose**: Final static checks, full Jest/Supertest and frontend build verification, secret-isolation audit, and full `quickstart.md` scenario validation.

- [ ] T024 [P] Run full backend verification suite (`npm.cmd run lint`, `npm.cmd run test:unit`, `npm.cmd test -- --runInBand`) from `backend/` and confirm all mocked-LLM and PostgreSQL `Roomify-Test` tests pass with zero skipped security/grounding assertions (Owner: TV4; depends on T010, T017, T022).
- [ ] T025 [P] Run frontend verification (`npm.cmd run lint`, `npm.cmd run build`) from `frontend/` and audit `frontend/dist/` to confirm zero `AI_API_KEY` or external LLM secret strings exist in client assets (Owner: TV3; depends on T013, T019, T023).
- [ ] T026 Execute end-to-end validation Scenarios A, B, C, and D in `src/specs/005-ai-assistant/quickstart.md` against the running local full-stack environment (Owner: TV4 & TV3; depends on T024, T025).
- [ ] T027 Update completion status in `src/specs/005-ai-assistant/tasks.md` and record the new external LLM provider dependency in `docs/analysis-and-design/Architecture.md` once implemented and verified (Owner: TV4 & TV3; depends on T026).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately.
- **Phase 2 (Foundational)**: Depends on Phase 1 (`T001`–`T003`) — blocks all user story work.
- **Phase 3 (US1 / UC-11 — P1)** -> **Phase 4 (US2 / UC-12 — P1)** -> **Phase 5 (US3 / UC-12 Alt Flows — P2)**: Within each phase, **TV4 (Backend)** and **TV3 (Frontend)** run in parallel against `contracts/ai-assistant-api.md`.
- **Phase 6 (Polish & Audit)**: Depends on Phases 3, 4, and 5 completion.

### Parallel Execution Examples

#### Parallel Execution — User Story 1 (UC-11)
```text
TV4 (Backend):  T007 + T008 (Jest Unit & Supertest w/ Mocked LLM) -> T009 (aiAssistantService) -> T010 (aiController + aiRoutes)
TV3 (Frontend): T011 (aiApi.js) -> T012 (AiChatWidget.jsx) -> T013 (styles.css)
```

#### Parallel Execution — User Story 2 (UC-12)
```text
TV4 (Backend):  T014 + T015 (Parser & Approved-Only Integration Tests) -> T016 (aiCriteriaParser) -> T017 (PG Retrieval + Grounded LLM)
TV3 (Frontend): T018 (RecommendedListingCard.jsx) -> T019 (Render cards in AiChatWidget + styles.css)
```

#### Parallel Execution — User Story 3 (UC-12 Alternative Flows)
```text
TV4 (Backend):  T020 + T021 (Clarification, Relaxation & Timeout Fallback Tests) -> T022 (Relaxation & DB Fallback in aiAssistantService)
TV3 (Frontend): T023 (Relaxed/Fallback UI notices + /search quick link in AiChatWidget)
```

---

## Implementation Strategy

### MVP First (User Story 1 — UC-11)
1. Complete Phase 1 (Setup) and Phase 2 (Foundational).
2. Complete Phase 3 (US1 — Floating Chat Widget + `POST /api/v1/ai/chat` general chat + Vietnamese timeout fallback).
3. **STOP and VALIDATE**: Verify Guest & authenticated chat works end-to-end with mocked/live LLM and safe fallback.

### Incremental Parallel Delivery (TV4 + TV3)
1. **Increment 1 (MVP)**: Phase 3 (UC-11 Floating Chat) — TV4 builds `llmClient` + `/ai/chat` + Jest mocks while TV3 builds `AiChatWidget` + `aiApi`.
2. **Increment 2 (Core AI Value)**: Phase 4 (UC-12 Grounded Recommendations) — TV4 builds `aiCriteriaParser` + `approved`-only PostgreSQL retrieval while TV3 builds `RecommendedListingCard`.
3. **Increment 3 (Resilience)**: Phase 5 (UC-12 Clarification, Relaxation & LLM Timeout DB Fallback) — TV4 adds 2-step relaxation + DB fallback while TV3 adds relaxed/fallback badges.
4. **Final Gate**: Phase 6 — Full lint, Jest/Supertest, Vite build, secret-isolation audit, and `quickstart.md` E2E verification.
