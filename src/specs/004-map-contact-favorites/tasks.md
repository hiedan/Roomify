---
description: "Implementation tasks for Map Discovery (UC-07), Landlord Contact Reveal (UC-09), and Favorite Listings (UC-10)"
---

# Tasks: Map Discovery, Landlord Contact Reveal, and Favorite Listings

**Input**: Design documents from `src/specs/004-map-contact-favorites/`

**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [API contract](./contracts/map-contact-favorites-api.md), and [quickstart.md](./quickstart.md)

---

## Team Ownership and Conflict Avoidance

To maximize parallel velocity and prevent Git merge conflicts, file ownership is strictly separated into two parallel tracks:

| Track / Owner | Role & Assigned Scope | Exclusive File Ownership | Prohibited Areas |
|---|---|---|---|
| **TV4 (Backend Track)** | Backend REST API, PostgreSQL Queries, Validation & Jest/Supertest Tests | `backend/src/app.js`<br>`backend/src/routes/listingRoutes.js`<br>`backend/src/routes/favoriteRoutes.js`<br>`backend/src/controllers/listingController.js`<br>`backend/src/controllers/favoriteController.js`<br>`backend/src/services/listingSearchService.js`<br>`backend/src/services/favoriteService.js`<br>`backend/tests/mapContactFavorites.unit.test.js`<br>`backend/tests/mapContactFavorites.integration.test.js` | Strictly NO edits to `frontend/` files.<br>Strictly NO new database migrations (reuse existing `favorites`, `listings`, `users`, `listing_images` schema). |
| **TV3 (Frontend Track)** | Frontend UI Components, Leaflet/OSM Map, API Clients & Integration | `frontend/src/App.jsx`<br>`frontend/src/api/listingApi.js`<br>`frontend/src/api/favoriteApi.js`<br>`frontend/src/hooks/useFavorites.js`<br>`frontend/src/components/ListingMapView.jsx`<br>`frontend/src/components/LandlordContactCard.jsx`<br>`frontend/src/components/FavoriteButton.jsx`<br>`frontend/src/pages/SearchPage.jsx`<br>`frontend/src/pages/ListingDetailPage.jsx`<br>`frontend/src/pages/FavoritesPage.jsx`<br>`frontend/src/styles.css` | Strictly NO edits to `backend/` files.<br>Strictly NO Google Maps SDKs, scripts, or API keys. |
| **Both (TV4 & TV3)** | Shared API Contract & Verification | `src/specs/004-map-contact-favorites/contracts/map-contact-favorites-api.md` (Coordinate before any contract change) | Never diverge from `camelCase` JSON envelopes (`{ success: true, data }` / `{ success: false, error }`). |

---

## Format Guidelines

Every task follows the Spec-Kit checklist format:
- Checkbox: `- [ ]`
- Task ID: Sequential numbering (`T001`, `T002`, `T003`...)
- `[P]` Marker: Parallelizable task (independent files, no blocking dependency on incomplete tasks)
- `[Story]` Label: Target user story (`[US1]` = UC-07 Map, `[US2]` = UC-09 Contact, `[US3]` = UC-10 Favorites) — omitted for Setup, Foundational, and Polish phases
- Description: Concrete action with exact repository-relative file path and assigned track (`TV4` or `TV3`)

---

## Phase 1: Setup & Shared Infrastructure

**Purpose**: Lock contract parity and initialize parallel test/client scaffolding so TV4 (Backend) and TV3 (Frontend) can work simultaneously without blocking.

- [ ] T001 Confirm and freeze all endpoint paths, HTTP status codes, and `camelCase` JSON schemas (`GET /api/v1/listings/map`, `GET /api/v1/listings/:id/contact`, `GET /api/v1/favorites`, `POST /api/v1/favorites/:listingId`, `DELETE /api/v1/favorites/:listingId`) in `src/specs/004-map-contact-favorites/contracts/map-contact-favorites-api.md` (Owner: TV4 & TV3).
- [ ] T002 [P] Initialize backend unit and integration test suites with synthetic seed/cleanup helpers for active/inactive users, landlords (with and without `phone`), and `approved`/`pending`/`rejected` listings in `backend/tests/mapContactFavorites.unit.test.js` and `backend/tests/mapContactFavorites.integration.test.js` (Owner: TV4).
- [ ] T003 [P] Create the authenticated favorites API client module stub following Roomify's `{ success, data }` envelope and `ApiError` error handling pattern in `frontend/src/api/favoriteApi.js` (Owner: TV3).

