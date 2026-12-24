# Feature Specification: Map Discovery, Landlord Contact Reveal, and Favorite Listings

**Working Git Branch**: Not assigned | **Spec Kit Feature Directory**: `src/specs/004-map-contact-favorites/`

**Created**: 2026-12-06

**Status**: Ready for implementation planning

**Input**: User description: "Tạo đặc tả tính năng tại thư mục src/specs/004-map-contact-favorites cho 3 use case: UC-07 (Xem phòng trên bản đồ), UC-09 (Xem thông tin liên hệ chủ trọ), và UC-10 (Quản lý danh sách phòng yêu thích). Tham chiếu docs/analysis-and-design/Architecture.md, docs/analysis-and-design/ERD_Roomify.mmd, UseCaseSpecification.md và giữ đúng cấu trúc của src/specs/003-listing-management. Yêu cầu nghiệp vụ chính: UC-07: Chỉ trả về các tin đăng đã duyệt (approved) kèm tọa độ (lat, lng), ảnh bìa, tiêu đề, giá, diện tích, địa chỉ; hỗ trợ các bộ lọc tìm kiếm hiện có cho bản đồ Leaflet/OpenStreetMap (không dùng Google Maps). UC-09: Chỉ trả về thông tin liên hệ chủ trọ (SĐT, email) qua endpoint có xác thực (requireAuth). API xem chi tiết phòng công khai tuyệt đối không được làm lộ thông tin liên hệ cho Guest. UC-10: Người dùng đã đăng nhập có thể thêm/xóa phòng yêu thích và xem danh sách đã lưu thông qua bảng `favorites` hiện có; xử lý gọn trường hợp phòng đã bị xóa hoặc không còn ở trạng thái approved."

**Scope**: This feature delivers three interconnected room-discovery and renter-engagement capabilities on the Roomify platform:
1. **UC-07 — View Listings on Map**: An interactive spatial discovery view powered by Leaflet and OpenStreetMap (explicitly replacing the legacy Google Maps Platform reference in PA3 documentation) that plots only `approved` listings with their coordinates and summary cards, synchronized with all existing public search filters.
2. **UC-09 — View Landlord Contact Information**: A privacy-preserving contact reveal flow extending the public Listing Details page (UC-08) that strictly isolates landlord phone and email behind an authenticated endpoint (`requireAuth`), ensuring zero contact leakage in public Guest payloads.
3. **UC-10 — Manage Favorite Listings**: A persistent personal favorites workflow backed by the existing `favorites` database table that enables authenticated users to save, unsave, and review favorite rooms, with clean handling for deleted or no-longer-approved listings.

All capabilities adhere strictly to the established PostgreSQL/PostGIS database schema (no new schema migrations required) and reuse existing authentication (`requireAuth`) and public search filtering rules.

---

## User Scenarios & Testing *(mandatory)*

The user journeys below represent independently testable vertical slices across map-based discovery, authenticated contact reveal, and personal favorite management.

---

### User Story 1 - Explore Approved Listings on an Interactive Map (Priority: P1)

As a visitor (Guest) or signed-in user searching for rental rooms, I want to switch from the list view to an interactive OpenStreetMap-based map showing pins for all matching `approved` listings, apply my existing search filters, and click a pin to inspect a summary pop-up and open the full listing details, so that I can evaluate rooms by geographic location.

**Why this priority**: Spatial discovery (UC-07) is a core differentiator of Roomify as a map-based rental platform. It enables renters to visually inspect room distribution around schools, workplaces, and transit areas without requiring an account.

**Independent Test**: Seed the database with `approved`, `pending`, and `rejected` listings across multiple districts and price ranges. Query the map listing dataset with and without search filters, then interact with the map view in the browser. Verify that only `approved` listings appear as markers with valid coordinates, cover image, title, price, area, and address; that applying any existing search filter updates the markers accordingly; and that clicking a marker pop-up navigates to the listing detail page.

**Acceptance Scenarios**:

