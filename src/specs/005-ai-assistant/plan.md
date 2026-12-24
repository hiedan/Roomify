# Implementation Plan: AI Chat Assistant & Grounded Room Recommendations

**Branch**: `005-ai-assistant` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `src/specs/005-ai-assistant/spec.md`

---

## Summary

Deliver Roomify's floating AI Chat Assistant (**UC-11**) and Grounded Room Recommendations (**UC-12**) via a single, well-defined backend endpoint `POST /api/v1/ai/chat`, allowing **Backend (TV4)** and **Frontend (TV3)** to implement in parallel against a locked contract without schema drift.

Key architectural decisions:
1. **100% Backend-Mediated LLM Integration**: External LLM calls execute exclusively inside `backend/src/services/llmClient.js` using Node 18+ native `fetch` + `AbortController` timeout (`AI_TIMEOUT_MS=8000`). The LLM API key (`AI_API_KEY`) lives exclusively in `backend/.env` (documented with empty placeholders in `backend/.env.example`) and is **never** exposed to `frontend/` or logged.
2. **Strict `approved`-Only PostgreSQL Grounding**: `aiAssistantService.js` parses natural-language room preferences (`aiCriteriaParser.js`) and queries PostgreSQL strictly with `WHERE l.status = 'approved'` (zero `pending` or `rejected` rows ever retrieved or sent to the LLM). `recommendedListings[]` is constructed directly from database rows with `{ id, title, price, area, address, district, roomType, thumbnailUrl }` — strictly omitting landlord `phone`, `email`, `ownerId`, and `rejectReason`.
3. **Clarification, Automatic Relaxation & Timeout Fallbacks**:
   - Vague room-search prompts trigger a polite Vietnamese clarifying question (`intent: 'clarification'`, `recommendedListings: []`).
   - Zero-exact-match queries automatically relax secondary constraints (`+15%` price / `-15%` area / secondary amenities) while keeping `status = 'approved'` and setting `relaxed: true`.
   - LLM errors/timeouts return friendly Vietnamese fallback copy (`fallbackUsed: true`) — and for UC-12, **still return the PostgreSQL-matched `recommendedListings[]`** so users can browse rooms uninterrupted.
4. **Public Floating Widget Across the SPA**: Frontend (TV3) mounts `AiChatWidget.jsx` inside `App.jsx` so both Guests and authenticated users can chat from any page, with empty-input blocking, typing indicator, session history persistence, and clickable `RecommendedListingCard.jsx` links to `/listings/:id`.

---

## Technical Context

**Language/Version**:
- Backend (TV4): JavaScript, Node.js 18+ (pure CommonJS, native `fetch` + `AbortController`, no TypeScript).
- Frontend (TV3): JavaScript (ESM), React 18, Vite 5.

**Primary Dependencies**:
- Backend: Express 4, Zod (`.strict()`), `pg` (node-postgres), Jest, Supertest. Zero new npm packages required.
- Frontend: `react` 18, `react-router-dom` 6. Zero new npm packages required.

**Storage**: Existing Supabase PostgreSQL + PostGIS schema (`listings`, `listing_images`, `room_types`, `amenities`, `listing_amenities`, `nearby_places`) — read-only, zero new migrations. Chat history is ephemeral per browser session (`sessionStorage` / React state).

**Testing**:
- Backend: `npm.cmd run lint`, `npm.cmd run test:unit`, `npm.cmd test -- --runInBand` (Jest + Supertest against `Roomify-Test` with mocked/stubbed LLM responses and simulated timeouts).
- Frontend: `npm.cmd run lint`, `npm.cmd run build`, plus end-to-end UI validation of floating widget, empty-input blocking, recommendation cards, and fallback states.

**Target Platform**: Node.js 18+ REST API (`http://127.0.0.1:3000`) + React SPA (`http://localhost:5173` in local dev).

**Project Type**: Full-stack web application (Backend REST API + React SPA).

