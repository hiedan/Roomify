jest.mock('../src/db', () => ({
  pool: { connect: jest.fn() },
  query: jest.fn(),
}));
jest.mock('../src/services/nearbyPlaceService', () => ({
  syncNearbyPlaces: jest.fn(),
}));

const { pool, query } = require('../src/db');
const nearbyPlaces = require('../src/services/nearbyPlaceService');
const moderation = require('../src/services/adminListingModerationService');

const ADMIN_ID = '9007199254740993';
const LISTING_ID = '9223372036854775807';
let client;

beforeEach(() => {
  jest.clearAllMocks();
  client = {
    query: jest.fn(async sql => {
      if (sql.startsWith('SELECT role')) return { rows: [{ role: 'admin', is_active: true }] };
      if (sql.startsWith('SELECT status FROM listings')) return { rows: [{ status: 'pending' }] };
      if (sql.includes("SET status = 'approved'")) {
        return { rows: [{ id: LISTING_ID, status: 'approved', reviewed_at: new Date('2026-12-22T00:00:00Z') }] };
      }
      if (sql.includes("SET status = 'rejected'")) {
        return { rows: [{ id: LISTING_ID, status: 'rejected', reject_reason: '[Tin trùng lặp/spam] Please replace the repeated photo.', reviewed_at: new Date('2026-12-22T00:00:00Z') }] };
      }
      return { rows: [] };
    }),
    release: jest.fn(),
  };
  pool.connect.mockResolvedValue(client);
});

test('lists pending entries oldest-first with only the review queue fields', async () => {
  query.mockResolvedValueOnce({ rows: [{
    id: LISTING_ID, title: 'Synthetic listing', price: 4000000, status: 'pending',
    created_at: new Date('2026-12-20T00:00:00Z'), reviewed_at: null,
    owner_full_name: 'Synthetic Landlord', owner_email: 'landlord@example.com',
  }] });

  await expect(moderation.listListings({})).resolves.toEqual({ listings: [{
    id: LISTING_ID,
    title: 'Synthetic listing',
    price: 4000000,
    status: 'pending',
    createdAt: new Date('2026-12-20T00:00:00Z'),
    reviewedAt: null,
    landlord: { fullName: 'Synthetic Landlord', email: 'landlord@example.com' },
  }] });
  expect(query).toHaveBeenCalledWith(expect.stringContaining('ORDER BY l.created_at ASC, l.id ASC'), ['pending']);
  expect(query.mock.calls[0][0]).toContain('LIMIT 100');
});

test('returns persisted nearby category outcomes with the admin inspection details', async () => {
  query.mockResolvedValueOnce({ rows: [{
    id: LISTING_ID, owner_id: '5', title: 'Synthetic listing', description: 'Details',
    price: 4000000, area_m2: 24, address: '12 Sample Street', district: 'District 1',
    lat: 10.77, lng: 106.65, status: 'approved', reject_reason: null,
    nearby_sync_status: 'synced', nearby_sync_updated_at: new Date('2026-12-21T00:00:00Z'),
    created_at: new Date('2026-12-20T00:00:00Z'), reviewed_at: new Date('2026-12-20T01:00:00Z'),
    room_type_id: 1, room_type_code: 'private_room', room_type_name: 'Private room',
    owner_full_name: 'Synthetic Landlord', owner_email: 'landlord@example.com', owner_phone: '0901234567',
  }] })
    .mockResolvedValueOnce({ rows: [{ id: '301', url: 'https://example.test/room.jpg', is_cover: true, sort_order: 0 }] })
    .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Wifi', icon: 'wifi' }] })
    .mockResolvedValueOnce({ rows: [{ id: '401', category: 'education', name: 'Synthetic School',
      address: 'Campus Road', distance_m: 425, lat: 10.771, lng: 106.651,
      source_place_id: 'node/401', retrieved_at: new Date('2026-12-21T00:00:00Z') }] })
    .mockResolvedValueOnce({ rows: [
      { category: 'education', status: 'found', retrieved_at: new Date('2026-12-21T00:00:00Z') },
      { category: 'bach_hoa_xanh', status: 'no_locations', retrieved_at: new Date('2026-12-21T00:00:00Z') },
    ] });

  const result = await moderation.getListing(LISTING_ID);

  expect(result.listing.nearbyPlaces[0]).toMatchObject({
    id: '401', category: 'education', distanceKm: 0.43, sourcePlaceId: 'node/401',
  });
  expect(result.listing.nearbyCategoryStatuses.map(({ category, status }) => [category, status]))
    .toEqual([['education', 'found'], ['bach_hoa_xanh', 'no_locations']]);
  expect(result.listing.landlord).toEqual({
    fullName: 'Synthetic Landlord', email: 'landlord@example.com', phone: '0901234567',
  });
  expect(query).toHaveBeenCalledTimes(5);
});

test('approves a pending listing atomically and starts nearby synchronization', async () => {
  nearbyPlaces.syncNearbyPlaces.mockResolvedValue({ status: 'synced', placeCount: 4, emptyCategories: [] });

  const result = await moderation.approveListing(ADMIN_ID, LISTING_ID);

  expect(client.query).toHaveBeenCalledWith(expect.stringContaining('SET status = \'approved\''), [ADMIN_ID, LISTING_ID]);
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
  expect(nearbyPlaces.syncNearbyPlaces).toHaveBeenCalledWith(LISTING_ID);
  expect(result).toEqual({
    listing: { id: LISTING_ID, status: 'approved', reviewedAt: new Date('2026-12-22T00:00:00Z') },
    nearbySync: { status: 'synced', placeCount: 4, emptyCategories: [] },
  });
});

