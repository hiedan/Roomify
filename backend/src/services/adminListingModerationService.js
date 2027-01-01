const { z } = require('zod');
const { pool, query } = require('../db');
const AppError = require('../utils/AppError');
const { isDatabaseId } = require('../utils/databaseId');
const nearbyPlaces = require('./nearbyPlaceService');

const listingIdSchema = z.string().refine(isDatabaseId, 'A valid listing ID is required');
const listQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
}).strict();
const rejectionSchema = z.object({
  categories: z.array(z.enum([
    'blurry_photos',
    'address_mismatch',
    'unrealistic_pricing',
    'duplicate_spam',
    'incomplete_information',
  ])).min(1).max(5),
  feedback: z.string().trim().min(10).max(350),
}).strict().superRefine(({ categories }, context) => {
  if (new Set(categories).size !== categories.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['categories'], message: 'Categories must be unique' });
  }
});

const categoryLabels = {
  blurry_photos: 'Ảnh mờ/gây hiểu nhầm',
  address_mismatch: 'Sai địa chỉ/vị trí bản đồ',
  unrealistic_pricing: 'Giá không hợp lý',
  duplicate_spam: 'Tin trùng lặp/spam',
  incomplete_information: 'Thông tin chưa đầy đủ',
};

function listingId(rawId) {
  if (typeof rawId !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid listing ID is required');
  }
  return listingIdSchema.parse(rawId);
}

function toListing(row) {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    title: row.title,
    description: row.description,
    price: row.price,
    areaM2: Number(row.area_m2),
    address: row.address,
    district: row.district,
    lat: Number(row.lat),
    lng: Number(row.lng),
    status: row.status,
    rejectReason: row.reject_reason || null,
    nearbySyncStatus: row.nearby_sync_status,
    nearbySyncUpdatedAt: row.nearby_sync_updated_at,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    roomType: row.room_type_id ? {
      id: row.room_type_id,
      code: row.room_type_code,
      name: row.room_type_name,
    } : null,
    landlord: {
      fullName: row.owner_full_name,
      email: row.owner_email,
      phone: row.owner_phone || null,
    },
  };
}

async function listListings(rawQuery) {
  const { status } = listQuerySchema.parse(rawQuery);
  const order = status === 'pending' ? 'l.created_at ASC, l.id ASC' : 'l.reviewed_at DESC NULLS LAST, l.id DESC';
  const { rows } = await query(
    `SELECT l.id, l.title, l.price, l.status, l.created_at, l.reviewed_at,
            u.full_name AS owner_full_name, u.email AS owner_email
     FROM listings l
     JOIN users u ON u.id = l.owner_id
     WHERE l.status = $1
     ORDER BY ${order}
     LIMIT 100`,
    [status]
  );
  return {
    listings: rows.map(row => ({
      id: String(row.id),
      title: row.title,
      price: row.price,
      status: row.status,
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at,
      landlord: { fullName: row.owner_full_name, email: row.owner_email },
    })),
  };
}

async function getListing(rawId) {
  const id = listingId(rawId);
  const { rows } = await query(
    `SELECT l.id, l.owner_id, l.title, l.description, l.price, l.area_m2,
            l.address, l.district, l.lat, l.lng, l.status, l.reject_reason,
            l.nearby_sync_status, l.nearby_sync_updated_at, l.created_at, l.reviewed_at,
            rt.id AS room_type_id, rt.code AS room_type_code, rt.name AS room_type_name,
            u.full_name AS owner_full_name, u.email AS owner_email, u.phone AS owner_phone
     FROM listings l
     JOIN users u ON u.id = l.owner_id
     LEFT JOIN room_types rt ON rt.id = l.room_type_id
     WHERE l.id = $1`,
    [id]
  );
  if (!rows[0]) throw new AppError(404, 'NOT_FOUND', 'Listing not found');
  const listing = toListing(rows[0]);
  const [images, amenitiesResult, nearbyResult, nearbyCategoriesResult] = await Promise.all([
    query(
      'SELECT id, url, is_cover, sort_order FROM listing_images WHERE listing_id = $1 ORDER BY sort_order ASC, id ASC',
      [id]
    ),
    query(
      `SELECT a.id, a.name, a.icon FROM listing_amenities la
       JOIN amenities a ON a.id = la.amenity_id
       WHERE la.listing_id = $1 ORDER BY a.id ASC`,
      [id]
    ),
    query(
      `SELECT id, category, name, address, distance_m, lat, lng, source_place_id, retrieved_at
       FROM nearby_places WHERE listing_id = $1
       ORDER BY category, distance_m, id`,
      [id]
    ),
    query(
      `SELECT category, status, retrieved_at FROM nearby_place_sync_results
       WHERE listing_id = $1 ORDER BY category`,
      [id]
    ),
  ]);
  return {
    listing: {
      ...listing,
      images: images.rows.map(image => ({
        id: String(image.id),
        url: image.url,
        isCover: image.is_cover,
        sortOrder: image.sort_order,
      })),
      amenities: amenitiesResult.rows.map(amenity => ({
        id: String(amenity.id),
        name: amenity.name,
        icon: amenity.icon,
      })),
      nearbyPlaces: nearbyResult.rows.map(place => ({
        id: String(place.id),
        category: place.category,
        name: place.name,
        address: place.address,
        distanceKm: Math.round(place.distance_m / 10) / 100,
        lat: place.lat === null ? null : Number(place.lat),
        lng: place.lng === null ? null : Number(place.lng),
        sourcePlaceId: place.source_place_id,
        retrievedAt: place.retrieved_at,
      })),
      nearbyCategoryStatuses: nearbyCategoriesResult.rows.map(result => ({
        category: result.category,
        status: result.status,
        retrievedAt: result.retrieved_at,
      })),
    },
  };
}

