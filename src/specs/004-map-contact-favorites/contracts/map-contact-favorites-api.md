# Map Discovery, Landlord Contact & Favorites API Contract

**Feature**: [spec.md](../spec.md)  
**Data Model**: [data-model.md](../data-model.md)  
**Plan**: [plan.md](../plan.md)

This contract is the single source of truth for parallel implementation by **Backend (TV4)** and **Frontend (TV3)**.

All endpoints reside under `/api/v1`, use strict `camelCase` JSON property names, and return Roomify's standardized envelopes:
- **Success (`sendSuccess`)**: `{ "success": true, "data": <payload> }`
- **Error (`errorHandler`)**: `{ "success": false, "error": { "code": "<ERROR_CODE>", "message": "<Descriptive error text>" } }`

### Endpoint Summary Table

| Use Case | Method & Path | Auth Middleware | Primary Purpose |
|---|---|---|---|
| UC-07 | `GET /api/v1/listings/map` | Public (none) | Fetch `approved` listings with coordinates (`lat`, `lng`) and summary data for Leaflet/OpenStreetMap, supporting all existing search filters. |
| UC-08 (Guardrail) | `GET /api/v1/listings/:id` | Public (none) | Existing public listing detail endpoint. **MUST NEVER** include landlord `phone` or `email`. |
| UC-09 | `GET /api/v1/listings/:id/contact` | `requireAuth` | Reveal landlord contact info (`fullName`, `phone`, `email`) for an `approved` listing. |
| UC-10 | `GET /api/v1/favorites` | `requireAuth` | Retrieve the authenticated user's saved listings (handling `approved` vs. unavailable listings cleanly) plus `favoriteIds`. |
| UC-10 | `POST /api/v1/favorites/:listingId` | `requireAuth` | Add an `approved` listing to the authenticated user's favorites (idempotent). |
| UC-10 | `DELETE /api/v1/favorites/:listingId` | `requireAuth` | Remove a listing from the authenticated user's favorites (idempotent). |

---

## 1. `GET /api/v1/listings/map` (UC-07 — Public Map Discovery)

Returns `approved` listings with geographic coordinates (`lat`, `lng`) and lightweight pop-up summary fields for rendering markers on a Leaflet/OpenStreetMap map.

> **Route Order Requirement**: MUST be registered in `backend/src/routes/listingRoutes.js` **BEFORE** `GET /:id` so Express never treats `"map"` as a listing ID.

### Request

- **Authentication**: None (public endpoint).
- **Query Parameters** (strict Zod validation — unknown parameters are rejected with `400 VALIDATION_ERROR`):

| Parameter | Type | Required | Validation Rules |
|---|---|:---:|---|
| `keyword` | string | No | Max 200 chars; trimmed, matches `title`, `address`, or `district` (case-insensitive). |
| `district` | string | No | 1 to 100 chars; must match an existing approved listing's district. |
| `provinceCode` | string | No | 2-digit string (`^\d{2}$`); validated against `shared/vietnam-administrative-units.json`. |
| `wardCode` | string | No | 5-digit string (`^\d{5}$`); requires `provinceCode` and must belong to that province. |
| `roomType` | string | No | Active room type code (`private_room`, `shared_room`, `studio`, `apartment`). |
| `maxPrice` | integer | No | Integer in `[1, 2147483647]` (VND). |
| `minAreaM2` | number | No | Positive finite number (`<= maxAreaM2` when both are provided). |
| `maxAreaM2` | number | No | Positive finite number (`>= minAreaM2` when both are provided). |
| `amenityIds` | integer \| integer[] | No | Repeated query param or single positive integer; every ID must exist in `amenities`. Listings must contain **all** selected amenities. |

### Responses

#### Success: `200 OK`
```json
{
  "success": true,
  "data": {
    "listings": [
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
        "roomType": {
          "code": "private_room",
          "name": "Phòng trọ riêng"
        },
        "coverImageUrl": "https://example.com/photos/room-main.jpg"
      }
    ],
    "total": 1,
    "limit": 200,
    "truncated": false
  }
}
```