**Performance Goals**:
- General chat and grounded recommendation responses complete within 5 seconds under normal external LLM latency.
- Server-side LLM timeout hard-capped at `AI_TIMEOUT_MS` (default `8000ms`), guaranteeing deterministic fallback delivery without hanging client sockets.
- PostgreSQL `approved` recommendation query + relaxation completes in under 300ms.

**Constraints**:
- Strict CommonJS in `backend/`; ESM React JSX in `frontend/`.
- LLM credentials (`AI_API_KEY`) strictly confined to `backend/.env` and `backend/src/config.js`; never referenced in `frontend/`.
- Public `POST /api/v1/ai/chat` MUST NEVER expose landlord `phone`/`email`, JWTs, or `pending`/`rejected` listings.
- Follow standard Roomify response envelopes (`sendSuccess` / `errorHandler`) and `camelCase` JSON keys.

**Scale/Scope**: Covers UC-11 and UC-12 for Guests and authenticated users. Payment processing, legal contract generation, and persistent cross-device chat history are explicitly out of scope.

---

## Constitution Check

*GATE: Evaluated against `.specify/memory/constitution.md` (v1.1.0) — Pre-Design & Post-Design.*

- **I. User-Centered Design — Pass**: Defines explicit welcome, loading/typing, empty-input blocked, clarifying, relaxed-match, zero-match, and LLM-timeout fallback states in Vietnamese for both Guests and authenticated users, with keyboard (`Enter`) and responsive mobile/desktop widget support.
- **II. Code Quality and Maintainability — Pass**: Follows Roomify's 3-tier backend layout (`aiRoutes.js` -> `aiController.js` -> `aiAssistantService.js` + `aiCriteriaParser.js` + `llmClient.js`) and uses Node 18+ native `fetch` with zero new external dependencies.
- **III. Test-First and Verification — Pass**: Covers unit tests for Vietnamese criteria extraction/relaxation/prompt sanitization and Supertest integration tests against real PostgreSQL (`Roomify-Test`) with controlled LLM success, timeout, and error stubs, verifying 0% `pending`/`rejected` leakage and DB-backed fallback cards.
- **IV. Consistent Architecture and Integration — Pass**: Reuses existing PostgreSQL tables without migrations, follows `/api/v1` JSON envelopes (`sendSuccess` / `errorHandler`), and locks [contracts/ai-assistant-api.md](./contracts/ai-assistant-api.md) for parallel TV4/TV3 work.
- **V. Security and Data Integrity — Pass**: Fully satisfies AI Grounding rules: `recommendedListings` comes strictly from PostgreSQL `status = 'approved'` rows, never invents facts/prices, never forwards credentials/JWTs/landlord PII to the LLM, covers unsupported requests / no matches / provider failures, and keeps `AI_API_KEY` strictly in `backend/.env`.

---

## Project Structure

### Documentation (this feature)

```text
src/specs/005-ai-assistant/
├── spec.md                                   # Feature specification (UC-11, UC-12)
├── plan.md                                   # This implementation plan
├── research.md                               # LLM integration, deterministic parser & fallback decisions
├── data-model.md                             # Reused DB entities, transient models & relaxation flow
├── quickstart.md                             # End-to-end validation scenarios & test commands
├── checklists/
│   └── requirements.md                       # Specification quality checklist (16/16 passed)
└── contracts/
    └── ai-assistant-api.md                   # Locked REST API contract for TV4 (BE) & TV3 (FE)
```

### Source Code (repository root)