1. **Given** a visitor or authenticated user on the Search page, **When** they switch to the Map view, **Then** the system renders an interactive map using Leaflet and OpenStreetMap tiles (without Google Maps) and plots markers exclusively for `approved` listings that match the active search criteria.
2. **Given** the database contains `approved`, `pending`, and `rejected` listings, **When** the map data is requested, **Then** every returned marker corresponds to an `approved` listing and includes its listing identifier, latitude (`lat`), longitude (`lng`), cover image URL, title, monthly price, area (`areaM2`), and street address; `pending` and `rejected` listings are strictly excluded.
3. **Given** a user viewing the interactive map, **When** they apply or modify any existing search filter (keyword, district, province, ward, room type, maximum price, minimum/maximum area, or amenities), **Then** the map dynamically refreshes to display only `approved` listings matching all active filters, and switching back to List view preserves the same filter state.
4. **Given** markers displayed on the map, **When** the user clicks a marker pin, **Then** an info pop-up opens above the marker showing the listing's cover thumbnail, title, price, area, address, and a clear action link to view the full listing details (UC-08).
5. **Given** active search filters that match zero `approved` listings, **When** the map finishes loading, **Then** no markers are rendered and a clear empty-state notice is displayed with an option to reset filters.
6. **Given** the external OpenStreetMap tile server is temporarily unreachable or returns tile errors, **When** the map view loads, **Then** the interface displays a non-crashing fallback notice (e.g., unable to load map tiles right now) and offers a direct toggle back to List view.

---

### User Story 2 - Reveal Landlord Contact Information Securely (Priority: P1)

As an authenticated user viewing an approved listing's detail page, I want to click "View Contact Information" to reveal the landlord's phone number and email address, while ensuring unauthenticated Guests cannot see or extract landlord contact details from public pages or public responses, so that renters can reach landlords directly while landlord privacy is protected from anonymous scraping.

**Why this priority**: Protecting landlord contact details (UC-09) is both a critical privacy/security requirement (Constitution Principle V) and the primary conversion action connecting renters to landlords.

