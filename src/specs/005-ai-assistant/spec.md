# Feature Specification: AI Chat Assistant & Grounded Room Recommendations

**Working Git Branch**: Not assigned | **Spec Kit Feature Directory**: `src/specs/005-ai-assistant/`

**Created**: 2026-12-06

**Status**: Ready for implementation planning

**Input**: User description: "Tạo đặc tả tính năng tại thư mục src/specs/005-ai-assistant cho 2 use case: UC-11 (Chat với trợ lý AI) và UC-12 (Gợi ý phòng trọ bằng AI). Tham chiếu docs/analysis-and-design/Architecture.md, UseCaseSpecification.md và giữ đúng cấu trúc của src/specs/003-listing-management. Yêu cầu nghiệp vụ chính: UC-11: Cả Guest và người dùng đã đăng nhập đều chat được qua khung chat AI nổi; chặn tin nhắn rỗng; xử lý lỗi/timeout của LLM bằng thông báo fallback thân thiện bằng tiếng Việt. UC-12: Nhận diện nhu cầu tìm phòng từ ngôn ngữ tự nhiên (giá, khu vực/trường học, diện tích, tiện ích), CHỈ truy vấn các tin đăng đã duyệt (approved) trong PostgreSQL (tuyệt đối không gợi ý tin pending/rejected); hỏi lại nếu tiêu chí quá chung chung; tự động nới lỏng điều kiện nếu không có phòng khớp 100%; trả về cả câu trả lời của AI lẫn mảng thẻ phòng gợi ý `recommendedListings` (có fallback trả về thẻ phòng từ DB nếu LLM bị timeout)."

**Scope**: This feature introduces an interactive, grounded AI assistant accessible from a floating chat widget across the Roomify web application, covering two closely linked use cases:
1. **UC-11 — Chat with AI Assistant**: Enables both unauthenticated Guests and authenticated users to converse in natural language about rental room hunting and Roomify platform guidance, with empty-input prevention, typing/loading feedback, session conversation history, and graceful Vietnamese fallback messages when the external LLM service times out or fails.
2. **UC-12 — Get Listing Recommendations**: Extends UC-11 whenever a user expresses intent to find or compare boarding houses. The system extracts structured preferences (budget/price, area/district/university, floor area, amenities), queries **strictly `approved`** listings from PostgreSQL, asks clarifying questions when criteria are too vague, automatically relaxes secondary constraints when no exact match exists, and returns both a grounded AI explanation and an array of interactive room cards (`recommendedListings`) — including a database-backed fallback that still delivers matching room cards even if the LLM times out.

All AI recommendations strictly respect Roomify Constitution Principle V: zero fabricated listing facts, zero `pending`/`rejected` leakage, zero landlord contact PII (`phone`/`email`) or user credentials transmitted to external LLM services, and no database schema changes required.

---

## User Scenarios & Testing *(mandatory)*

The user journeys below represent independently testable slices covering general conversational assistance (UC-11), grounded room recommendation (UC-12), and resilient degradation under vague queries, empty matches, or LLM outages.

---

### User Story 1 - Chat with Floating AI Assistant (Priority: P1)

As a Guest or authenticated user browsing Roomify, I want to open a floating AI chat widget in the bottom-right corner of the screen, send natural-language questions about renting rooms or using Roomify, and receive helpful replies with clear typing feedback and graceful error handling, so that I can get immediate assistance without leaving my current page.

**Why this priority**: The floating chat widget and conversational loop (UC-11) are the entry point and host interface for all AI interactions, including UC-12 recommendations.

**Independent Test**: Open the Roomify web application both as an unauthenticated Guest and as a signed-in user. Expand the floating AI widget, verify the welcome message, attempt to submit an empty or whitespace-only message (confirming it is blocked), send a general rental/platform question (confirming the typing indicator appears and a reply is rendered), and simulate an LLM timeout/error (confirming a friendly Vietnamese fallback message is displayed while keeping chat history intact).

