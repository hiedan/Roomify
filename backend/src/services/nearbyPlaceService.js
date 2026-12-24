const { pool, query } = require('../db');
const AppError = require('../utils/AppError');
const { isDatabaseId } = require('../utils/databaseId');

const RADIUS_METERS = 2000;
const MAX_RESULTS_PER_CATEGORY = 5;
const REQUEST_TIMEOUT_MS = 10000;
const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';

function normalizeName(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function distanceMeters(lat1, lng1, lat2, lng2) {
  const toRadians = degrees => degrees * (Math.PI / 180);
  const deltaLat = toRadians(lat2 - lat1);
  const deltaLng = toRadians(lng2 - lng1);
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(deltaLng / 2) ** 2;
  return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function overpassQuery(lat, lng) {
  const latitude = lat.toFixed(6);
  const longitude = lng.toFixed(6);
  return `[out:json][timeout:10];(
    nwr(around:${RADIUS_METERS},${latitude},${longitude})["amenity"~"^(school|university|college)$"]["name"];
    nwr(around:${RADIUS_METERS},${latitude},${longitude})["shop"~"^(supermarket|convenience)$"]["name"~"Bach Hoa Xanh|Bách Hóa Xanh|Bách Hoá Xanh",i];
  );out center tags;`;
}

async function overpassRequest(queryText) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(OVERPASS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': 'Roomify/1.0 (https://github.com/hiedan/Roomify)',
      },
      body: new URLSearchParams({ data: queryText }).toString(),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`OpenStreetMap Overpass returned HTTP ${response.status}`);
    const result = await response.json();
    if (!Array.isArray(result.elements)) throw new Error('OpenStreetMap Overpass returned an invalid response');
    return result.elements;
  } finally {
    clearTimeout(timeout);
  }
}

function elementAddress(tags) {
  if (tags['addr:full']) return tags['addr:full'].slice(0, 1000);
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  const locality = tags['addr:suburb'] || tags['addr:district'] || tags['addr:city'] || tags['addr:province'];
  return [street, locality].filter(Boolean).join(', ').slice(0, 1000) || null;
}

