# Quickstart & Validation Guide: Map Discovery, Landlord Contact Reveal, and Favorite Listings

**Feature**: [spec.md](./spec.md)  
**Plan**: [plan.md](./plan.md)  
**API Contract**: [contracts/map-contact-favorites-api.md](./contracts/map-contact-favorites-api.md)  
**Data Model**: [data-model.md](./data-model.md)

This guide defines the runnable verification scenarios and commands to confirm that UC-07, UC-09, and UC-10 work end-to-end across the Backend API, PostgreSQL database, and React + Leaflet SPA.

---

## 1. Prerequisites

1. Node.js 18+ and npm installed.
2. Backend `.env` configured with valid `DATABASE_URL`, `TEST_DATABASE_URL`, `TEST_SUPABASE_PROJECT_REF`, and `JWT_SECRET` (at least 32 UTF-8 bytes) — never commit real credentials.
3. Database migrations already applied (`backend/migrations/1700000000000_init.js` through `1700000005000_*`). No new migrations are required for this feature.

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

### Local Full-Stack Manual / E2E Startup
- Backend terminal (`backend/`): `npm.cmd run dev` (listens on `http://127.0.0.1:3000`)
- Frontend terminal (`frontend/`): `npm.cmd run dev` (listens on `http://localhost:5173`, proxies `/api/v1` to `:3000`)

---

## 3. End-to-End Validation Scenarios

### Scenario A — UC-07: Map Discovery & Filter Parity (Public)
1. Seed at least one `approved` listing, one `pending` listing, and one `rejected` listing with valid `(lat, lng)` coordinates.
2. Request `GET /api/v1/listings/map` without authentication:
   - **Expected**: `200 OK`, `data.listings` contains **only** the `approved` listing(s) with `id`, `title`, `price`, `areaM2`, `address`, `district`, `lat`, `lng`, `coverImageUrl`, and `roomType`. Zero `pending`/`rejected` items; zero `phone`/`email` fields.
3. Apply filters (`keyword`, `district`, `provinceCode`, `wardCode`, `roomType`, `maxPrice`, `minAreaM2`, `maxAreaM2`, `amenityIds`):
   - **Expected**: Returned pins match the exact filtered set of `GET /api/v1/listings`; invalid filters (e.g., `minAreaM2 > maxAreaM2` or `wardCode` without `provinceCode`) return `400 VALIDATION_ERROR`.
4. In the browser at `/search`, switch to **Map view**:
   - **Expected**: Leaflet map renders OpenStreetMap tiles (no Google Maps network requests), plots pins, opens a summary pop-up on marker click with a working link to `/listings/:id`, and shows a clean fallback banner with "Switch to List view" if OSM tiles are blocked.

### Scenario B — UC-09: Landlord Contact Isolation & Authenticated Reveal
1. As an unauthenticated Guest, call `GET /api/v1/listings/:approvedId`:
   - **Expected**: `200 OK` with public listing details and **zero** landlord `phone` or `email` fields anywhere in the JSON response.
2. As an unauthenticated Guest, call `GET /api/v1/listings/:approvedId/contact`:
   - **Expected**: `401 UNAUTHORIZED`.
3. In the browser at `/listings/:approvedId` while logged out, click **View Contact Information**:
   - **Expected**: Sign-in prompt appears with Login/Register links; signing in redirects back to `/listings/:approvedId`.
4. As an authenticated active user, call `GET /api/v1/listings/:approvedId/contact` (or click **View Contact Information** in the UI):
   - **Expected**: `200 OK` returning `{ listingId, landlord: { fullName, phone, email } }`. If `phone` is `null`, UI cleanly renders only available contact info.
5. Call `GET /api/v1/listings/:pendingOrRejectedId/contact` as an authenticated user:
   - **Expected**: `404 NOT_FOUND`.
6. Call `GET /api/v1/listings/:approvedId/contact` with a deactivated user (`is_active = false`):
   - **Expected**: `403 INACTIVE_ACCOUNT`.

### Scenario C — UC-10: Favorites CRUD, Idempotency & Lifecycle Handling
1. As an unauthenticated Guest, call `GET /api/v1/favorites`, `POST /api/v1/favorites/:id`, and `DELETE /api/v1/favorites/:id`:
   - **Expected**: `401 UNAUTHORIZED` on all three.
2. As authenticated User A:
   - `POST /api/v1/favorites/:approvedId` -> `201 Created`, `{ listingId, saved: true, savedAt }`.
   - Repeat `POST /api/v1/favorites/:approvedId` -> `200 OK`, idempotent, no duplicate DB row.
   - `POST /api/v1/favorites/:pendingId` -> `404 NOT_FOUND`.
   - `GET /api/v1/favorites` -> `200 OK`, contains `:approvedId` with `isAvailable: true` and `favoriteIds` including `:approvedId`.
3. As authenticated User B:
   - `GET /api/v1/favorites` -> `200 OK`, does **not** contain User A's saved listings.
4. Transition the saved listing from `approved` to `pending` (e.g., landlord edit) or `rejected`:
   - `GET /api/v1/favorites` for User A -> `200 OK`, entry is returned with `isAvailable: false` and minimal `listing: { id, title, coverImageUrl }` (no `rejectReason`, no contact info). UI shows "Unavailable" badge, disables detail link, and allows one-click removal via `DELETE /api/v1/favorites/:id`.
5. Permanently delete a saved listing (UC-17):
   - `GET /api/v1/favorites` -> deleted listing is automatically absent (`ON DELETE CASCADE`).
   - Calling `DELETE /api/v1/favorites/:deletedId` from a stale client -> `200 OK` with `{ listingId, saved: false, removed: false }`.