**Acceptance Scenarios**:

1. **Given** an unauthenticated Guest or an authenticated user on any public or dashboard page, **When** they click the floating AI chat icon in the bottom-right corner, **Then** the chat window expands smoothly, displays an initial welcome message introducing what the assistant can help with, and focuses the message input field.
2. **Given** an open AI chat window, **When** the user types a valid non-empty question (e.g., *"Làm sao để tìm phòng giá rẻ ở Thủ Đức?"*) and clicks Send (or presses Enter), **Then** the user's message appears immediately in the chat thread, a typing/loading indicator is displayed while waiting, and the AI's text response is appended to the thread once received.
3. **Given** an open AI chat window with an empty or whitespace-only input field, **When** the user clicks Send or presses Enter, **Then** submission is prevented (Send button remains disabled or input is ignored) and no network request is sent.
4. **Given** an ongoing chat session where the external LLM service times out or returns an error on a general chat question, **When** the request fails, **Then** the system logs the error without exposing secrets or stack traces, displays a friendly Vietnamese fallback message in the chat window (e.g., *"Xin lỗi, trợ lý AI hiện đang bận. Vui lòng thử lại sau."*), and preserves the existing conversation history in the current session.
5. **Given** a user who sends a message requesting an unsupported capability outside Roomify's scope (e.g., processing rental payments, drafting legally binding contracts, or non-rental topics), **When** the assistant replies, **Then** it politely explains its scope boundaries and guides the user back to room discovery or platform features.

---

### User Story 2 - Get Grounded Room Recommendations from Natural Language (Priority: P1)

As a Guest or authenticated user looking for a rental room, I want to describe my preferences in natural language (such as monthly budget, preferred district/area or nearby university, minimum/maximum floor area, and desired amenities) inside the AI chat and receive both a grounded AI explanation and interactive `recommendedListings` cards from verified `approved` rooms in PostgreSQL, so that I can quickly discover and open suitable listings.

**Why this priority**: Grounded room recommendation (UC-12) delivers the core business value of Roomify's AI assistant by connecting natural-language intent directly to real, verified marketplace inventory.

**Independent Test**: Seed PostgreSQL with `approved`, `pending`, and `rejected` listings across varied prices, districts, areas, and amenities. Submit a natural-language recommendation query (e.g., *"Tìm phòng dưới 4 triệu gần Bách Khoa hoặc Quận 10, diện tích trên 20m2, có máy lạnh và wifi"*). Verify that the response returns both a grounded AI explanation and a `recommendedListings` array containing **only** matching `approved` listings (0% `pending`/`rejected`, 0% fabricated listings, 0% landlord `phone`/`email`), and that clicking a card navigates to the listing detail page (UC-08).

**Acceptance Scenarios**:

1. **Given** a user in the AI chat window, **When** they enter a room-search request specifying structured preferences (e.g., budget, district/area or university name, floor area, and amenities), **Then** the system detects recommendation intent, extracts the criteria, queries PostgreSQL exclusively for `status = 'approved'` listings matching those criteria, and returns both a grounded natural-language explanation and a `recommendedListings` array.
2. **Given** PostgreSQL contains `approved`, `pending`, and `rejected` listings that match the user's price and area preferences, **When** the recommendation query executes, **Then** **only** `approved` listings are retrieved, passed as context to the LLM, and returned in `recommendedListings`; `pending` and `rejected` listings are strictly excluded.
3. **Given** a recommendation response containing `recommendedListings`, **When** rendered in the chat thread, **Then** each interactive room card displays the listing's cover image (with fallback if missing), title, monthly price in VND, floor area (`areaM2`), address/district, and a **View Details** button linking directly to `/listings/:id` (UC-08).
4. **Given** the LLM generates an explanation for the retrieved listings, **When** the response is reviewed against the database records, **Then** every recommended listing ID, price, area, and address referenced is strictly grounded in the retrieved `approved` records without invented prices, availability claims, or fabricated listings, and zero landlord contact PII (`phone`, `email`) is included.

