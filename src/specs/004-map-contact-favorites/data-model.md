# Data Model: Map Discovery, Landlord Contact Reveal, and Favorite Listings

**Feature**: [spec.md](./spec.md)  
**Plan**: [plan.md](./plan.md)  
**API Contract**: [contracts/map-contact-favorites-api.md](./contracts/map-contact-favorites-api.md)

No new database tables, columns, or migrations are introduced. All operations use the existing PostgreSQL + PostGIS schema defined in `backend/migrations/1700000000000_init.js`, `1700000004000_search_room_types.js`, and `1700000005000_*`, synchronized with `docs/analysis-and-design/ERD_Roomify.mmd`.

---

## 1. Reused Database Entities

### 1.1 `listings` (Read-Only in This Feature)

| DB Column (`snake_case`) | PostgreSQL Type | API Field (`camelCase`) | Usage in Feature |
|---|---|---|---|
| `id` | `bigserial` PK | `id` (`string`) | Canonical identifier for map pins, contact lookup, and favorites. |
| `owner_id` | `bigint` FK -> `users(id)` | *(internal only)* | Joined with `users` exclusively inside `GET /api/v1/listings/:id/contact` (UC-09). Never exposed on public endpoints. |
| `title` | `varchar(150)` | `title` (`string`) | Displayed on map pop-ups and saved listing cards. |
| `price` | `integer` (> 0) | `price` (`number`) | Monthly rent in VND; returned for map pins and available favorites. |
| `area_m2` | `real` (> 0) | `areaM2` (`number`) | Area in square meters; returned for map pins and available favorites. |
| `address` | `varchar(255)` | `address` (`string`) | Street address; returned for map pins and available favorites. |
| `district` | `varchar(100)` | `district` (`string`) | District label; used for filtering and display. |
| `province_code` | `varchar(2)` nullable | `provinceCode` (`string \| null`) | Administrative province code filter and display. |
| `ward_code` | `varchar(5)` nullable | `wardCode` (`string \| null`) | Administrative ward code filter and display. |
| `room_type_id` | `integer` FK -> `room_types(id)` | `roomType` (`{ code, name } \| null`) | Room classification filter and badge. |
| `lat` | `double precision` `[-90, 90]` | `lat` (`number`) | WGS 84 latitude for Leaflet marker placement (UC-07). |
| `lng` | `double precision` `[-180, 180]` | `lng` (`number`) | WGS 84 longitude for Leaflet marker placement (UC-07). |
| `status` | `varchar(20)` (`pending` \| `approved` \| `rejected`) | *(internal -> `isAvailable` in UC-10)* | Must be `'approved'` for UC-07 map pins, UC-09 contact reveal, and UC-10 favorite creation. |
| `created_at` | `timestamptz` | *(sort key)* | Tie-breaker / ordering for map listings (`created_at DESC, id DESC`). |

### 1.2 `listing_images` (Read-Only in This Feature)

| DB Column (`snake_case`) | PostgreSQL Type | API Field (`camelCase`) | Usage in Feature |
|---|---|---|---|
| `listing_id` | `bigint` FK -> `listings(id)` | *(join key)* | Links cover photo to listing. |
| `url` | `text` | `coverImageUrl` (`string \| null`) | Selected via `ORDER BY is_cover DESC, sort_order ASC, id ASC LIMIT 1`. |
| `is_cover` | `boolean` | *(sort key)* | Prioritizes cover image selection. |
| `sort_order` | `integer` | *(sort key)* | Deterministic fallback ordering. |

### 1.3 `users` (Read-Only in This Feature)

| DB Column (`snake_case`) | PostgreSQL Type | API Field (`camelCase`) | Usage in Feature |
|---|---|---|---|
| `id` | `bigserial` PK | *(actor / owner join key)* | Authenticated user (`req.user.id`) and listing owner (`listings.owner_id`). |
| `full_name` | `varchar(100)` | `fullName` (`string`) | Returned inside `landlord` object in UC-09. |
| `phone` | `varchar(20)` nullable | `phone` (`string \| null`) | Returned inside `landlord` object in UC-09 only. Never exposed publicly. |
| `email` | `varchar(255)` unique | `email` (`string`) | Returned inside `landlord` object in UC-09 only. Never exposed publicly. |
| `is_active` | `boolean` | *(middleware check)* | Verified live by `requireAuth` (`403 INACTIVE_ACCOUNT` if `false`). |

### 1.4 `favorites` (Read / Write in UC-10)

| DB Column (`snake_case`) | PostgreSQL Type | Constraints | API Field (`camelCase`) |
|---|---|---|---|
| `user_id` | `bigint` NOT NULL | Composite PK `(user_id, listing_id)`, FK -> `users(id) ON DELETE CASCADE` | *(derived from `req.user.id`)* |
| `listing_id` | `bigint` NOT NULL | Composite PK `(user_id, listing_id)`, FK -> `listings(id) ON DELETE CASCADE` | `listingId` (`string`) |
| `created_at` | `timestamptz` NOT NULL | `DEFAULT current_timestamp` | `savedAt` (ISO-8601 `string`) |

---

## 2. Derived API View Models (`camelCase`)

### 2.1 `MapListingPin` (UC-07)
```json
{
  "id": "101",
  "title": "Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM",
  "price": 3500000,
  "areaM2": 25.5,
  "address": "268 Lý Thường Kiệt, Phường 14",
  "district": "Quận 10",
  "provinceCode": "79",
  "wardCode": "27133",
  "lat": 10.772583,
  "lng": 106.657806,
  "roomType": { "code": "private_room", "name": "Phòng trọ riêng" },
  "coverImageUrl": "https://example.com/photos/room-main.jpg"
}
```

### 2.2 `LandlordContact` (UC-09)
```json
{
  "listingId": "101",
  "landlord": {
    "fullName": "Nguyễn Văn An",
    "phone": "0901234567",
    "email": "an.landlord@example.com"
  }
}
```

### 2.3 `FavoriteEntry` (UC-10)

- **When `listings.status === 'approved'`** (`isAvailable: true`):
  Contains full public summary inside `listing`: `id`, `title`, `price`, `areaM2`, `address`, `district`, `provinceCode`, `wardCode`, `roomType`, `coverImageUrl`.
- **When `listings.status !== 'approved'`** (`pending` or `rejected`, `isAvailable: false`):
  Contains minimal safe metadata inside `listing`: `id`, `title`, `coverImageUrl`. Excludes `price`, `areaM2`, `address`, `district`, `description`, `rejectReason`, and landlord contact data.

---

## 3. State & Visibility Transitions

| Listing Lifecycle Event | Effect on UC-07 (Map) | Effect on UC-09 (Contact) | Effect on UC-10 (Favorites) |
|---|---|---|---|
| Created (`pending`) | Excluded | `404 NOT_FOUND` | Cannot add (`404 NOT_FOUND`) |
| Approved (`approved`) | Visible as marker | Contact revealable by active authenticated users | Can add, view (`isAvailable: true`), and remove |
| Edited by landlord (`approved` -> `pending`) | Immediately removed from map | Immediately returns `404 NOT_FOUND` | Remains in `favorites` with `isAvailable: false` (minimal safe fields, one-click remove) |
| Rejected by admin (`rejected`) | Excluded | `404 NOT_FOUND` | Remains in `favorites` with `isAvailable: false` (no `rejectReason` exposed, one-click remove) |
| Deleted by landlord (UC-17) | Immediately removed from map | `404 NOT_FOUND` | Automatically removed from `favorites` via `ON DELETE CASCADE`; stale `DELETE` calls succeed idempotently |