function placeRecord(element, lat, lng) {
  const tags = element.tags || {};
  const name = tags.name;
  const latitude = Number(element.lat ?? element.center?.lat);
  const longitude = Number(element.lon ?? element.center?.lon);
  if (!['node', 'way', 'relation'].includes(element.type) || element.id === undefined ||
      typeof name !== 'string' || !name.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  const distance = distanceMeters(lat, lng, latitude, longitude);
  if (distance > RADIUS_METERS) return null;
  const isEducation = ['school', 'university', 'college'].includes(tags.amenity);
  const isBachHoaXanh = ['supermarket', 'convenience'].includes(tags.shop) &&
    normalizeName(name).includes('bach hoa xanh');
  if (!isEducation && !isBachHoaXanh) return null;
  return {
    category: isEducation ? 'education' : 'bach_hoa_xanh',
    name: name.slice(0, 255),
    address: elementAddress(tags),
    distance,
    lat: latitude,
    lng: longitude,
    sourcePlaceId: `${element.type}/${element.id}`.slice(0, 255),
  };
}

async function fetchNearbyPlaces(lat, lng) {
  const elements = await overpassRequest(overpassQuery(lat, lng));
  const records = elements.map(element => placeRecord(element, lat, lng)).filter(Boolean);
  const unique = new Map();
  for (const place of records) {
    if (!unique.has(place.sourcePlaceId) ||
        unique.get(place.sourcePlaceId).distance > place.distance) {
      unique.set(place.sourcePlaceId, place);
    }
  }
  const groups = { education: [], bach_hoa_xanh: [] };
  for (const place of unique.values()) groups[place.category].push(place);
  return Object.fromEntries(Object.entries(groups).map(([category, places]) => [
    category,
    places.sort((a, b) => a.distance - b.distance).slice(0, MAX_RESULTS_PER_CATEGORY),
  ]));
}

async function markPendingSync(id) {
  await query(
    `UPDATE listings
     SET nearby_sync_status = 'pending_sync', nearby_sync_updated_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND status = 'approved'`,
    [id]
  );
}

async function storeNearbyPlaces(id, expectedLat, expectedLng, placesByCategory) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query('BEGIN');
    const current = await client.query(
      'SELECT status, lat, lng, nearby_sync_status FROM listings WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!current.rows[0] || current.rows[0].status !== 'approved'
        || Number(current.rows[0].lat) !== expectedLat || Number(current.rows[0].lng) !== expectedLng) {
      await client.query('ROLLBACK');
      return { saved: false, status: current.rows[0]?.nearby_sync_status || 'not_requested' };
    }
    await client.query('DELETE FROM nearby_places WHERE listing_id = $1', [id]);
    await client.query('DELETE FROM nearby_place_sync_results WHERE listing_id = $1', [id]);
    for (const places of Object.values(placesByCategory)) {
      for (const place of places) {
        await client.query(
          `INSERT INTO nearby_places
             (listing_id, category, name, address, distance_m, lat, lng, source_place_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, place.category, place.name, place.address, place.distance, place.lat, place.lng, place.sourcePlaceId]
        );
      }
    }
    for (const [category, places] of Object.entries(placesByCategory)) {
      await client.query(
        `INSERT INTO nearby_place_sync_results (listing_id, category, status)
         VALUES ($1, $2, $3)`,
        [id, category, places.length ? 'found' : 'no_locations']
      );
    }
    await client.query(
      `UPDATE listings SET nearby_sync_status = 'synced', nearby_sync_updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND status = 'approved'`,
      [id]
    );
    await client.query('COMMIT');
    return { saved: true, status: 'synced' };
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

function placeCount(placesByCategory) {
  return Object.values(placesByCategory).reduce((total, places) => total + places.length, 0);
}

async function syncNearbyPlaces(rawId) {
  if (typeof rawId !== 'string' || !isDatabaseId(rawId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid listing ID is required');
  }
  const { rows } = await query(
    'SELECT status, lat, lng FROM listings WHERE id = $1',
    [rawId]
  );
  const listing = rows[0];
  if (!listing) throw new AppError(404, 'NOT_FOUND', 'Listing not found');
  if (listing.status !== 'approved') {
    throw new AppError(409, 'LISTING_NOT_APPROVED', 'Nearby information can only be synced for approved listings');
  }
  const lat = Number(listing.lat);
  const lng = Number(listing.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new AppError(409, 'INVALID_LISTING_COORDINATES', 'Listing coordinates are invalid');
  }
  let placesByCategory;
  try {
    placesByCategory = await fetchNearbyPlaces(lat, lng);
  } catch (err) {
    await markPendingSync(rawId);
    // eslint-disable-next-line no-console
    console.error('Nearby place retrieval failed', { listingId: rawId, error: err.message });
    return { status: 'pending_sync', placeCount: 0, warning: 'Nearby places could not be fetched. Retry the sync later.' };
  }

  try {
    const saved = await storeNearbyPlaces(rawId, lat, lng, placesByCategory);
    if (!saved.saved) return { status: saved.status, placeCount: 0 };
  } catch (err) {
    await markPendingSync(rawId);
    // eslint-disable-next-line no-console
    console.error('Nearby place persistence failed', { listingId: rawId, error: err.message });
    return { status: 'pending_sync', placeCount: 0, warning: 'Nearby places could not be saved. Retry the sync later.' };
  }

  const count = placeCount(placesByCategory);
  return {
    status: 'synced',
    placeCount: count,
    emptyCategories: Object.entries(placesByCategory)
      .filter(([, places]) => places.length === 0)
      .map(([category]) => category),
  };
}

module.exports = { syncNearbyPlaces };
