# Admin Listing Moderation API

**Feature**: [Listing Management](../spec.md)  
**Data model**: [data-model.md](../data-model.md)

All endpoints use the `/api/v1/admin` base path and require an active administrator
session (`Authorization: Bearer <token>`). Responses use the standard
`{ "success": true, "data": ... }` envelope; errors use
`{ "success": false, "error": { "code": "...", "message": "..." } }`.

## Pending and reviewed queue

### `GET /api/v1/admin/listings?status=pending`

`status` is optional and accepts `pending` (default), `approved`, or `rejected`.
At most 100 items are returned. Pending items are oldest-first; reviewed items
are newest-first. Queue items include listing ID/title/rent/status/timestamps and
landlord name/email.

### `GET /api/v1/admin/listings/:id`

Returns the inspection details: description, monthly rent, area, address,
coordinates, room type, amenities, image URLs, landlord name/email/phone,
moderation status/reason, nearby-sync state, and saved nearby-place records.
The current listing schema does not define deposit or occupancy fields.

## Approve and reject

### `POST /api/v1/admin/listings/:id/approve`

Send an empty JSON object. A pending listing is changed to `approved`, with
`reviewed_by` and `reviewed_at` set in the same transaction. Nearby Places sync
then runs for a 2 km radius. Success returns the listing and:

```json
{
  "listing": { "id": "101", "status": "approved", "reviewedAt": "..." },
  "nearbySync": { "status": "synced", "placeCount": 4, "emptyCategories": [] }
}
```

If the Google API key is missing, the provider fails, or persistence fails, the
listing remains approved and `nearbySync.status` is `pending_sync` with a warning.
The listing is public because its moderation status is `approved`; nearby-sync
failure never rolls back moderation.

### `POST /api/v1/admin/listings/:id/reject`

```json
{
  "categories": ["address_mismatch"],
  "feedback": "Please correct the pinned map location to match the address."
}
```

`categories` must contain one or more unique values from `blurry_photos`,
`address_mismatch`, `unrealistic_pricing`, `duplicate_spam`, and
`incomplete_information`. Trimmed `feedback` must be 10–350 characters. The
selected category labels and feedback are stored together in `rejectReason`,
which the landlord can read from the My Listings page. Rejection requires the
listing to still be pending; the current project has no email or push
notification service for moderation feedback.

Both decision endpoints return `409 LISTING_ALREADY_REVIEWED` if another admin
or a landlord update has already changed the moderation state.

## Retry nearby data

### `POST /api/v1/admin/listings/:id/nearby-sync`

Send an empty JSON object for an approved listing. The server queries the
OpenStreetMap Overpass API for schools, universities, colleges and nearby Bach
Hoa Xanh stores within 2 km, stores the nearest results and their OSM object
IDs, and returns `nearbySync.status` as `synced` or `pending_sync`. No API key
or billing account is required. On provider failure, the response contains a
warning so the Admin can retry later. Non-approved listings return
`409 LISTING_NOT_APPROVED`.

Approved public listing details also expose `nearbySyncStatus` and a
`nearbyPlaces` array read from the Roomify database, along with
`nearbyCategoryStatuses` (`education` and `bach_hoa_xanh`, each `found` or
`no_locations`). Empty category results are persisted so the public detail page
can report “No locations found within 2 km” accurately; public page views do
not call Overpass. Nearby results include OpenStreetMap attribution. OSM
coverage may be incomplete and the public Overpass service is best-effort.
