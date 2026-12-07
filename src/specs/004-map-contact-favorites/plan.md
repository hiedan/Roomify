# Implementation Plan: Map Discovery, Landlord Contact Reveal, and Favorite Listings

**Branch**: `004-map-contact-favorites` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `src/specs/004-map-contact-favorites/spec.md`

---

## Summary

Deliver three tightly aligned user-facing capabilities on Roomify: **UC-07 (View Listings on Map)**, **UC-09 (View Landlord Contact Information)**, and **UC-10 (Manage Favorite Listings)**, designed around a locked REST API contract so **Backend (TV4)** and **Frontend (TV3)** can implement in parallel without data-shape drift.

Key architectural decisions:
1. **Strict `camelCase` JSON & Roomify Envelopes**: All requests and responses use `camelCase` (`areaM2`, `coverImageUrl`, `provinceCode`, `wardCode`, `roomType`, `listingId`, `fullName`, `savedAt`, `isAvailable`, `favoriteIds`) wrapped in `sendSuccess(res, data)` (`{ success: true, data }`) and `errorHandler` (`{ success: false, error: { code, message } }`).
2. **UC-07 Map Discovery (`GET /api/v1/listings/map`)**: Registered in `backend/src/routes/listingRoutes.js` **before** `GET /:id`. Reuses the exact Zod filter schema and SQL predicate builder from `listingSearchService.js` (`keyword`, `district`, `provinceCode`, `wardCode`, `roomType`, `maxPrice`, `minAreaM2`, `maxAreaM2`, `amenityIds`), returns strictly `status = 'approved'` listings with `lat`, `lng`, `coverImageUrl`, `title`, `price`, `areaM2`, `address`, `district`, `provinceCode`, `wardCode`, and `roomType` (capped at `200` markers with `{ listings, total, limit, truncated }`). Frontend renders markers with **Leaflet 1.9 + OpenStreetMap Tile Server** (no Google Maps).
3. **UC-09 Privacy-Isolated Contact Reveal (`GET /api/v1/listings/:id/contact`)**: Guarded by `requireAuth`. Joins `listings` (`status = 'approved'`) with `users` to return `{ listingId, landlord: { fullName, phone, email } }`. The public `GET /api/v1/listings/:id` endpoint remains strictly free of landlord contact fields so Guests can never extract phone/email from public payloads.
4. **UC-10 Personal Favorites (`/api/v1/favorites`)**: Mounted in `backend/src/app.js` with `requireAuth` on all routes (`GET /`, `POST /:listingId`, `DELETE /:listingId`), strictly scoped to `req.user.id` and backed by the existing `favorites` table (zero schema migrations). Supports idempotent add/remove, returns `favoriteIds` for cross-page heart-state synchronization, relies on `ON DELETE CASCADE` for deleted listings, and marks non-approved (`pending`/`rejected`) saved listings as `isAvailable: false` with minimal non-sensitive metadata and one-click removal.

---

## Technical Context

**Language/Version**:
- Backend (TV4): JavaScript, Node.js 18+ (pure CommonJS, no TypeScript).
- Frontend (TV3): JavaScript (ESM), React 18, Vite 5.

**Primary Dependencies**:
- Backend: Express 4, Zod (`.strict()`), `pg` (node-postgres), `jsonwebtoken`, Jest, Supertest.
- Frontend: `react` 18, `react-router-dom` 6, `leaflet` 1.9 (already installed), Playwright (E2E). Zero new third-party dependencies required.

**Storage**: Supabase PostgreSQL + PostGIS (existing schema from `1700000000000_init.js`, `1700000004000_search_room_types.js`, and `1700000005000_*`; zero new migrations).

**Testing**:
- Backend: `npm.cmd run lint`, `npm.cmd run test:unit`, `npm.cmd test -- --runInBand` (Jest + Supertest against isolated `Roomify-Test` database).
- Frontend: `npm.cmd run lint`, `npm.cmd run build`, and Playwright E2E verification against live backend + Leaflet/OSM UI.

**Target Platform**: Node.js 18+ REST API (`http://127.0.0.1:3000`) + React SPA (`http://localhost:5173` in local dev with `/api/v1` proxy).

**Project Type**: Full-stack web application (Backend REST API + React SPA).

