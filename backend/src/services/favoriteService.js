const { z } = require('zod');
const { query } = require('../db');
const AppError = require('../utils/AppError');
const { isDatabaseId } = require('../utils/databaseId');

const emptyBodySchema = z.object({}).strict();

function assertListingId(listingId) {
  if (!isDatabaseId(listingId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid listing ID is required');
  }
  return listingId;
}

function assertEmptyBody(body) {
  if (body === undefined) return;
  emptyBodySchema.parse(body);
}

function toIsoTimestamp(value) {
  return value instanceof Date ? value.toISOString() : value;
}

function formatFavoriteRow(row) {
  const listingId = String(row.listing_id);
  const savedAt = toIsoTimestamp(row.saved_at);
  const isAvailable = row.status === 'approved';

  if (!isAvailable) {
    return {
      listingId,
      savedAt,
      isAvailable: false,
      listing: {
        id: listingId,
        title: row.title,
        coverImageUrl: row.cover_image_url || null,
      },
    };
  }

  return {
    listingId,
    savedAt,
    isAvailable: true,
    listing: {
      id: listingId,
      title: row.title,
      price: Number(row.price),
      areaM2: Number(row.area_m2),
      address: row.address,
      district: row.district,
      provinceCode: row.province_code || null,
      wardCode: row.ward_code || null,
      roomType: row.room_type_code
        ? { code: row.room_type_code, name: row.room_type_name }
        : null,
      coverImageUrl: row.cover_image_url || null,
    },
  };
}

async function listUserFavorites(userId) {
  const result = await query(
    `SELECT f.listing_id, f.created_at AS saved_at,
        l.status, l.title, l.price, l.area_m2, l.address, l.district,
        l.province_code, l.ward_code,
        rt.code AS room_type_code, rt.name AS room_type_name,
        (SELECT image.url
          FROM listing_images image
          WHERE image.listing_id = l.id
          ORDER BY image.is_cover DESC, image.sort_order ASC, image.id ASC
          LIMIT 1) AS cover_image_url
      FROM favorites f
      INNER JOIN listings l ON l.id = f.listing_id
      LEFT JOIN room_types rt ON rt.id = l.room_type_id
      WHERE f.user_id = $1
      ORDER BY f.created_at DESC, f.listing_id DESC`,
    [userId]
  );

  const favorites = result.rows.map(formatFavoriteRow);
  return {
    favorites,
    favoriteIds: favorites.map((item) => item.listingId),
    total: favorites.length,
  };
}

async function addFavorite(userId, listingId, body) {
  assertListingId(listingId);
  assertEmptyBody(body);

  const approvedListing = await query(
    "SELECT id FROM listings WHERE id = $1 AND status = 'approved' LIMIT 1",
    [listingId]
  );
  if (!approvedListing.rows.length) {
    throw new AppError(404, 'NOT_FOUND', 'Listing not found');
  }

  const inserted = await query(
    `INSERT INTO favorites (user_id, listing_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id, listing_id) DO NOTHING
     RETURNING created_at`,
    [userId, listingId]
  );

  if (inserted.rows.length) {
    return {
      created: true,
      data: {
        listingId: String(listingId),
        saved: true,
        savedAt: toIsoTimestamp(inserted.rows[0].created_at),
      },
    };
  }

  const existing = await query(
    'SELECT created_at FROM favorites WHERE user_id = $1 AND listing_id = $2 LIMIT 1',
    [userId, listingId]
  );

  return {
    created: false,
    data: {
      listingId: String(listingId),
      saved: true,
      savedAt: existing.rows[0] ? toIsoTimestamp(existing.rows[0].created_at) : new Date().toISOString(),
    },
  };
}

async function removeFavorite(userId, listingId, body) {
  assertListingId(listingId);
  assertEmptyBody(body);

  const deleted = await query(
    'DELETE FROM favorites WHERE user_id = $1 AND listing_id = $2 RETURNING listing_id',
    [userId, listingId]
  );

  return {
    listingId: String(listingId),
    saved: false,
    removed: deleted.rows.length > 0,
  };
}

module.exports = {
  listUserFavorites,
  addFavorite,
  removeFavorite,
};