---

### User Story 3 - Handle Ambiguous Criteria, Zero Exact Matches, and LLM Timeouts Gracefully (Priority: P2)

As a user chatting with the AI assistant, I want the assistant to ask clear follow-up questions if my room request is too vague, automatically relax constraints to suggest close `approved` alternatives if no room matches 100%, and still show database-matched `recommendedListings` cards if the external LLM service times out, so that I never hit a dead end while searching for a room.

**Why this priority**: Real-world natural-language queries are frequently underspecified or overly restrictive, and external LLM APIs can experience transient latency. Graceful handling of these paths ensures a reliable user experience and satisfies UC-12 Alternative Flows 2a, 3a, and 4a.

**Independent Test**: Run three targeted scenarios: (1) Send a vague prompt (*"Gợi ý phòng trọ cho mình với"*) and verify the assistant asks clarifying questions (budget and area/university) with an empty `recommendedListings` array; (2) Send an overly strict query with no exact `approved` match but a nearby match within relaxed price/area bounds and verify relaxed alternatives are returned with an explicit notice (and when zero matches exist even after relaxation, a clear no-match message suggesting Search Filters is shown); (3) Simulate an LLM timeout on a valid recommendation query and verify that PostgreSQL-matched `approved` `recommendedListings` are still returned alongside a friendly Vietnamese fallback message.

**Acceptance Scenarios**:

1. **Given** a user sends a vague recommendation request lacking essential search criteria (e.g., *"Tìm phòng giúp mình"* with no location, budget, area, or amenity preference), **When** the system analyzes the prompt, **Then** it responds with a polite clarifying question asking for preferred area/school and monthly budget range and returns an empty `recommendedListings` array until the user provides details.
2. **Given** a user submits strict criteria that match zero `approved` listings in PostgreSQL, **When** the strict query returns 0 rows, **Then** the system automatically relaxes secondary constraints (such as expanding the maximum price by +15%, widening area tolerances, or relaxing optional amenities while preserving `status = 'approved'`) and, if close alternatives are found, informs the user that no 100% exact match was found while displaying the closest `approved` `recommendedListings`.
3. **Given** even after constraint relaxation zero `approved` listings match, **When** the response is returned, **Then** the assistant clearly informs the user that no suitable approved listings are currently available, returns `recommendedListings: []`, and suggests trying broader criteria or using the Search Filters page (`/search`, UC-06).
4. **Given** a valid recommendation request where PostgreSQL successfully retrieves matching `approved` listings, **When** the external LLM service times out or fails during explanation generation, **Then** the system logs the provider failure and still responds with a friendly Vietnamese fallback message (e.g., *"Trợ lý AI đang phản hồi chậm, dưới đây là các phòng trọ đã duyệt phù hợp nhất với yêu cầu của bạn:"*) together with the database-retrieved `recommendedListings` cards so the user can immediately inspect and click into the rooms.

---

### Edge Cases