#### Backend Track — TV4 (`backend/`)
```text
backend/
├── .env.example                              # Add placeholder AI_API_KEY, AI_MODEL, AI_TIMEOUT_MS (no secrets)
├── src/
│   ├── config.js                             # Export ai: { apiKey, model, timeoutMs } from process.env
│   ├── app.js                                # Mount /api/v1/ai -> aiRoutes
│   ├── routes/
│   │   └── aiRoutes.js                       # NEW: POST /chat (public, Zod-validated)
│   ├── controllers/
│   │   └── aiController.js                   # NEW: chat handler returning sendSuccess(res, result)
│   └── services/
│       ├── aiCriteriaParser.js               # NEW: Vietnamese/English intent detection & criteria extraction
│       ├── llmClient.js                      # NEW: Backend-only Gemini/LLM HTTPS client with AbortController timeout
│       └── aiAssistantService.js             # NEW: Orchestrates parsing, approved-only PG query + relaxation, LLM grounding & fallback
└── tests/
    ├── aiAssistant.unit.test.js              # NEW: Unit tests for parser, relaxation logic, prompt sanitization, timeout fallback
    └── aiAssistant.integration.test.js       # NEW: Supertest integration tests for POST /api/v1/ai/chat against Roomify-Test
```

#### Frontend Track — TV3 (`frontend/`)
```text
frontend/
└── src/
    ├── App.jsx                               # Mount global <AiChatWidget /> available to Guests & authenticated users
    ├── api/
    │   └── aiApi.js                          # NEW: sendAiChatMessage({ message, history }, signal) -> POST /api/v1/ai/chat
    ├── components/
    │   ├── AiChatWidget.jsx                  # NEW: Floating bottom-right toggle, expandable window, session history, typing indicator, empty-input block
    │   └── RecommendedListingCard.jsx        # NEW: Interactive room card (thumbnailUrl, title, price, area, address, View Details -> /listings/:id)
    └── styles.css                            # Styles for floating widget, message bubbles, typing dots, and compact recommendation cards
```

---

## Parallel Execution Plan (TV4 & TV3)

| Phase | Backend (TV4) | Frontend (TV3) | Shared Sync Point |
|---|---|---|---|
| **1. Contract Lock** | Review `contracts/ai-assistant-api.md` + add `.env.example` placeholders | Review `contracts/ai-assistant-api.md` | Frozen `POST /api/v1/ai/chat` request/response schema |
| **2. UC-11 General Chat** | Implement `llmClient.js` (timeout + error handling), `aiRoutes.js`, `aiController.js`, Zod input validation | Implement `aiApi.js` + `AiChatWidget.jsx` (floating icon, welcome message, empty-input block, typing indicator, session history) | `{ reply, intent, relaxed, fallbackUsed, recommendedListings }` |
| **3. UC-12 Recommendations** | Implement `aiCriteriaParser.js` + `aiAssistantService.js` (`status = 'approved'` query, clarification, +15% relaxation, DB-backed LLM timeout fallback) | Implement `RecommendedListingCard.jsx` (`id`, `title`, `price`, `area`, `address`, `thumbnailUrl`, link to `/listings/:id`) + relaxed/fallback badges | `recommendedListings[]` card schema & zero-PII contract |
| **4. Verification** | Run `npm.cmd run lint`, `test:unit`, `npm.cmd test -- --runInBand` | Run `npm.cmd run lint`, `npm.cmd run build`, verify zero API keys in frontend bundle | Execute all scenarios in [quickstart.md](./quickstart.md) |

---

## Complexity Tracking

No constitutional violations or unnecessary architectural layers are introduced.
The feature stays within Roomify's existing Express 3-tier backend and React SPA structure, introduces zero new npm packages, requires zero database migrations, and isolates all external LLM calls behind a single replaceable `llmClient.js` module.

---

## Implementation Gates

1. **Pre-Design Gate**: Technical context, constitution check (including Principle V AI Grounding), and research decisions complete with zero unresolved clarifications. **(Passed)**
2. **Design Gate**: `data-model.md`, `contracts/ai-assistant-api.md`, and `quickstart.md` verified against `spec.md`, `Architecture.md`, and `UseCaseSpecification.md`. **(Passed)**
3. **Execution Gate**: Next step is `/speckit.tasks` to break Backend (TV4) and Frontend (TV3) work into ordered, dependency-tracked implementation tasks.