- `total`: Total count of matching `approved` listings in the database.
- `limit`: Server safety cap (`200`).
- `truncated`: `true` if `total > limit`, otherwise `false`.
- **Empty result**: Returns `200 OK` with `"listings": []`, `"total": 0`, `"limit": 200`, `"truncated": false`.
- **Privacy guarantee**: Response objects MUST NEVER contain `phone`, `email`, `ownerId`, `rejectReason`, or `reviewedBy`.

#### Error: `400 Bad Request`
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "minAreaM2: Minimum area must not exceed maximum area"
  }
}
```
*(Also returned for unsupported `provinceCode`, `wardCode` without `provinceCode`, unsupported `roomType`, unsupported `amenityIds`, unsupported `district`, or unknown query parameters.)*

---

## 2. `GET /api/v1/listings/:id/contact` (UC-09 — Authenticated Landlord Contact Reveal)

Retrieves the landlord's contact information (`fullName`, `phone`, `email`) for a specific `approved` listing.

> **Privacy Invariant**: The existing public endpoint `GET /api/v1/listings/:id` MUST remain strictly free of landlord `phone` and `email`. Guests can only obtain contact details after authenticating and calling this endpoint.

### Request

- **Headers**:
  ```http
  Authorization: Bearer <valid_jwt_token>
  ```
- **Middleware**: `requireAuth` (any active role: `tenant`, `landlord`, or `admin`).
- **Path Parameters**:
  - `id`: Positive BIGINT string (`^[1-9]\d{0,18}$`, `<= 9223372036854775807`).

### Responses

#### Success: `200 OK`
```json
{
  "success": true,
  "data": {
    "listingId": "101",
    "landlord": {
      "fullName": "Nguyễn Văn An",
      "phone": "0901234567",
      "email": "an.landlord@example.com"
    }
  }
}
```
*(If the landlord has not set a phone number in `users.phone`, `"phone"` is `null` and the frontend displays only the available contact methods.)*

#### Error: `400 Bad Request` (Invalid listing ID)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A valid listing ID is required"
  }
}
```

#### Error: `401 Unauthorized` (Missing, malformed, or expired Bearer token)
```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "A Bearer session token is required"
  }
}
```

#### Error: `403 Forbidden` (Deactivated user account)
```json
{
  "success": false,
  "error": {
    "code": "INACTIVE_ACCOUNT",
    "message": "Account is inactive"
  }
}
```