- **Empty, Whitespace, or Oversized Prompts**: Messages that are empty or contain only whitespace MUST be blocked on the frontend and rejected with HTTP `400 VALIDATION_ERROR` on the backend. Excessively long prompts (e.g., > 1000 characters) or oversized conversation history arrays MUST be rejected cleanly with HTTP `400 VALIDATION_ERROR` to protect LLM token budgets and prevent abuse.
- **Strict Grounding & Anti-Hallucination**: The LLM MUST ONLY receive compact, sanitized public summaries of retrieved `approved` listings (never `pending`/`rejected` rows, never landlord `phone`/`email`, never user passwords/JWTs). The `recommendedListings` array returned to the client MUST ALWAYS be constructed directly from PostgreSQL query results—never parsed or invented from free-form LLM text.
- **Zero Public PII Leakage**: Neither the AI text response nor any item in `recommendedListings` may include landlord `phone` or `email` (respecting UC-09 privacy isolation). Users must navigate to `/listings/:id` and authenticate to reveal landlord contact details.
- **Missing or Unconfigured LLM API Key**: If the server-side LLM API key is absent or invalid in the runtime environment, the backend MUST NOT crash or expose credentials; it MUST gracefully trigger the Vietnamese fallback path (still returning DB-matched `recommendedListings` for UC-12 when criteria were extracted).
- **Multi-Turn Follow-Up Context**: When a user answers a clarifying question in a second message (e.g., Turn 1: *"Gợi ý phòng giúp mình"* -> Turn 2: *"Ở Quận 10, giá dưới 4 triệu"*), passing bounded session conversation history allows the assistant to recognize the recommendation intent and extract the combined criteria.
- **Concurrent / Duplicate Sends**: While an AI request is in flight, the input send control MUST prevent accidental double-submission until the current response or timeout completes.
- **Vietnamese Natural Language Variations**: Extraction MUST handle common Vietnamese rental expressions (e.g., `"3tr"`, `"3.5 triệu"`, `"3,5tr"`, `"dưới 4 triệu"`, `"20m2"`, `"25 m²"`, `"gần ĐH Bách Khoa"`, `"Thủ Đức"`, `"máy lạnh"`, `"wifi"`, `"gác lửng"`).

---

## Requirements *(mandatory)*

### Functional Requirements

#### UC-11: Floating AI Chat Widget & Conversational Loop
- **FR-001**: The AI chat assistant MUST be accessible to both unauthenticated Guests and authenticated users (`tenant`, `landlord`, `admin`) via a persistent floating chat button and expandable chat window in the bottom-right corner of the Roomify web application.
- **FR-002**: Opening the chat widget for the first time in a session MUST display a friendly Vietnamese welcome message explaining that the assistant can answer rental questions and recommend approved rooms.
- **FR-003**: The system MUST block empty or whitespace-only messages on both the frontend (disabled Send button / ignored Enter) and the backend (`400 VALIDATION_ERROR`), and MUST enforce a maximum message length (1000 characters) and bounded session history window.
- **FR-004**: While waiting for a response, the UI MUST display a typing/loading indicator and prevent duplicate concurrent submissions for the same turn.
- **FR-005**: Conversation history MUST be preserved in the client session across widget collapse/expand and route navigation during the active session, including when a turn results in a fallback error message.
- **FR-006**: When the external LLM service times out, is unreachable, or returns an error during a general chat turn (UC-11), the system MUST log the failure server-side without leaking secrets and return a friendly Vietnamese fallback message (e.g., *"Xin lỗi, trợ lý AI hiện đang bận. Vui lòng thử lại sau."*) so the user can retry.

#### UC-12: Natural-Language Intent Detection & Grounded Room Recommendations
- **FR-007**: The system MUST analyze user messages (and bounded recent session history) to distinguish general Q&A (UC-11) from room recommendation/comparison requests (UC-12), and extract structured search criteria including:
  - Budget / monthly rent (`maxPrice`, optional `minPrice` in VND)
  - Location / area / district / university or landmark keywords (`district`, `locationKeywords`)
  - Usable floor area (`minAreaM2`, optional `maxAreaM2`)
  - Desired room type (`roomType` matching `private_room`, `shared_room`, `studio`, `apartment`) and amenities (`amenityNames` / `amenityIds` matching existing `amenities` catalog)