**Performance Goals**:
- `GET /api/v1/listings/map` responds in under 500ms for up to 200 filtered `approved` pins.
- `GET /api/v1/listings/:id/contact` and `POST`/`DELETE /api/v1/favorites/:listingId` respond in under 250ms.
- `GET /api/v1/favorites` responds in under 300ms for user favorite lists of up to 100 items.

**Constraints**:
- Strict CommonJS in `backend/`; ESM React JSX in `frontend/`.
- Express route order in `listingRoutes.js`: `GET /filters`, `GET /map`, `GET /mine`, `GET /mine/:id` MUST all precede `GET /:id`.
- Public endpoints (`GET /listings`, `GET /listings/map`, `GET /listings/:id`) MUST NEVER return landlord `phone` or `email`.
- No Google Maps scripts, SDKs, or API keys; Leaflet + OpenStreetMap tiles only.
- Reuse `requireAuth`, `isDatabaseId`, `AppError`, `sendSuccess`, and `shared/vietnam-administrative-units.json`.

**Scale/Scope**: Covers UC-07, UC-09, and UC-10 across Backend (TV4) and Frontend (TV3). Admin moderation (UC-18..20) and AI chat (UC-11..12) are out of scope.

---

## Constitution Check

*GATE: Evaluated against `.specify/memory/constitution.md` (v1.1.0) — Pre-Design & Post-Design.*

- **I. User-Centered Design — Pass**: Each use case maps directly to documented renter workflows (UC-07, UC-09, UC-10) with explicit success, loading, empty, and error states (including OpenStreetMap tile-failure fallback to List view, Guest sign-in redirect prompts, and unavailable-favorite indicators).
- **II. Code Quality and Maintainability — Pass**: Extends existing listing search and route modules cleanly, adds a focused `favorite*` triplet (`favoriteRoutes.js`, `favoriteController.js`, `favoriteService.js`) matching the existing 3-tier backend pattern, and introduces zero new external packages (reusing installed `leaflet` 1.9).
- **III. Test-First and Verification — Pass**: Defines unit tests, Jest/Supertest API integration tests (covering normal flows, filter parity, privacy isolation, auth/inactive-account rejection, idempotency, cascade deletion, and moderation status transitions), and end-to-end verification in [quickstart.md](./quickstart.md).
- **IV. Consistent Architecture and Integration — Pass**: Preserves existing schema (`favorites`, `listings`, `users`, `listing_images`, `room_types`) without migrations, preserves `GET /api/v1/listings` and `GET /api/v1/listings/:id` backward compatibility, and locks the shared contract in [contracts/map-contact-favorites-api.md](./contracts/map-contact-favorites-api.md) for parallel TV3/TV4 execution.
- **V. Security and Data Integrity — Pass**: Enforces `requireAuth` (JWT + live DB `is_active` check) on `/listings/:id/contact` and all `/favorites` endpoints, scopes favorites strictly to `req.user.id`, uses parameterized SQL queries, never leaks PII on public endpoints, and restricts post-login redirects to safe relative internal paths.

---

## Project Structure

### Documentation (this feature)

```text
src/specs/004-map-contact-favorites/
├── spec.md                                   # Feature specification (UC-07, UC-09, UC-10)
├── plan.md                                   # This implementation plan
├── research.md                               # Technical decisions & trade-offs
├── data-model.md                             # Reused DB schema, camelCase view models & state matrix
├── quickstart.md                             # End-to-end verification scenarios & test commands
├── checklists/
│   └── requirements.md                       # Specification quality checklist (16/16 passed)
└── contracts/
    └── map-contact-favorites-api.md          # Locked REST API contract for TV4 (BE) & TV3 (FE)
```

### Source Code (repository root)

#### Backend Track — TV4 (`backend/`)
```text
backend/
├── src/
│   ├── app.js                                # Mount /api/v1/favorites -> favoriteRoutes
│   ├── routes/
│   │   ├── listingRoutes.js                  # Add GET /map (BEFORE /:id) and GET /:id/contact (requireAuth)
│   │   └── favoriteRoutes.js                 # NEW: GET /, POST /:listingId, DELETE /:listingId (all requireAuth)
│   ├── controllers/
│   │   ├── listingController.js              # Add map, contact handlers
│   │   └── favoriteController.js             # NEW: list, add, remove handlers
│   ├── services/
│   │   ├── listingSearchService.js           # Extract shared filter builder; add searchMapListings, getApprovedListingContact
│   │   └── favoriteService.js                # NEW: listUserFavorites, addFavorite, removeFavorite
│   ├── middlewares/
│   │   └── auth.js                           # Reused: requireAuth
│   └── utils/
│       ├── databaseId.js                     # Reused: isDatabaseId
│       ├── AppError.js                       # Reused: standardized errors
│       └── response.js                       # Reused: sendSuccess
└── tests/
    ├── mapContactFavorites.unit.test.js      # NEW: unit tests for filter validation, contact & favorite service logic
    └── mapContactFavorites.integration.test.js # NEW: Supertest integration tests for UC-07, UC-09, UC-10
```

