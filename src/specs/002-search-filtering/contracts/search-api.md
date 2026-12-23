# Search API Contract

**Performed by:** Nguyễn Hữu Nghĩa | **Reviewed by:** Đỗ Quốc Đại | **Edited by:** Nguyễn Hữu Nghĩa

**Feature**: [spec.md](../spec.md)

**Data model**: [data-model.md](../data-model.md)

All endpoints are public, read-only, and under `/api/v1`. They require no authorization header. JSON errors use the existing `{ "success": false, "error": { "code": "...", "message": "..." } }` envelope. Successful non-paginated responses use `{ "success": true, "data": ... }`.

## `GET /listings/filters`

Returns the filter choices available for public approved listings.

### Success: `200`

```json
{
  "success": true,
  "data": {
    "districts": ["Bình Thạnh", "Thủ Đức"],
    "provinces": [{ "code": "01", "name": "Thành phố Hà Nội", "wards": [{ "code": "00004", "name": "Phường Ba Đình" }] }],
    "roomTypes": [
      { "code": "private_room", "name": "Phòng trọ riêng" },
      { "code": "shared_room", "name": "Phòng ở ghép" },
      { "code": "studio", "name": "Studio / căn hộ mini" },
      { "code": "apartment", "name": "Căn hộ chung cư" }
    ],
    "amenities": [
      { "id": "1", "name": "Wifi" }
    ]
  }
}
```

Districts are distinct values from approved listings, sorted by display name. `provinces` is the full post-merger administrative catalog, independent of listing count; each province contains its wards, communes and special zones. Room types are active catalog entries. Amenities are all entries in the seeded amenity catalog, including entries not yet used by approved listings. The room-type values above are the confirmed initial catalog; do not add a whole-house category in this version.

## `GET /listings`

Returns one page of approved listing summaries. Repeated `amenityIds` parameters are supported.

### Query parameters

| Name | Type | Required | Rules |
|---|---|---:|---|
| `keyword` | string | No | Trim and normalize repeated spaces; match title, address, or district. |
| `district` | string | No | Must match a supported district value. Retained as an API filter; the current UI searches district text through `keyword` and has no separate district selector. |
| `provinceCode` | 2-digit string | No | Must match a catalog province code; leading zeroes are significant. |
| `wardCode` | 5-digit string | No | Requires `provinceCode` and must belong to that province. Includes communes and special zones. |
| `roomType` | string | No | Must match an active room-type catalog code. |
| `maxPrice` | positive integer | No | Inclusive VND/month maximum. |
| `minAreaM2` | positive number | No | Inclusive lower area bound. |
| `maxAreaM2` | positive number | No | Inclusive upper area bound. |
| `amenityIds` | repeated positive integer | No | Every selected amenity must match; duplicate IDs are normalized to unique IDs. |
| `page` | positive integer | No | Defaults to `1`; fixed page size is `12`. |

Unknown query parameters, malformed values, unsupported filter values, and `minAreaM2 > maxAreaM2` return `400 VALIDATION_ERROR`. Criteria are never silently dropped.

### Success: `200`

```json
{
  "success": true,
  "data": [
    {
      "id": "123",
      "title": "Room near campus",
      "price": 4500000,
      "areaM2": 24,
      "address": "Example street",
      "district": "Bình Thạnh",
      "provinceCode": null,
      "wardCode": null,
      "roomType": { "code": "private_room", "name": "Phòng trọ riêng" },
      "coverImageUrl": null,
      "amenities": [{ "id": "1", "name": "Wifi" }],
      "createdAt": "2026-11-12T10:00:00.000Z"
    }
  ],
  "pagination": { "page": 1, "limit": 12, "total": 1 }
}
```

Other example values are illustrative. `roomType` is null only for an existing listing that cannot be reliably classified; its card displays “Chưa phân loại”, and it is excluded whenever a room-type filter is selected. Return only explicitly selected public fields, with no owner or account details. Results are ordered by `created_at DESC, id DESC`. An empty match is `200` with an empty `data` array and `pagination.total` equal to zero.

`provinceCode` and `wardCode` are null for legacy listings until their post-merger location is verified and assigned. Searches by these codes exclude unclassified legacy listings; the existing district query remains available for compatibility.

The current landlord listing create/update endpoints do not accept province/ward codes. Until a separate trusted process populates verified values, newly created listings are also unclassified for those filters.

## `GET /listings/{id}`

Returns a public detail projection only when the listing exists and is administrator-approved. The response includes the public summary fields plus `description`, geographic coordinates (`lat`, `lng`), ordered public `images`, amenity names/IDs (`amenities`), and ordered nearby places (`nearbyPlaces`). It strictly excludes owner/account details (`ownerId`), moderation metadata (`reviewedBy`, `rejectReason`), and private landlord contact data (`phone`, `email`).

- `200`: `{ "success": true, "data": { ... } }`
- `400 VALIDATION_ERROR`: malformed identifier.
- `404 NOT_FOUND`: missing or non-approved listing; pending and rejected records are indistinguishable from missing records.

### Success: `200`

```json
{
  "success": true,
  "data": {
    "id": "123",
    "title": "Room near campus",
    "description": "Spacious bright room with balcony.",
    "price": 4500000,
    "areaM2": 24,
    "address": "Example street",
    "district": "Bình Thạnh",
    "provinceCode": null,
    "wardCode": null,
    "lat": 10.772583,
    "lng": 106.657806,
    "roomType": { "code": "private_room", "name": "Phòng trọ riêng" },
    "coverImageUrl": "https://example.test/cover.jpg",
    "images": [
      { "url": "https://example.test/cover.jpg", "isCover": true }
    ],
    "amenities": [
      { "id": "1", "name": "Wifi" }
    ],
    "nearbyPlaces": [
      {
        "id": "11",
        "category": "university",
        "name": "ĐH Bách Khoa TP.HCM",
        "distanceM": 250,
        "lat": 10.7731,
        "lng": 106.6596
      }
    ],
    "createdAt": "2026-11-12T10:00:00.000Z"
  }
}
```

The detail `data` object contains the summary fields shown above plus `description`, `lat` (number), `lng` (number), `images`, and `nearbyPlaces`. Each image contains only `url` and `isCover`, ordered by `sort_order ASC, id ASC`. The `amenities` array uses the same `{ "id", "name" }` projection as search summaries. The `nearbyPlaces` array contains `{ "id", "category", "name", "distanceM", "lat", "lng" }` objects (`lat` and `lng` are `number | null`), ordered by `distance_m ASC, id ASC`, and defaults to `[]` when no nearby places are recorded for the listing. Private landlord contact fields (`phone`, `email`) and moderation/owner metadata are never included in this response.

## Query and Result Semantics

- All search categories combine with AND semantics; keyword text can match any of title, address, or district. Province and ward filters match the corresponding verified listing codes.
- Keyword matching is case-insensitive substring matching; wildcard characters in user input are treated literally.
- Multiple selected amenities use all-required semantics.
- Price and area bounds are inclusive.
- Search results and detail reads always apply the approved-status predicate on the server.
- SQL values are parameterized; sort expressions and selected columns are fixed by the server.
- The API returns the existing standard error envelope for validation, not-found, and server failures. Server failures are not converted into successful empty results.