async function authorizedAdmin(client, actorId) {
  const { rows } = await client.query(
    'SELECT role, is_active FROM users WHERE id = $1 FOR UPDATE',
    [actorId]
  );
  if (!rows[0]) throw new AppError(401, 'UNAUTHORIZED', 'Session account no longer exists');
  if (!rows[0].is_active) throw new AppError(403, 'INACTIVE_ACCOUNT', 'Account is inactive');
  if (rows[0].role !== 'admin') throw new AppError(403, 'FORBIDDEN', 'Administrator access is required');
}

async function transitionListing(actorId, id, transition) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query('BEGIN');
    await authorizedAdmin(client, actorId);
    const { rows } = await client.query('SELECT status FROM listings WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new AppError(404, 'NOT_FOUND', 'Listing not found');
    if (rows[0].status !== 'pending') {
      throw new AppError(409, 'LISTING_ALREADY_REVIEWED', 'This listing has already been reviewed');
    }
    const updated = await client.query(transition.sql, transition.values);
    if (!updated.rows[0]) throw new Error('Moderation transition did not update the listing');
    await client.query('COMMIT');
    return updated.rows[0];
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw err;
  } finally {
    client.release(releaseError);
  }
}

async function approveListing(actorId, rawId, body) {
  z.object({}).strict().parse(body === undefined ? {} : body);
  const id = listingId(rawId);
  const listing = await transitionListing(actorId, id, {
    values: [actorId, id],
    sql: `UPDATE listings
          SET status = 'approved', reject_reason = NULL, reviewed_by = $1,
              reviewed_at = CURRENT_TIMESTAMP, nearby_sync_status = 'pending_sync',
              nearby_sync_updated_at = NULL
          WHERE id = $2 AND status = 'pending'
          RETURNING id, status, reviewed_at`,
  });
  let nearbySync;
  try {
    nearbySync = await nearbyPlaces.syncNearbyPlaces(id);
  } catch (err) {
    // Approval is already committed; its pending_sync state allows a later retry.
    // eslint-disable-next-line no-console
    console.error('Nearby sync could not start after approval', { listingId: id, error: err.message });
    nearbySync = {
      status: 'pending_sync',
      placeCount: 0,
      warning: 'Listing approved, but nearby places could not be synced. Retry later.',
    };
  }
  return {
    listing: { id: String(listing.id), status: listing.status, reviewedAt: listing.reviewed_at },
    nearbySync,
  };
}

async function rejectListing(actorId, rawId, body) {
  const id = listingId(rawId);
  const { categories, feedback } = rejectionSchema.parse(body);
  const reason = `[${categories.map(category => categoryLabels[category]).join(', ')}] ${feedback}`;
  const listing = await transitionListing(actorId, id, {
    values: [reason, actorId, id],
    sql: `UPDATE listings
          SET status = 'rejected', reject_reason = $1, reviewed_by = $2,
              reviewed_at = CURRENT_TIMESTAMP
          WHERE id = $3 AND status = 'pending'
          RETURNING id, status, reject_reason, reviewed_at`,
  });
  return {
    listing: {
      id: String(listing.id),
      status: listing.status,
      rejectReason: listing.reject_reason,
      reviewedAt: listing.reviewed_at,
    },
  };
}

async function resyncNearbyPlaces(actorId, rawId) {
  if (!isDatabaseId(actorId)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
  }
  const id = listingId(rawId);
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query('BEGIN');
    await authorizedAdmin(client, actorId);
    const { rows } = await client.query('SELECT status FROM listings WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new AppError(404, 'NOT_FOUND', 'Listing not found');
    if (rows[0].status !== 'approved') {
      throw new AppError(409, 'LISTING_NOT_APPROVED', 'Nearby information can only be synced for approved listings');
    }
    await client.query('COMMIT');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw err;
  } finally {
    client.release(releaseError);
  }
  return { nearbySync: await nearbyPlaces.syncNearbyPlaces(id) };
}

module.exports = {
  listListings,
  getListing,
  approveListing,
  rejectListing,
  resyncNearbyPlaces,
};