---

## Phase 2: Foundational Prerequisites (Blocking)

**Purpose**: Establish shared filter-builder reuse on the backend and shared routing/favorite-state plumbing on the frontend before building user story slices.

**⚠️ CRITICAL**: Complete Phase 2 before starting story implementation.

- [ ] T004 Refactor `backend/src/services/listingSearchService.js` to extract a shared filter-validation and parameterized SQL `WHERE` clause builder (covering `keyword`, `district`, `provinceCode`, `wardCode`, `roomType`, `maxPrice`, `minAreaM2`, `maxAreaM2`, `amenityIds` with `l.status = 'approved'`) without changing any existing behavior of `searchListings` or `getApprovedListingById` (Owner: TV4; depends on T001).
- [ ] T005 [P] Mount `/api/v1/favorites` in `backend/src/app.js` pointing to a new Express router in `backend/src/routes/favoriteRoutes.js` with `requireAuth` middleware applied to all favorite routes (Owner: TV4; depends on T001).
- [ ] T006 [P] Register the protected `/favorites` route (`ProtectedRoute`) and navigation entry in `frontend/src/App.jsx`, and scaffold the shared authenticated favorites state hook in `frontend/src/hooks/useFavorites.js` (Owner: TV3; depends on T003).

**Checkpoint**: Foundation ready — TV4 (Backend) and TV3 (Frontend) can implement US1, US2, and US3 in parallel.

---

## Phase 3: User Story 1 — Explore Approved Listings on an Interactive Map (UC-07, Priority: P1) 🎯 MVP

**Goal**: Visitors and signed-in users can switch `/search` to an interactive Leaflet/OpenStreetMap view showing only `approved` listings with coordinates (`lat`, `lng`) and summary pop-ups, synchronized with all existing search filters.

**Independent Test**: Seed `approved`, `pending`, and `rejected` listings; verify `GET /api/v1/listings/map` returns only `approved` pins with `lat`, `lng`, `coverImageUrl`, `title`, `price`, `areaM2`, `address` and zero contact/moderation leakage; verify filter parity and invalid-filter `400` responses; verify `/search` Map view renders OSM tiles (zero Google Maps), opens marker pop-ups linking to `/listings/:id`, and displays fallback UI on tile errors.

### Backend Track — TV4 (API, DB & Jest/Supertest)

- [ ] T007 [P] [US1] Add unit tests in `backend/tests/mapContactFavorites.unit.test.js` covering `searchMapListings` Zod `.strict()` query validation (rejecting unknown keys, `minAreaM2 > maxAreaM2`, `wardCode` without `provinceCode`, unsupported `roomType`/`amenityIds`/`district`), `MAP_MAX_RESULTS = 200` cap, and `truncated` flag calculation (Owner: TV4).
- [ ] T008 [P] [US1] Add Supertest integration tests for `GET /api/v1/listings/map` in `backend/tests/mapContactFavorites.integration.test.js` verifying `200 OK` envelope `{ listings, total, limit, truncated }`, strict exclusion of `pending`/`rejected` listings, presence of `lat`/`lng`/`coverImageUrl`/`title`/`price`/`areaM2`/`address`, zero `phone`/`email`/`ownerId`/`rejectReason` leakage, multi-filter parity with `GET /api/v1/listings`, and `400 VALIDATION_ERROR` on invalid filters (Owner: TV4).
- [ ] T009 [US1] Implement `searchMapListings(input)` in `backend/src/services/listingSearchService.js` reusing the shared filter builder, selecting `l.id`, `l.title`, `l.price`, `l.area_m2`, `l.address`, `l.district`, `l.province_code`, `l.ward_code`, `l.lat`, `l.lng`, `room_type_code`/`room_type_name`, and cover image (`ORDER BY is_cover DESC, sort_order ASC, id ASC LIMIT 1`), ordered by `l.created_at DESC, l.id DESC` with `LIMIT 200` and parallel total count (Owner: TV4; depends on T004, T007, T008).
- [ ] T010 [US1] Add `map` controller handler in `backend/src/controllers/listingController.js` returning `sendSuccess(res, result)` and register `router.get('/map', controller.map)` in `backend/src/routes/listingRoutes.js` strictly **BEFORE** `router.get('/:id', controller.detail)` (Owner: TV4; depends on T009).