#### Error: `404 Not Found` (Listing does not exist, or status is `pending` / `rejected`)
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Listing not found"
  }
}
```

---

## 3. `GET /api/v1/favorites` (UC-10 — List User's Saved Listings)

Returns all listings saved by the authenticated user (`req.user.id`), ordered by most recently saved (`favorites.created_at DESC, favorites.listing_id DESC`).

### Request

- **Headers**:
  ```http
  Authorization: Bearer <valid_jwt_token>
  ```
- **Middleware**: `requireAuth` (scoped strictly to `req.user.id`).
- **Query Parameters**: None (strictly no unsupported query params required).

### Responses

#### Success: `200 OK`
```json
{
  "success": true,
  "data": {
    "favorites": [
      {
        "listingId": "101",
        "savedAt": "2026-12-06T05:10:00.000Z",
        "isAvailable": true,
        "listing": {
          "id": "101",
          "title": "Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM",
          "price": 3500000,
          "areaM2": 25.5,
          "address": "268 Lý Thường Kiệt, Phường 14",
          "district": "Quận 10",
          "provinceCode": "79",
          "wardCode": "27133",
          "roomType": {
            "code": "private_room",
            "name": "Phòng trọ riêng"
          },
          "coverImageUrl": "https://example.com/photos/room-main.jpg"
        }
      },
      {
        "listingId": "95",
        "savedAt": "2026-12-05T11:20:00.000Z",
        "isAvailable": false,
        "listing": {
          "id": "95",
          "title": "Studio mini đầy đủ nội thất Bình Thạnh",
          "coverImageUrl": "https://example.com/photos/studio-thumb.jpg"
        }
      }
    ],
    "favoriteIds": ["101", "95"],
    "total": 2
  }
}
```

- **Available listing (`status === 'approved'`)**: `isAvailable: true` with full public summary fields.
- **Unavailable listing (`status === 'pending'` or `'rejected'`)**: `isAvailable: false` with minimal safe `listing` object (`id`, `title`, `coverImageUrl` only). `rejectReason`, `description`, `price`, `address`, and landlord contact info are strictly omitted.
- **Deleted listing**: Automatically absent because `favorites.listing_id` references `listings(id) ON DELETE CASCADE`.
- **Empty list**: Returns `200 OK` with `"favorites": []`, `"favoriteIds": []`, `"total": 0`.

#### Error: `401 Unauthorized` / `403 Forbidden`
Standard `requireAuth` error envelopes (`UNAUTHORIZED` or `INACTIVE_ACCOUNT`).

---

## 4. `POST /api/v1/favorites/:listingId` (UC-10 — Add Listing to Favorites)

Adds an `approved` listing to the authenticated user's personal favorites list. Idempotent if the listing is already saved by the user.

### Request

- **Headers**:
  ```http
  Authorization: Bearer <valid_jwt_token>
  ```
- **Middleware**: `requireAuth`.
- **Path Parameters**:
  - `listingId`: Positive BIGINT string (`^[1-9]\d{0,18}$`, `<= 9223372036854775807`).
- **Body**: Omitted or empty `{}`. (If a non-empty JSON body with unknown keys is sent, reject with `400 VALIDATION_ERROR`.)

### Responses

#### Success: `201 Created` (Newly saved) or `200 OK` (Already saved — idempotent)
```json
{
  "success": true,
  "data": {
    "listingId": "101",
    "saved": true,
    "savedAt": "2026-12-06T05:10:00.000Z"
  }
}
```

#### Error: `400 Bad Request`
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A valid listing ID is required"
  }
}
```

#### Error: `401 Unauthorized` / `403 Forbidden`
Standard `requireAuth` error envelopes (`UNAUTHORIZED` or `INACTIVE_ACCOUNT`).

#### Error: `404 Not Found` (Listing does not exist, or status is `pending` / `rejected`)
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Listing not found"
  }
}
```

---

## 5. `DELETE /api/v1/favorites/:listingId` (UC-10 — Remove Listing from Favorites)

Removes a listing from the authenticated user's personal favorites list. Works for both available (`approved`) and unavailable (`pending`/`rejected`) saved entries, and resolves idempotently if the entry was already deleted (e.g., via landlord listing deletion cascade or concurrent tab).

### Request

- **Headers**:
  ```http
  Authorization: Bearer <valid_jwt_token>
  ```
- **Middleware**: `requireAuth`.
- **Path Parameters**:
  - `listingId`: Positive BIGINT string (`^[1-9]\d{0,18}$`, `<= 9223372036854775807`).
- **Body**: Omitted or empty `{}`.

### Responses

#### Success: `200 OK`
```json
{
  "success": true,
  "data": {
    "listingId": "101",
    "saved": false,
    "removed": true
  }
}
```
*(If the listing was not in the user's favorites—for example, already removed or cascade-deleted—returns `200 OK` with `"saved": false, "removed": false`.)*

#### Error: `400 Bad Request`
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A valid listing ID is required"
  }
}
```

#### Error: `401 Unauthorized` / `403 Forbidden`
Standard `requireAuth` error envelopes (`UNAUTHORIZED` or `INACTIVE_ACCOUNT`).

---

## 6. HTTP Error Code Reference

| HTTP Status | Error Code | Trigger Conditions |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Malformed `id`/`listingId`, invalid map filter query parameters, unknown query/body fields, malformed JSON body. |
| `401` | `UNAUTHORIZED` | Missing/invalid/expired `Authorization: Bearer <token>` on `/listings/:id/contact` or `/favorites*`, or deleted session user. |
| `403` | `INACTIVE_ACCOUNT` | Authenticated user account has `is_active = false`. |
| `404` | `NOT_FOUND` | Listing does not exist or is not `approved` when requesting `/listings/:id/contact` or `POST /favorites/:listingId`. |
| `500` | `INTERNAL` | Unexpected unhandled server or database error. |