**Independent Test**: Request the public listing detail endpoint for an `approved` listing without authentication and verify that no landlord phone number or email appears anywhere in the response payload. Then request the dedicated contact endpoint without a token (expecting HTTP 401), with an inactive user token (expecting HTTP 403), and with an active authenticated user token (expecting HTTP 200 with the landlord's name, phone, and email). Verify that requesting contact details for a `pending`, `rejected`, or non-existent listing returns HTTP 404.

**Acceptance Scenarios**:

1. **Given** an unauthenticated Guest viewing an `approved` listing detail page, **When** the public listing detail payload is loaded, **Then** the response contains zero landlord contact fields (no phone number and no email address), and the UI displays a gated "View Contact Information" action rather than raw contact details.
2. **Given** an unauthenticated Guest on an `approved` listing detail page, **When** they click "View Contact Information", **Then** the system displays a prompt informing them to sign in to view contact information, with direct links to Login and Register that redirect the user back to the same listing detail page upon successful authentication.
3. **Given** an authenticated active user (Tenant, Landlord, or Administrator) viewing an `approved` listing detail page, **When** they click "View Contact Information", **Then** the system calls the authenticated contact endpoint (`requireAuth`) and reveals the landlord's full name, phone number (if present), and email address inline on the landlord card.
4. **Given** a landlord account whose `phone` field is `null` or empty in `users`, **When** an authenticated user requests contact information for that landlord's `approved` listing, **Then** the system succeeds and displays only the available contact methods (such as email) without displaying broken or empty phone links.
5. **Given** an authenticated user requesting landlord contact information for a listing that is `pending`, `rejected`, or deleted, **When** the server processes the request, **Then** the request is rejected with HTTP 404 Not Found and no landlord contact data is returned.
6. **Given** an unauthenticated request or a request with an expired/invalid JWT sent directly to the contact endpoint, **When** the server processes the request, **Then** it rejects the request with HTTP 401 Unauthorized; if the authenticated account has been deactivated (`is_active = false`), the server rejects the request with HTTP 403 Forbidden (`INACTIVE_ACCOUNT`).

---

### User Story 3 - Save, Remove, and Browse Favorite Listings (Priority: P2)

As an authenticated user, I want to add or remove approved listings from my personal Favorites list and browse my saved rooms on a dedicated Saved Listings page, so that I can shortlist and compare properties across sessions without encountering broken entries when a room is removed or re-moderated.

**Why this priority**: Favorite management (UC-10) improves renter retention and decision-making by persisting shortlisted rooms in the existing `favorites` table, building directly on public search, map discovery, and listing details.

**Independent Test**: Using an authenticated user session, add an `approved` listing to favorites, verify persistence across page reload and in the Saved Listings page, verify duplicate-add idempotency, verify that another user cannot view or modify this user's favorites, verify removal updates both the database and UI, and verify clean handling when a saved listing transitions to `pending`/`rejected` or is permanently deleted.

**Acceptance Scenarios**:

1. **Given** an authenticated user browsing the Search list, Map pop-up, or Listing Details page, **When** they click the unfilled Heart (Save) button on an `approved` listing, **Then** the system persists the `(user_id, listing_id)` record in `favorites`, transitions the Heart icon to its filled/active state, and displays a brief confirmation notification.
2. **Given** an authenticated user with saved listings, **When** they open the "Saved Listings" page, **Then** the system retrieves all entries belonging strictly to that user ordered by most recently saved (`created_at DESC`), displaying each available listing's cover image, title, price, area, address, district, and room type.
3. **Given** an authenticated user viewing a listing that is already saved, **When** they click the filled Heart (Unsave) button from Search, Listing Details, or the Saved Listings page, **Then** the system removes the record from `favorites`, reverts the Heart icon to its unfilled state, and removes the card from the Saved Listings grid.
4. **Given** an authenticated user who has not saved any listings (or has removed their last saved listing), **When** they view the Saved Listings page, **Then** the system displays a friendly empty state with a call-to-action button to explore available listings.
5. **Given** an unauthenticated Guest clicking the Heart (Save) button on a listing card or detail page, **When** the click occurs, **Then** no favorite is created and the user is prompted to sign in (with a link to Login and return to the current page).
6. **Given** a previously saved listing whose status was subsequently changed from `approved` to `pending` (e.g., after a landlord edit) or `rejected` (after admin review), **When** the user opens their Saved Listings page, **Then** the entry is gracefully marked as "No longer available" (`isAvailable = false`) with navigation to the unavailable detail page disabled and a direct "Remove" button provided so the user can clean up the entry without encountering errors.
7. **Given** a previously saved listing that was permanently deleted by its landlord, **When** the deletion executes, **Then** the database `ON DELETE CASCADE` constraint automatically removes the corresponding row from `favorites` so the deleted room no longer appears in the user's Saved Listings; if a stale client tab attempts to remove it again, the request resolves cleanly without a server error.
8. **Given** an authenticated user attempting to add a `pending`, `rejected`, or non-existent listing ID to favorites, **When** the server processes the request, **Then** the operation is rejected with HTTP 404 Not Found and no favorite row is created.

---

### Edge Cases

- **Strict Public Contact Isolation**: Automated checks MUST verify that neither the public search endpoint (`GET /api/v1/listings`), the map endpoint, nor the public detail endpoint (`GET /api/v1/listings/:id`) ever includes `phone`, `email`, or landlord private contact objects in its JSON response, even when an authenticated user sends a Bearer token to those public routes.
- **Coordinate Validity on Map Rendering**: All listings in PostgreSQL satisfy `lat BETWEEN -90 AND 90` and `lng BETWEEN -180 AND 180`. Listings sharing identical or near-identical coordinates (e.g., multiple rooms in the same boarding house building) MUST remain selectable on the map (via marker clustering, spiderfying, or clear overlap handling) rather than making lower markers unreachable.
- **Map Pagination vs. Full Filtered Set**: Unlike the paginated 12-item List view, the map view needs to display matching approved markers across the filtered area up to a safe upper bound so users see an accurate spatial distribution without crashing the browser.
- **Invalid Filter Parameters on Map Queries**: Supplying unsupported `provinceCode`, `wardCode` without `provinceCode`, unsupported `roomType`, negative `maxPrice`, or `minAreaM2 > maxAreaM2` MUST fail with the same HTTP 400 validation errors as public list search.
- **Favorite Idempotency & Concurrency**: Double-clicking the Save button or sending concurrent `POST` favorite requests for the same `(user_id, listing_id)` MUST NOT cause an unhandled primary-key conflict (`500`); it MUST resolve idempotently. Likewise, deleting a favorite that was already removed (e.g., via another tab or cascade delete) MUST resolve gracefully without a `500` error.
- **Cross-User Favorites Isolation**: The user identity for all favorite endpoints MUST be derived exclusively from the verified JWT (`req.user.id`). Client-supplied user IDs MUST be ignored so User A can never view, add to, or delete from User B's favorites.
- **Inactive Account Enforcement**: If an authenticated user is deactivated (`is_active = false`) while browsing, subsequent requests to reveal landlord contact information or manage favorites MUST be rejected immediately by `requireAuth` with HTTP 403 `INACTIVE_ACCOUNT`.
- **Moderation Transition After Favoriting**: When a landlord edits an approved listing (resetting it to `pending` per `003-listing-management`), its row in `favorites` remains intact until the listing is re-approved or removed by the user, but the Saved Listings API MUST mark it `isAvailable: false`, omit sensitive/moderation fields (such as `rejectReason`), and prevent broken detail navigation.
- **Post-Login Redirect Safety**: Redirecting a Guest back to the listing detail page after login (triggered from UC-09 or UC-10 prompts) MUST only allow relative internal application paths to prevent open-redirect vulnerabilities.

---

## Requirements *(mandatory)*

### Functional Requirements

#### UC-07: View Listings on Map (Leaflet / OpenStreetMap)
- **FR-001**: The system MUST provide a public map-listings query capability that returns **only** listings with `status = 'approved'`. Listings with `status = 'pending'` or `status = 'rejected'` MUST NEVER be included in map responses.
- **FR-002**: For each returned approved listing, the map dataset MUST include `id`, `title`, `price`, `areaM2`, `address`, `district`, `lat`, `lng`, `coverImageUrl`, and `roomType` (matching existing public listing field conventions), and MUST NOT include landlord contact details (`phone`, `email`) or internal moderation fields (`rejectReason`, `reviewedBy`).
- **FR-003**: The map-listings query MUST support all existing public search filters from `002-search-filtering`: `keyword`, `district`, `provinceCode`, `wardCode`, `roomType`, `maxPrice`, `minAreaM2`, `maxAreaM2`, and `amenityIds`, applying identical input validation and multi-criteria filtering semantics.
- **FR-004**: The frontend Search experience MUST provide a view toggle allowing visitors and authenticated users to switch between List view and Map view while preserving active filter values.
- **FR-005**: The interactive map view MUST be rendered using **Leaflet** and **OpenStreetMap Tile Server** (`tile.openstreetmap.org`) and MUST NOT require or load Google Maps Platform scripts or API keys.
- **FR-006**: Clicking any map marker MUST open an info pop-up displaying the listing's cover image (with a graceful fallback if absent), title, formatted price, area, address, and a navigation link to the full Listing Details page (UC-08).
- **FR-007**: The map view MUST handle dense or co-located markers cleanly, and MUST define explicit loading, empty (no matching listings), and tile/network error states with a direct fallback option to return to List view.

#### UC-09: View Landlord Contact Information
- **FR-008**: The public listing detail endpoint (`GET /api/v1/listings/:id`) and all public discovery endpoints MUST NEVER return landlord contact information (`phone`, `email`, or nested private contact objects), guaranteeing zero contact leakage to unauthenticated Guests.
- **FR-009**: The system MUST expose a dedicated authenticated endpoint (e.g., `GET /api/v1/listings/:id/contact`) protected by the existing `requireAuth` middleware to retrieve the landlord's contact information for a specific listing.
- **FR-010**: The authenticated contact endpoint MUST verify that the target listing exists and has `status = 'approved'`; if the listing does not exist or has status `pending` or `rejected`, the server MUST return HTTP 404 Not Found without revealing landlord details.
- **FR-011**: For a valid `approved` listing and an authenticated active user (`is_active = true`), the contact endpoint MUST return the listing owner's `fullName`, `phone` (nullable string if not provided), and `email` from the `users` table.
- **FR-012**: On the Listing Details page, unauthenticated Guests clicking "View Contact Information" MUST be shown a clear sign-in prompt with links to Login and Register that preserve a safe internal redirect back to the listing detail page after authentication.
- **FR-013**: When an authenticated user clicks "View Contact Information", the UI MUST fetch the contact details on demand from the authenticated endpoint, display only available contact methods (gracefully omitting missing `phone` if `null`), and show clear loading and error states if retrieval fails.

#### UC-10: Manage Favorite Listings
- **FR-014**: The system MUST persist user favorites in the existing `favorites` table (`user_id`, `listing_id`, `created_at`) without introducing new database tables or schema migrations.
- **FR-015**: All favorite management endpoints (list saved listings, add favorite, remove favorite) MUST be protected by the existing `requireAuth` middleware and MUST scope all reads and writes exclusively to the authenticated user (`req.user.id`).
- **FR-016**: Authenticated users MUST be able to add an `approved` listing to their favorites; attempting to favorite a non-existent, `pending`, or `rejected` listing MUST be rejected with HTTP 404 Not Found.
- **FR-017**: Adding a listing that is already in the user's favorites MUST be idempotent (no duplicate records and no HTTP 500 error).
- **FR-018**: Authenticated users MUST be able to remove any listing from their favorites; removing a listing that is not currently saved (e.g., due to a prior deletion or concurrent tab action) MUST complete cleanly without a server error.
- **FR-019**: Authenticated users MUST be able to retrieve their personal Saved Listings ordered by `favorites.created_at DESC` (tie-broken by `listing_id DESC`).
- **FR-020**: For each saved listing returned in the Saved Listings list:
  - If the listing is currently `approved`, the system MUST return `isAvailable: true` along with its public summary fields (`id`, `title`, `price`, `areaM2`, `address`, `district`, `roomType`, `coverImageUrl`, `savedAt`) and allow navigation to the Listing Details page.
  - If the listing still exists in `listings` but is no longer `approved` (`pending` or `rejected`), the system MUST return `isAvailable: false` with minimal safe identification (`id`, `title`, `coverImageUrl`, `savedAt`), MUST NOT expose `rejectReason` or landlord contact info, and the UI MUST display an "Unavailable" status badge, disable navigation to the broken detail page, and allow one-click removal from favorites.
  - If the listing was permanently deleted, the existing `ON DELETE CASCADE` foreign key on `favorites(listing_id)` MUST ensure no orphaned favorite row remains.
- **FR-021**: The UI MUST synchronize the Heart (Save/Unsave) indicator state across Search cards, Map pop-ups, Listing Details, and the Saved Listings page for authenticated users, and MUST prompt unauthenticated Guests to sign in when they click the Heart button.

---

### Key Entities

- **Listing (`listings`)**: Existing core rental property entity (`id`, `owner_id`, `title`, `price`, `area_m2`, `address`, `district`, `province_code`, `ward_code`, `room_type_id`, `lat`, `lng`, `geom`, `status`, `created_at`). Used for map pin projection (`status = 'approved'`), contact ownership lookup (`owner_id`), and favorite availability evaluation.
- **Listing Image (`listing_images`)**: Existing media table (`listing_id`, `url`, `is_cover`, `sort_order`). Supplies `coverImageUrl` for map pop-ups and saved listing cards (selecting `is_cover DESC, sort_order ASC, id ASC`).
- **User (`users`)**: Existing account entity (`id`, `full_name`, `email`, `phone`, `role`, `is_active`). Provides landlord contact details (`full_name`, `phone`, `email`) for UC-09 and authenticated actor identity for UC-09 and UC-10.
- **Favorite (`favorites`)**: Existing junction table linking users to saved listings:
  - `user_id` (bigint, PK, FK -> `users(id) ON DELETE CASCADE`)
  - `listing_id` (bigint, PK, FK -> `listings(id) ON DELETE CASCADE`)
  - `created_at` (timestamptz, default `current_timestamp`) — used to order saved listings from newest to oldest.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of map query responses contain exclusively `approved` listings with valid coordinates (`lat`, `lng`), cover image, title, price, area, and address; 0% of `pending` or `rejected` listings appear on the map across all filter combinations.
- **SC-002**: 100% of public discovery and listing detail responses (`GET /api/v1/listings`, map listings, `GET /api/v1/listings/:id`) contain zero landlord contact fields (`phone`, `email`) for both unauthenticated Guests and authenticated callers.
- **SC-003**: 100% of unauthenticated requests to the landlord contact endpoint and favorite management endpoints are rejected with HTTP 401 Unauthorized, and 100% of deactivated-account requests are rejected with HTTP 403 Forbidden.
- **SC-004**: Authenticated users can toggle a listing's favorite state and see the updated Saved Listings list in under 2 seconds, with 100% state persistence across browser reloads and zero duplicate-entry or cross-user leakage defects.
- **SC-005**: 100% of deleted favorited listings are automatically absent from Saved Listings (zero broken references), and 100% of favorited listings transitioning to `pending` or `rejected` are clearly marked unavailable with working one-click removal.
- **SC-006**: Users can switch between List and Map views, apply filters, inspect a marker pop-up, open listing details, and (when signed in) reveal landlord contact details in under 60 seconds during end-to-end usability verification, using Leaflet/OpenStreetMap with zero Google Maps dependencies.

---

## Assumptions

- **Database Schema Invariance**: No new tables, columns, or migrations are required. All three use cases operate on the existing PostgreSQL + PostGIS schema (`users`, `listings`, `listing_images`, `room_types`, `amenities`, `listing_amenities`, `favorites`) established in migrations `1700000000000_init.js` through `1700000005000_*`.
- **Map Technology Alignment**: Although the earlier PA3 `UseCaseSpecification.md` referenced Google Maps Platform for UC-07, `docs/analysis-and-design/Architecture.md` establishes **Leaflet 1.9 + OpenStreetMap Tile Server** as Roomify's implemented map stack (requiring no API keys). This specification adopts Leaflet/OpenStreetMap as the sole map provider for UC-07.
- **Contact Fields Scope**: The `users` table stores `full_name`, `email`, and nullable `phone`. Social links such as Zalo are not separate columns in `ERD_Roomify.mmd`; therefore UC-09 reveals `fullName`, `phone` (when present), and `email` without requiring schema changes.
- **Authenticated Roles for UC-09 and UC-10**: Any authenticated active user (`tenant`, `landlord`, or `admin`) passing `requireAuth` is permitted to reveal landlord contact information on approved listings and manage their own personal favorites list, scoped strictly to their own `req.user.id`.
- **Reuse of Existing Search Filters**: Map filtering reuses the exact filter parameter schema and validation rules (`keyword`, `district`, `provinceCode`, `wardCode`, `roomType`, `maxPrice`, `minAreaM2`, `maxAreaM2`, `amenityIds`) already implemented in `listingSearchService.js`.

---

## Confirmed Decisions

- **No Google Maps Dependency**: UC-07 strictly uses Leaflet and OpenStreetMap tiles (`tile.openstreetmap.org`), matching `Architecture.md` and `MapLocationPicker.jsx`.
- **Zero Contact Leakage on Public Endpoints**: Public listing detail (`GET /api/v1/listings/:id`), public list search, and map endpoints MUST NEVER expose landlord `phone` or `email`. Contact reveal is exclusively served by a dedicated `requireAuth`-protected endpoint.
- **Clean Handling of Non-Approved vs. Deleted Favorites**: Permanently deleted listings are automatically removed from `favorites` via the existing `ON DELETE CASCADE` constraint. Saved listings whose status changes to `pending` or `rejected` remain removable by the user and are returned with `isAvailable: false` and minimal non-sensitive metadata (no `rejectReason`, no contact info, no broken detail link).
- **Idempotent Favorite Toggles**: Re-adding an existing favorite or removing an already-removed favorite returns a clean success outcome rather than throwing a database constraint error.
- **Safe Post-Login Redirects**: Prompting Guests to sign in from UC-09 (View Contact) or UC-10 (Save Favorite) preserves the current internal route so users return directly to the listing after login.