test('keeps a committed approval successful and reports retry when nearby sync unexpectedly fails', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  nearbyPlaces.syncNearbyPlaces.mockRejectedValue(new Error('Synthetic database outage'));

  await expect(moderation.approveListing(ADMIN_ID, LISTING_ID, {})).resolves.toMatchObject({
    listing: { id: LISTING_ID, status: 'approved' },
    nearbySync: {
      status: 'pending_sync',
      placeCount: 0,
      warning: expect.stringContaining('Retry'),
    },
  });
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
  expect(log).toHaveBeenCalledWith('Nearby sync could not start after approval', {
    listingId: LISTING_ID,
    error: 'Synthetic database outage',
  });
});

test('re-sync authorizes the active admin and only starts for approved listings', async () => {
  client.query.mockImplementation(async sql => {
    if (sql.startsWith('SELECT role')) return { rows: [{ role: 'admin', is_active: true }] };
    if (sql.startsWith('SELECT status FROM listings')) return { rows: [{ status: 'approved' }] };
    return { rows: [] };
  });
  nearbyPlaces.syncNearbyPlaces.mockResolvedValue({ status: 'pending_sync', placeCount: 0 });

  await expect(moderation.resyncNearbyPlaces(ADMIN_ID, LISTING_ID))
    .resolves.toEqual({ nearbySync: { status: 'pending_sync', placeCount: 0 } });
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
  expect(nearbyPlaces.syncNearbyPlaces).toHaveBeenCalledWith(LISTING_ID);

  client.query.mockClear();
  client.query.mockImplementation(async sql => {
    if (sql.startsWith('SELECT role')) return { rows: [{ role: 'admin', is_active: true }] };
    if (sql.startsWith('SELECT status FROM listings')) return { rows: [{ status: 'pending' }] };
    return { rows: [] };
  });
  await expect(moderation.resyncNearbyPlaces(ADMIN_ID, LISTING_ID))
    .rejects.toMatchObject({ status: 409, code: 'LISTING_NOT_APPROVED' });
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
  expect(nearbyPlaces.syncNearbyPlaces).toHaveBeenCalledTimes(1);
});

test('rejects with all selected categories and the landlord feedback in the same transition', async () => {
  const body = {
    categories: ['duplicate_spam'],
    feedback: 'Please replace the repeated photo.',
  };
  const result = await moderation.rejectListing(ADMIN_ID, LISTING_ID, body);

  expect(client.query).toHaveBeenCalledWith(expect.stringContaining("SET status = 'rejected'"), [
    '[Tin trùng lặp/spam] Please replace the repeated photo.', ADMIN_ID, LISTING_ID,
  ]);
  expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
  expect(nearbyPlaces.syncNearbyPlaces).not.toHaveBeenCalled();
  expect(result.listing).toMatchObject({
    id: LISTING_ID,
    status: 'rejected',
    rejectReason: '[Tin trùng lặp/spam] Please replace the repeated photo.',
  });
});

test.each([
  undefined,
  {},
  { categories: [], feedback: 'This feedback is long enough.' },
  { categories: ['duplicate_spam', 'duplicate_spam'], feedback: 'This feedback is long enough.' },
  { categories: ['unknown'], feedback: 'This feedback is long enough.' },
  { categories: ['duplicate_spam'], feedback: 'short' },
  { categories: ['duplicate_spam'], feedback: 'This feedback is long enough.', extra: true },
])('rejects an invalid rejection payload before database work: %j', async body => {
  await expect(moderation.rejectListing(ADMIN_ID, LISTING_ID, body)).rejects.toThrow();
  expect(pool.connect).not.toHaveBeenCalled();
});

test('does not update or sync a listing already reviewed by another admin', async () => {
  client.query.mockImplementation(async sql => {
    if (sql.startsWith('SELECT role')) return { rows: [{ role: 'admin', is_active: true }] };
    if (sql.startsWith('SELECT status FROM listings')) return { rows: [{ status: 'rejected' }] };
    return { rows: [] };
  });

  await expect(moderation.approveListing(ADMIN_ID, LISTING_ID, {}))
    .rejects.toMatchObject({ status: 409, code: 'LISTING_ALREADY_REVIEWED' });
  expect(client.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE listings'))).toBe(false);
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
  expect(nearbyPlaces.syncNearbyPlaces).not.toHaveBeenCalled();
});

test('rechecks that actor is an active admin inside the moderation transaction', async () => {
  client.query.mockImplementation(async sql => {
    if (sql.startsWith('SELECT role')) return { rows: [{ role: 'tenant', is_active: true }] };
    return { rows: [] };
  });

  await expect(moderation.approveListing(ADMIN_ID, LISTING_ID, {}))
    .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  expect(client.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE listings'))).toBe(false);
  expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
});

test('rejects unsupported status filters and invalid listing IDs', async () => {
  await expect(moderation.listListings({ status: 'all' })).rejects.toThrow();
  await expect(moderation.getListing('01')).rejects.toThrow();
  expect(query).not.toHaveBeenCalled();
  expect(pool.connect).not.toHaveBeenCalled();
});