### Frontend Track — TV3 (UI & API Integration)

- [ ] T011 [P] [US1] Add `getMapListings(criteria, signal)` calling `GET /api/v1/listings/map` with all 9 supported filter params and validating `{ listings, total, limit, truncated }` in `frontend/src/api/listingApi.js` (Owner: TV3).
- [ ] T012 [US1] Build `ListingMapView` in `frontend/src/components/ListingMapView.jsx` using `leaflet` 1.9 and OpenStreetMap Tile Server (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`, strictly no Google Maps), plotting markers from `lat`/`lng`, handling co-located pins cleanly, rendering pop-ups with cover photo, title, formatted price, area, address, and `/listings/:id` link, and implementing loading, empty-result, and `tileerror` fallback states with a "Switch to List view" button (Owner: TV3; depends on T011).
- [ ] T013 [US1] Integrate a List / Map view toggle into `frontend/src/pages/SearchPage.jsx` that preserves all active filter values when switching views, fetches `getMapListings` in Map mode, and renders `ListingMapView` with responsive styles in `frontend/src/styles.css` (Owner: TV3; depends on T012).

**Checkpoint**: User Story 1 (UC-07 MVP) is independently testable end-to-end.

---

## Phase 4: User Story 2 — Reveal Landlord Contact Information Securely (UC-09, Priority: P1)

**Goal**: Authenticated active users can reveal a landlord's `fullName`, `phone`, and `email` on an `approved` listing via `GET /api/v1/listings/:id/contact`, while Guests are prompted to sign in and public listing detail responses never leak contact PII.

**Independent Test**: Verify `GET /api/v1/listings/:id` contains zero `phone` or `email` fields for Guests and authenticated callers; verify `GET /api/v1/listings/:id/contact` returns `401` for Guests, `403 INACTIVE_ACCOUNT` for deactivated accounts, `404` for `pending`/`rejected`/missing listings, and `200` with `{ listingId, landlord: { fullName, phone, email } }` for active authenticated users; verify UI sign-in redirect flow and inline reveal.

### Backend Track — TV4 (API, DB & Jest/Supertest)

- [ ] T014 [P] [US2] Add unit tests in `backend/tests/mapContactFavorites.unit.test.js` covering `getApprovedListingContact` ID validation (positive BIGINT string `^[1-9]\d{0,18}$ <= 9223372036854775807`), `404 NOT_FOUND` when listing is missing or not `approved`, and nullable `phone` mapping (Owner: TV4).
- [ ] T015 [P] [US2] Add Supertest integration tests in `backend/tests/mapContactFavorites.integration.test.js` verifying: (a) `GET /api/v1/listings/:id` never leaks `phone` or `email` to Guests or authenticated callers; (b) `GET /api/v1/listings/:id/contact` returns `401 UNAUTHORIZED` without token, `403 INACTIVE_ACCOUNT` for inactive users, `404 NOT_FOUND` for `pending`/`rejected`/non-existent IDs, `400 VALIDATION_ERROR` for invalid IDs, and `200 OK` with `{ listingId, landlord: { fullName, phone, email } }` (including `phone: null` case) for active `tenant`, `landlord`, and `admin` tokens (Owner: TV4).
- [ ] T016 [US2] Implement `getApprovedListingContact(input)` in `backend/src/services/listingSearchService.js` validating listing ID and querying `listings l INNER JOIN users u ON u.id = l.owner_id WHERE l.id = $1 AND l.status = 'approved' LIMIT 1`, throwing `AppError(404, 'NOT_FOUND', 'Listing not found')` if absent and returning `{ listingId, landlord: { fullName, phone: row.phone || null, email: row.email } }` (Owner: TV4; depends on T014, T015).
- [ ] T017 [US2] Add `contact` controller handler in `backend/src/controllers/listingController.js` and register `router.get('/:id/contact', requireAuth, controller.contact)` in `backend/src/routes/listingRoutes.js` (Owner: TV4; depends on T016).

### Frontend Track — TV3 (UI & API Integration)

- [ ] T018 [P] [US2] Add `getListingContact(id, token, signal)` calling `GET /api/v1/listings/:id/contact` with `Authorization: Bearer <token>` in `frontend/src/api/listingApi.js` (Owner: TV3).
- [ ] T019 [US2] Build `LandlordContactCard` in `frontend/src/components/LandlordContactCard.jsx` displaying a gated "View Contact Information" button, prompting unauthenticated Guests with safe internal-path Login/Register redirect links back to `/listings/:id`, calling `getListingContact` on click for authenticated users, gracefully hiding `phone` when `null`, and rendering loading/error states (Owner: TV3; depends on T018).
- [ ] T020 [US2] Integrate `LandlordContactCard` into `frontend/src/pages/ListingDetailPage.jsx` and verify Login/Register post-auth navigation supports returning to a validated relative internal path (preventing open redirects) in `frontend/src/pages/LoginPage.jsx` and `frontend/src/styles.css` (Owner: TV3; depends on T019).

**Checkpoint**: User Story 2 (UC-09) is independently testable with verified zero PII leakage on public endpoints.

---

## Phase 5: User Story 3 — Save, Remove, and Browse Favorite Listings (UC-10, Priority: P2)

**Goal**: Authenticated users can save and unsave `approved` listings via the existing `favorites` table, see synchronized Heart states across Search, Map, Detail, and `/favorites`, and cleanly handle deleted (`ON DELETE CASCADE`) or non-approved (`isAvailable: false`) saved listings.

**Independent Test**: Verify `GET`/`POST`/`DELETE /api/v1/favorites*` enforce `requireAuth` (`401`/`403`) and strict user isolation (`req.user.id`); verify `POST` idempotency (`201` then `200`), `404` on `pending`/`rejected`/missing listings, `DELETE` idempotency (`200` even if already removed), `isAvailable: false` minimal payload when a saved listing transitions to `pending`/`rejected`, and automatic removal via `ON DELETE CASCADE` when deleted; verify Heart synchronization and `/favorites` UI states.

### Backend Track — TV4 (API, DB & Jest/Supertest)

- [ ] T021 [P] [US3] Add unit tests in `backend/tests/mapContactFavorites.unit.test.js` covering `favoriteService` ID validation (`isDatabaseId`), strict empty-body validation on `POST`/`DELETE`, `isAvailable: true` vs. `isAvailable: false` projection (confirming `rejectReason`, `price`, `address`, `description`, `phone`, `email` are omitted when `status !== 'approved'`), and idempotent add/remove behavior (Owner: TV4).
- [ ] T022 [P] [US3] Add Supertest integration tests in `backend/tests/mapContactFavorites.integration.test.js` covering `GET /api/v1/favorites`, `POST /api/v1/favorites/:listingId`, and `DELETE /api/v1/favorites/:listingId`: `401`/`403` auth checks, `201` create + `200` duplicate-add idempotency, `404` on `pending`/`rejected`/missing listing, cross-user isolation (User A vs. User B), ordering by `created_at DESC`, `isAvailable: false` transition when an approved listing is edited to `pending` or rejected, `ON DELETE CASCADE` cleanup after `DELETE /api/v1/listings/:id`, and idempotent `DELETE` on already-removed favorites (Owner: TV4).
- [ ] T023 [US3] Implement `listUserFavorites(userId)`, `addFavorite(userId, listingId)`, and `removeFavorite(userId, listingId)` in `backend/src/services/favoriteService.js` using parameterized queries on the existing `favorites`, `listings`, `listing_images`, and `room_types` tables (`INSERT ... ON CONFLICT (user_id, listing_id) DO NOTHING`, `DELETE ... RETURNING listing_id`) and returning `{ favorites, favoriteIds, total }` for list queries (Owner: TV4; depends on T021, T022).
- [ ] T024 [US3] Implement `list`, `add`, and `remove` handlers in `backend/src/controllers/favoriteController.js` (returning `201` on new insert and `200` on idempotent existing save, `200` on list and delete via `sendSuccess`) and wire `GET /`, `POST /:listingId`, and `DELETE /:listingId` behind `requireAuth` in `backend/src/routes/favoriteRoutes.js` (Owner: TV4; depends on T005, T023).

### Frontend Track — TV3 (UI & API Integration)

- [ ] T025 [P] [US3] Implement `getFavorites(token, signal)`, `addFavorite(listingId, token)`, and `removeFavorite(listingId, token)` validating response envelopes in `frontend/src/api/favoriteApi.js` (Owner: TV3; depends on T003).
- [ ] T026 [US3] Complete `useFavorites` hook in `frontend/src/hooks/useFavorites.js` to load `favoriteIds` and `favorites` for authenticated users via `getFavorites`, expose `isFavorited(listingId)`, `toggleFavorite(listingId)`, and `removeFavoriteById(listingId)` with error rollback, and clear state on logout (Owner: TV3; depends on T025).
- [ ] T027 [P] [US3] Build reusable `FavoriteButton` in `frontend/src/components/FavoriteButton.jsx` showing active/inactive Heart icon state, accessible `aria-pressed` label, toast/status feedback on toggle, and a sign-in prompt redirect for unauthenticated Guests (Owner: TV3; depends on T026).
- [ ] T028 [US3] Build `FavoritesPage` in `frontend/src/pages/FavoritesPage.jsx` displaying available saved listings (linkable to `/listings/:id`), unavailable (`isAvailable === false`) cards with an "Unavailable" badge, disabled detail link, and one-click Remove action, plus loading, error, and empty-list ("Explore rooms" CTA) states (Owner: TV3; depends on T026, T027).
- [ ] T029 [US3] Wire `FavoriteButton` into Search listing cards in `frontend/src/pages/SearchPage.jsx`, Map marker pop-ups in `frontend/src/components/ListingMapView.jsx`, and Listing Details in `frontend/src/pages/ListingDetailPage.jsx` so Heart state stays synchronized across all views (Owner: TV3; depends on T013, T020, T027).
- [ ] T030 [US3] Add navigation link to `/favorites` ("Saved Listings") in the authenticated header/layout and finalize responsive styles for favorites cards and unavailable badges in `frontend/src/styles.css` (Owner: TV3; depends on T006, T028).

**Checkpoint**: User Story 3 (UC-10) is independently testable and synchronized across all discovery views.

---

## Phase 6: Polish, Cross-Cutting Verification & End-to-End Integration

**Purpose**: Final static checks, full automated test runs, and end-to-end validation of both tracks together against `quickstart.md`.

- [ ] T031 [P] Run full backend verification suite (`npm.cmd run lint`, `npm.cmd run test:unit`, `npm.cmd test -- --runInBand`) from `backend/` and resolve any lint, unit, or integration failures against `Roomify-Test` (Owner: TV4; depends on T010, T017, T024).
- [ ] T032 [P] Run full frontend static and build verification (`npm.cmd run lint`, `npm.cmd run build`) from `frontend/` and confirm zero console errors and zero Google Maps network requests (Owner: TV3; depends on T013, T020, T029, T030).
- [ ] T033 Execute all end-to-end validation scenarios (Scenarios A, B, and C: UC-07 map + filters + tile fallback, UC-09 guest privacy + authenticated reveal, UC-10 save/unsave + unavailable + cascade delete) documented in `src/specs/004-map-contact-favorites/quickstart.md` against the running local full-stack environment (Owner: TV4 & TV3; depends on T031, T032).
- [ ] T034 Verify cross-artifact traceability and mark completed checklist items across `src/specs/004-map-contact-favorites/tasks.md` and `docs/analysis-and-design/Architecture.md` if component inventory changes need recording (Owner: TV4 & TV3; depends on T033).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately.
- **Phase 2 (Foundational)**: Depends on Phase 1 (`T001`–`T003`) — blocks all user story implementation.
- **Phase 3 (US1 / UC-07 — P1)**, **Phase 4 (US2 / UC-09 — P1)**, **Phase 5 (US3 / UC-10 — P2)**: All depend on Phase 2 completion. Within each phase, **TV4 (Backend)** and **TV3 (Frontend)** work in parallel against `contracts/map-contact-favorites-api.md`.
- **Phase 6 (Polish & E2E)**: Depends on Phases 3, 4, and 5 completion.

### Story Independence

- **US1 (UC-07 Map)**: Standalone after Phase 2 (`T004`). No dependency on US2 or US3.
- **US2 (UC-09 Contact)**: Standalone after Phase 2. No dependency on US1 or US3.
- **US3 (UC-10 Favorites)**: Backend (`T021`–`T024`) is standalone after `T005`; Frontend `FavoritesPage` (`T025`–`T028`) is standalone after `T006`; final Heart button wiring (`T029`) integrates with `SearchPage`, `ListingMapView`, and `ListingDetailPage` once US1/US2 UI files are ready.

---

## Parallel Execution Examples

### Parallel Execution — User Story 1 (UC-07)
```text
TV4 (Backend):  T007 + T008 (Unit & Integration Tests) -> T009 (searchMapListings) -> T010 (GET /map route)
TV3 (Frontend): T011 (getMapListings client) -> T012 (ListingMapView Leaflet/OSM) -> T013 (SearchPage toggle)
```

### Parallel Execution — User Story 2 (UC-09)
```text
TV4 (Backend):  T014 + T015 (Privacy & Auth Tests) -> T016 (getApprovedListingContact) -> T017 (GET /:id/contact)
TV3 (Frontend): T018 (getListingContact client) -> T019 (LandlordContactCard) -> T020 (ListingDetailPage + safe redirect)
```

### Parallel Execution — User Story 3 (UC-10)
```text
TV4 (Backend):  T021 + T022 (Favorites & Lifecycle Tests) -> T023 (favoriteService) -> T024 (favoriteController + routes)
TV3 (Frontend): T025 (favoriteApi) -> T026 (useFavorites) -> T027 (FavoriteButton) + T028 (FavoritesPage) -> T029 + T030
```

---

## Implementation Strategy

### MVP First (User Story 1 — UC-07)
1. Complete Phase 1 (Setup) and Phase 2 (Foundational).
2. Complete Phase 3 (US1 — Map Discovery with Leaflet/OpenStreetMap and filter parity).
3. **STOP and VALIDATE**: Verify `GET /api/v1/listings/map` tests pass and `/search` Map view works end-to-end.

### Incremental Parallel Delivery (TV4 + TV3)
1. **Increment 1 (MVP)**: Phase 3 (UC-07 Map Discovery) — TV4 builds `/listings/map` + Jest/Supertest while TV3 builds `ListingMapView` + `SearchPage` toggle.
2. **Increment 2 (Privacy & Conversion)**: Phase 4 (UC-09 Contact Reveal) — TV4 builds `/listings/:id/contact` + PII regression tests while TV3 builds `LandlordContactCard` + Guest login redirect.
3. **Increment 3 (Retention)**: Phase 5 (UC-10 Favorites) — TV4 builds `/favorites` CRUD + lifecycle tests while TV3 builds `FavoritesPage`, `useFavorites`, and `FavoriteButton`.
4. **Final Gate**: Phase 6 — Both tracks run lint, unit, integration, build, and `quickstart.md` E2E scenarios together.