#### Frontend Track — TV3 (`frontend/`)
```text
frontend/
└── src/
    ├── App.jsx                               # Add ProtectedRoute for /favorites -> FavoritesPage
    ├── api/
    │   ├── listingApi.js                     # Add getMapListings(criteria, signal) & getListingContact(id, token, signal)
    │   └── favoriteApi.js                    # NEW: getFavorites(token), addFavorite(listingId, token), removeFavorite(listingId, token)
    ├── hooks/
    │   └── useFavorites.js                   # NEW: shared authenticated favoriteIds state & optimistic/verified toggle helper
    ├── components/
    │   ├── ListingMapView.jsx                # NEW: Leaflet 1.9 + OpenStreetMap markers, pop-ups, co-located pin handling, tile-error fallback
    │   ├── LandlordContactCard.jsx           # NEW: gated View Contact button, Guest login redirect prompt, authenticated contact reveal
    │   └── FavoriteButton.jsx                # NEW: reusable Heart toggle for Search cards, Map pop-ups, Listing Detail, and FavoritesPage
    └── pages/
        ├── SearchPage.jsx                    # Add List / Map toggle preserving filter state + FavoriteButton on cards
        ├── ListingDetailPage.jsx             # Integrate LandlordContactCard (UC-09) & FavoriteButton (UC-10)
        └── FavoritesPage.jsx                 # NEW: /favorites page with available cards, Unavailable badges + Remove, and empty state
```

---

## Parallel Execution Plan (TV4 & TV3)

| Phase | Backend (TV4) | Frontend (TV3) | Shared Sync Point |
|---|---|---|---|
| **1. Contract Lock** | Review `contracts/map-contact-favorites-api.md` | Review `contracts/map-contact-favorites-api.md` | Frozen URL paths, `camelCase` shapes, error codes |
| **2. UC-07 Map** | Implement `searchMapListings` + `GET /api/v1/listings/map` | Implement `getMapListings` + `ListingMapView.jsx` + `SearchPage.jsx` List/Map toggle | Map pin JSON shape & filter query params |
| **3. UC-09 Contact** | Implement `getApprovedListingContact` + `GET /api/v1/listings/:id/contact` + public privacy regression test | Implement `getListingContact` + `LandlordContactCard.jsx` + safe post-login redirect | `401`/`403`/`404` handling & `{ listingId, landlord }` shape |
| **4. UC-10 Favorites** | Implement `favoriteRoutes/Controller/Service` + mount `/api/v1/favorites` | Implement `favoriteApi.js`, `useFavorites.js`, `FavoriteButton.jsx`, `FavoritesPage.jsx` | `{ favorites, favoriteIds, total }` & `isAvailable` handling |
| **5. Integration** | Run `npm.cmd run lint`, `test:unit`, and `npm.cmd test -- --runInBand` | Run `npm.cmd run lint`, `npm.cmd run build`, and live UI/E2E verification against backend | Execute all scenarios in [quickstart.md](./quickstart.md) |

---

## Complexity Tracking

No constitutional violations or unnecessary architectural layers are introduced.
All endpoints reuse Roomify's existing Express 3-tier layout (`routes` -> `controllers` -> `services`), existing `requireAuth` middleware, existing `listingSearchService.js` filter logic, existing PostgreSQL `favorites` table, and already-installed `leaflet` 1.9.

---

## Implementation Gates

1. **Pre-Design Gate**: Technical context, constitution check, and research decisions complete with zero unresolved clarifications. **(Passed)**
2. **Design Gate**: `data-model.md`, `contracts/map-contact-favorites-api.md`, and `quickstart.md` verified against `spec.md`, `Architecture.md`, and `ERD_Roomify.mmd`. **(Passed)**
3. **Execution Gate**: Next step is `/speckit.tasks` to break Backend (TV4) and Frontend (TV3) work into ordered, dependency-tracked implementation tasks.
