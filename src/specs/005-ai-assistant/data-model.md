# Data Model: AI Chat Assistant & Grounded Room Recommendations

**Feature**: [spec.md](./spec.md)  
**Plan**: [plan.md](./plan.md)  
**API Contract**: [contracts/ai-assistant-api.md](./contracts/ai-assistant-api.md)

No new database tables, columns, or migrations are introduced. All recommendation queries read exclusively from Roomify's existing PostgreSQL schema (`listings`, `listing_images`, `room_types`, `amenities`, `listing_amenities`, and `nearby_places`), and chat history is maintained ephemerally per browser session.

---

## 1. Reused Database Entities (Read-Only)

### 1.1 `listings`

| DB Column (`snake_case`) | PostgreSQL Type | API Field (`camelCase`) | Usage in UC-12 |
|---|---|---|---|
| `id` | `bigserial` PK | `id` (`string`) | Canonical listing identifier for navigation to `/listings/:id`. |
| `title` | `varchar(150)` | `title` (`string`) | Matched against location/university keywords and displayed on recommendation cards. |
| `price` | `integer` (> 0) | `price` (`number`) | Filtered by extracted budget (`<= maxPrice`, relaxed up to `+15%`); displayed in VND/month. |
| `area_m2` | `real` (> 0) | `area` (`number`) | Filtered by extracted floor area (`>= minAreaM2`, relaxed down `-15%`); displayed in $\text{m}^2$. |
| `address` | `varchar(255)` | `address` (`string`) | Matched against location/university keywords and displayed on recommendation cards. |
| `district` | `varchar(100)` | `district` (`string`) | Matched against extracted district name and displayed on recommendation cards. |
| `room_type_id` | `integer` FK -> `room_types(id)` | `roomType` (`{ code, name } \| null`) | Optional filter when user mentions room type (e.g., studio, căn hộ, ở ghép). |
| `status` | `varchar(20)` | *(internal filter only)* | **Mandatory filter**: `WHERE l.status = 'approved'`. `pending` and `rejected` rows are strictly excluded. |
| `created_at` | `timestamptz` | *(sort key)* | Orders matching recommendations deterministically (`created_at DESC, id DESC`). |

> **Privacy Exclusion**: `owner_id`, `reject_reason`, `reviewed_by`, and any join to `users` (`phone`, `email`) are **never** selected or transmitted to the LLM or client.

### 1.2 `listing_images`

| DB Column (`snake_case`) | PostgreSQL Type | API Field (`camelCase`) | Usage in UC-12 |
|---|---|---|---|
| `listing_id` | `bigint` FK -> `listings(id)` | *(join key)* | Links thumbnail to listing. |
| `url` | `text` | `thumbnailUrl` (`string \| null`) | Selected via `ORDER BY is_cover DESC, sort_order ASC, id ASC LIMIT 1`. |

### 1.3 `room_types`, `amenities`, `listing_amenities`, `nearby_places`

- **`room_types`**: Matches active codes (`private_room`, `shared_room`, `studio`, `apartment`) when extracted from natural language.
- **`amenities` & `listing_amenities`**: Matches extracted amenity keywords (e.g., `máy lạnh`, `wifi`, `chỗ để xe`, `gác lửng`, `nhà vệ sinh riêng`, `máy giặt`, `nóng lạnh`, `giờ giấc tự do`) via parameterized `ILIKE`/catalog lookup.
- **`nearby_places`**: Optionally matched against extracted university/school/landmark keywords (`np.name ILIKE ...`) when populated for approved listings.

---

## 2. Transient Application & API Models

### 2.1 `ChatTurn` (Request `history[]` item)

| Field | Type | Constraints |
|---|---|---|
| `role` | `'user' \| 'assistant'` | Required enum. |
| `content` | `string` | Required, trimmed, 1 to 2000 characters. |

### 2.2 `ExtractedCriteria` (Internal Backend Structure)

| Field | Type | Description |
|---|---|---|
| `intent` | `'general_chat' \| 'recommendation' \| 'clarification'` | Classified user intent. |
| `maxPrice` | `integer \| null` | Maximum monthly rent in VND (e.g., `"4 triệu"` -> `4000000`). |
| `minPrice` | `integer \| null` | Minimum monthly rent in VND (optional). |
| `minAreaM2` | `number \| null` | Minimum floor area in $\text{m}^2$ (e.g., `"trên 20m2"` -> `20`). |
| `maxAreaM2` | `number \| null` | Maximum floor area in $\text{m}^2$ (optional). |
| `district` | `string \| null` | Normalized district name if detected (e.g., `"Quận 10"`, `"Thủ Đức"`, `"Bình Thạnh"`). |
| `locationKeywords` | `string[]` | University, street, or area keywords (e.g., `["Bách Khoa", "Lý Thường Kiệt"]`). |
| `roomType` | `string \| null` | One of `private_room`, `shared_room`, `studio`, `apartment`. |
| `amenityKeywords` | `string[]` | Extracted amenity terms matched against `amenities.name`. |

### 2.3 `RecommendedListingCard` (Response `recommendedListings[]` item)

```json
{
  "id": "101",
  "title": "Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM",
  "price": 3500000,
  "area": 25.5,
  "address": "268 Lý Thường Kiệt, Phường 14",
  "district": "Quận 10",
  "roomType": {
    "code": "private_room",
    "name": "Phòng trọ riêng"
  },
  "thumbnailUrl": "https://example.com/photos/room-main.jpg"
}
```

---

## 3. Deterministic Constraint Relaxation Flow (UC-12)

1. **Strict Query (`relaxed = false`)**: `status = 'approved'` AND all extracted filters (`maxPrice`, `minPrice`, `minAreaM2`, `maxAreaM2`, `district`/`locationKeywords`, `roomType`, all `amenityIds`).
2. **Relaxation Step 1 (`relaxed = true`)**: If Step 1 returns 0 rows, expand `maxPrice` by `+15%`, relax `minAreaM2` by `-15%`, and keep location + `status = 'approved'`.
3. **Relaxation Step 2 (`relaxed = true`)**: If still 0 rows, drop secondary `amenityIds` and `roomType` constraints while retaining expanded budget (`+15%`) and location + `status = 'approved'`.
4. **No Match (`recommendedListings = []`)**: If still 0 rows, inform the user in Vietnamese that no matching approved rooms are currently available and suggest broadening criteria or using `/search`.