- **FR-008**: All database queries for AI room recommendations MUST strictly filter by `listings.status = 'approved'`. Listings with status `pending` or `rejected` MUST NEVER be retrieved, passed to the LLM service, or returned in `recommendedListings`.
- **FR-009**: If a user expresses room recommendation intent without sufficient criteria (e.g., no budget, location/school, area, room type, or amenity preference), the assistant MUST ask a clarifying follow-up question (requesting preferred area/school and monthly budget) and return `recommendedListings: []`.
- **FR-010**: If strict matching against extracted criteria returns zero `approved` listings in PostgreSQL, the system MUST automatically relax secondary constraints in deterministic steps (e.g., expanding `maxPrice` by +15%, relaxing area bounds by -15%, and/or relaxing non-essential amenity constraints while keeping `status = 'approved'`) and clearly inform the user when relaxed alternatives are returned.
- **FR-011**: If zero `approved` listings match even after constraint relaxation, the system MUST return `recommendedListings: []` along with a clear Vietnamese message advising the user to broaden their criteria or browse the Search Filters page (`/search`).
- **FR-012**: Every recommendation response MUST return both the assistant's text reply (`reply`) and the database-sourced `recommendedListings` array (capped to a concise shortlist, e.g., top 5 matching `approved` listings), where each card contains `id`, `title`, `price`, `areaM2`, `address`, `district`, `roomType`, `coverImageUrl`, and `amenities` — and strictly **zero** landlord `phone` or `email` fields.
- **FR-013**: If PostgreSQL successfully retrieves matching `approved` listings for UC-12 but the external LLM service times out or fails while generating the explanation, the system MUST fall back cleanly by returning a friendly Vietnamese fallback message alongside the database-retrieved `recommendedListings` cards (`fallbackUsed: true`) so the user still receives actionable room suggestions.
- **FR-014**: The frontend chat thread MUST render `recommendedListings` as interactive cards inside the assistant's message bubble, showing cover thumbnail, title, formatted price (VND/month), area ($\text{m}^2$), address/district, and a **View Details** link navigating to `/listings/:id` (UC-08).

#### Security, Privacy & Grounding Guardrails
- **FR-015**: External LLM provider credentials (API keys) MUST be stored exclusively in server-side environment variables and MUST NEVER be exposed in frontend bundles, API responses, error messages, or logs.
- **FR-016**: Only the sanitized user prompt, bounded non-sensitive conversation turns, and compact public summaries of retrieved `approved` listings MAY be sent to the external LLM service. User credentials, JWT tokens, and landlord private contact data (`phone`, `email`) MUST NEVER be transmitted to the LLM.

---

### Key Entities

- **Chat Turn / Session Context (Ephemeral, In-Memory / Client Session)**:
  - `message`: Current user prompt string (trimmed, 1 to 1000 characters).
  - `history`: Optional bounded array of recent prior `{ role: 'user' | 'assistant', content: string }` turns (e.g., up to 10 turns) to support clarifying follow-ups (UC-12 Alternative Flow 2a) without requiring a new database table.
- **Extracted Recommendation Criteria (Derived Transient Structure)**:
  - `intent`: `'general_chat' | 'recommendation' | 'clarification_needed'`
  - `maxPrice` / `minPrice` (integer VND, optional)
  - `district` / `locationKeywords` (string array, optional — includes district names and university/landmark terms)
  - `minAreaM2` / `maxAreaM2` (number, optional)
  - `roomType` (optional active code from `room_types`)
  - `amenityIds` (integer array matching `amenities`, optional)
- **Recommended Listing Card (`recommendedListings[]`, Derived from Existing Tables)**:
  - Sourced strictly from `listings` (`status = 'approved'`), `listing_images` (cover photo), `room_types`, and `amenities`/`listing_amenities`.
  - Attributes: `id`, `title`, `price`, `areaM2`, `address`, `district`, `roomType`, `coverImageUrl`, `amenities`.
- **AI Assistant Response (Transient API Output)**:
  - `reply`: Natural-language response string (Vietnamese-friendly, grounded in retrieved listings or fallback copy).
  - `intent`: Detected interaction type (`general_chat`, `recommendation`, `clarification`).
  - `relaxed`: Boolean indicating whether constraints were automatically relaxed to find close `approved` alternatives.
  - `fallbackUsed`: Boolean indicating whether the response used deterministic fallback copy due to an LLM timeout/error.
  - `recommendedListings`: Array of 0 to 5 `Recommended Listing Card` objects sourced exclusively from PostgreSQL `approved` rows.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of `recommendedListings` returned by the AI assistant across all test cases have `status = 'approved'` in PostgreSQL; 0% of `pending`, `rejected`, or fabricated listings are ever returned.
