# Research & Technical Decisions: Map Discovery, Landlord Contact Reveal, and Favorite Listings

**Feature**: [spec.md](./spec.md)  
**Plan**: [plan.md](./plan.md)  
**Date**: 2026-12-06

---

## 1. Interactive Map Provider & Tile Rendering (UC-07)

- **Decision**: Use **Leaflet 1.9 (`leaflet`)** with **OpenStreetMap Tile Server** (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`) directly from the browser SPA, matching the existing `MapLocationPicker.jsx` dependency in `frontend/package.json`. Do **not** integrate Google Maps Platform.
- **Rationale**:
  - `Architecture.md` already establishes Leaflet 1.9 + OpenStreetMap as Roomify's implemented map stack with zero API keys, zero billing quotas, and zero backend proxy overhead.
  - Reusing the already-installed `leaflet` package satisfies Constitution Principle II (no unjustified new dependencies).
  - Tile load errors can be intercepted via Leaflet's `tileerror` event to display a clean fallback banner and a one-click toggle back to List view without crashing React.
- **Alternatives Considered**:
  - *Google Maps Platform (from PA3 `UseCaseSpecification.md`)*: Rejected because it requires billing/API key management, contradicts `Architecture.md`, and is explicitly excluded by feature requirements.
  - *Mapbox GL JS*: Rejected because it requires an access token and introduces an unnecessary second mapping library alongside Leaflet.

---

## 2. Map Query Strategy & Filter Reuse (UC-07)

- **Decision**: Add a dedicated `GET /api/v1/listings/map` endpoint registered **before** `GET /api/v1/listings/:id` in `backend/src/routes/listingRoutes.js`. Extract and share the filter validation and `WHERE` clause builder inside `backend/src/services/listingSearchService.js` between `searchListings` (paginated list) and `searchMapListings` (coordinate projection, capped at `MAP_MAX_RESULTS = 200`).
- **Rationale**:
  - Sharing the filter validation and SQL predicate builder guarantees 100% behavioral parity between List view and Map view across `keyword`, `district`, `provinceCode`, `wardCode`, `roomType`, `maxPrice`, `minAreaM2`, `maxAreaM2`, and `amenityIds`.
  - Returning a dedicated lightweight payload (`id`, `title`, `price`, `areaM2`, `address`, `district`, `provinceCode`, `wardCode`, `lat`, `lng`, `roomType`, `coverImageUrl`) avoids transferring heavy `description` or full `images` arrays for up to 200 pins while keeping `GET /api/v1/listings` (12-item paginated list) completely backward-compatible.
  - Capping at 200 markers with `{ listings, total, limit, truncated }` prevents unbounded payload sizes while giving the frontend explicit visibility if the user should narrow filters.
- **Alternatives Considered**:
  - *Reusing `GET /api/v1/listings?page=1` directly for the map*: Rejected because List view is paginated to 12 items and does not return `lat`/`lng`.
  - *Server-side PostGIS clustering*: Deferred as unnecessary complexity for current dataset scale; client-side grouping/offsetting for co-located markers (or lightweight Leaflet layer grouping) keeps the backend stateless and simple.

---

## 3. Landlord Contact Privacy Isolation (UC-09)

- **Decision**: Keep `GET /api/v1/listings/:id` strictly free of landlord contact data (`phone`, `email`, `ownerId`) and expose a separate authenticated endpoint `GET /api/v1/listings/:id/contact` guarded by `requireAuth`.
- **Rationale**:
  - Physically separating public listing details from private landlord contact details eliminates accidental PII exposure to Guests, caches, or crawlers (Constitution Principle V).
  - Reusing `requireAuth` automatically enforces Bearer JWT verification, live database lookup of `users.id`, and live `is_active = true` validation (`401 UNAUTHORIZED` vs `403 INACTIVE_ACCOUNT`).
  - Querying `listings l JOIN users u ON u.id = l.owner_id WHERE l.id = $1 AND l.status = 'approved'` ensures contact info is never leaked for `pending`, `rejected`, or non-existent listings (`404 NOT_FOUND`).
- **Alternatives Considered**:
  - *Conditionally attaching `landlord` contact fields to `GET /api/v1/listings/:id` when an `Authorization` header is present*: Rejected because it violates the UC-09 requirement for an explicit on-demand reveal over an authenticated endpoint and increases the risk of accidental caching or leakage.

---

## 4. Favorites API Structure, Idempotency & Unavailability Handling (UC-10)

- **Decision**: Mount a dedicated router at `/api/v1/favorites` (`favoriteRoutes.js` -> `favoriteController.js` -> `favoriteService.js`) protected by `requireAuth` on all routes:
  - `GET /api/v1/favorites`: Returns `{ favorites, favoriteIds, total }` ordered by `f.created_at DESC, f.listing_id DESC`.
  - `POST /api/v1/favorites/:listingId`: Adds an `approved` listing idempotently (`ON CONFLICT DO NOTHING`, `201 Created` if inserted, `200 OK` if already saved; `404 NOT_FOUND` if listing does not exist or is not `approved`).
  - `DELETE /api/v1/favorites/:listingId`: Removes `(req.user.id, listingId)` idempotently (`200 OK` with `{ listingId, saved: false, removed: boolean }`).
- **Rationale**:
  - Uses the existing `favorites(user_id, listing_id, created_at)` table from `1700000000000_init.js` with zero schema changes.
  - Permanent listing deletion already cascades to `favorites` via `ON DELETE CASCADE`.
  - When a favorited listing is edited by its landlord (resetting `status` to `pending`) or rejected by an admin (`status = 'rejected'`), `GET /api/v1/favorites` returns `isAvailable: false` with minimal non-sensitive fields (`id`, `title`, `coverImageUrl`) and omits `rejectReason`, `price`, `address`, and `description`. The frontend disables detail navigation and offers one-click removal.
  - Returning `favoriteIds` alongside `favorites` lets the frontend hydrate Heart icon states across Search cards, Map pop-ups, and Listing Details in a single authenticated call.
- **Alternatives Considered**:
  - *Hard-filtering `WHERE l.status = 'approved'` in `GET /api/v1/favorites`*: Rejected because users would see saved rooms silently vanish with no explanation when a landlord temporarily edits a listing, and stale rows in `favorites` could never be cleaned up by the user.
  - *Using `PUT` or a toggle `POST /toggle` endpoint*: Rejected in favor of explicit RESTful `POST` (add) and `DELETE` (remove) operations that are idempotent under retries and concurrent tabs.

---

## 5. Parallel Backend (TV4) & Frontend (TV3) Coordination

- **Decision**: Lock all REST paths, HTTP methods, status codes, `camelCase` JSON envelopes (`{ success: true, data }` / `{ success: false, error: { code, message } }`), and error codes in `contracts/map-contact-favorites-api.md` before implementation begins.
- **Rationale**:
  - Backend (TV4) can implement routes, controllers, services, and Jest/Supertest integration tests against the contract.
  - Frontend (TV3) can implement `mapApi` / `favoriteApi` clients, `ListingMapView.jsx`, `LandlordContactCard.jsx`, `FavoriteButton.jsx`, and `FavoritesPage.jsx` (`/favorites`) concurrently against the exact same JSON shapes and mock/live responses without integration mismatch.