- **SC-002**: 100% of AI assistant responses and LLM outbound payloads contain zero landlord `phone`, landlord `email`, JWT tokens, or private user credentials.
- **SC-003**: 100% of empty or whitespace-only chat submissions are blocked before reaching the LLM service, and 100% of simulated LLM timeout/failure scenarios return a friendly Vietnamese fallback message without crashing the chat widget or losing session history.
- **SC-004**: 100% of simulated LLM timeout scenarios during a valid UC-12 recommendation query still return the PostgreSQL-matched `approved` `recommendedListings` cards (`fallbackUsed: true`) so users can browse rooms uninterrupted.
- **SC-005**: 100% of overly vague recommendation prompts receive a clarifying question (with `recommendedListings: []`), and 100% of zero-exact-match queries trigger automatic constraint relaxation before reporting no available rooms.
- **SC-006**: Under normal network conditions, general chat replies and grounded room recommendations (text + interactive listing cards) render within 5 seconds, and clicking any recommended card navigates directly to its Listing Details page (UC-08).

---

## Assumptions

- **No New Database Tables Required**: Chat history is maintained per browser session (matching UC-11 Postcondition 5.1: *"chat history is maintained for the duration of the current session"*). Recommendations query the existing PostgreSQL tables (`listings`, `listing_images`, `room_types`, `amenities`, `listing_amenities`, and `nearby_places` if populated) with zero schema migrations.
- **Server-Side External LLM Integration**: The Backend REST API Server mediates all communication with the configured external LLM service over HTTPS using server-side environment variables and an explicit request timeout (e.g., 8–10 seconds). The browser SPA never calls the LLM provider directly.
- **Deterministic Criteria Extraction + LLM Grounding**: Structured criteria extraction (price, district/university keywords, area, room type, amenities) works deterministically in the backend (and may optionally be assisted by the LLM), guaranteeing that even when the LLM provider is unavailable or times out, UC-12 can still query PostgreSQL and return database-backed `recommendedListings` cards as a fallback.
- **Public Access Boundary**: Both Guests and signed-in users can use UC-11 and UC-12 without mandatory login, consistent with `UseCaseSpecification.md` (primary actor: Guest) and UC-06/UC-07 public discovery rules.
- **Out-of-Scope Boundaries**: In accordance with Roomify Constitution Technical Constraints, the AI assistant does not process rental payments/deposits, generate legally binding rental contracts, provide legal advice, or guarantee landlord availability.

---

## Confirmed Decisions

- **Public Floating Widget for All Users**: Both Guests and authenticated users can access the floating AI chat widget without logging in; empty/whitespace messages are blocked on both client and server.
- **Approved-Only PostgreSQL Grounding**: `recommendedListings` is populated strictly from PostgreSQL `listings` where `status = 'approved'`, never from LLM free text and never including `pending` or `rejected` listings.
- **Clarification & Automatic Relaxation Rules**: Vague recommendation prompts trigger clarifying follow-up questions; zero-exact-match queries automatically relax secondary constraints (e.g., +15% budget tolerance / relaxed secondary filters) and notify the user clearly when relaxed alternatives are shown.
- **Resilient Vietnamese Fallbacks**: LLM errors/timeouts return friendly Vietnamese fallback copy in UC-11, and in UC-12 still return the PostgreSQL-retrieved `recommendedListings` cards alongside a Vietnamese fallback message.
- **Strict Privacy Isolation**: Landlord contact info (`phone`, `email`) is never returned by the AI assistant or sent to the external LLM; users click through to `/listings/:id` to trigger UC-09 after signing in.
