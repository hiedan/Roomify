const { assertTestTarget } = require('../src/databaseConfig');
const request = require('supertest');
const { randomUUID } = require('node:crypto');
const { createApp } = require('../src/app');
const { query } = require('../src/db');
const auth = require('../src/services/authService');

jest.setTimeout(25000);

const api = request(createApp());
const userIds = [];
const listingIds = [];

let roomTypeIds = {};
let amenityIds = {};

async function seedUser({
  fullName,
  role = 'tenant',
  phone = null,
  isActive = true,
}) {
  const email = `${role}-${randomUUID()}@example.test`;
  const res = await query(
    `INSERT INTO users (full_name, email, password_hash, phone, role, is_active)
     VALUES ($1, $2, 'fixture-hash', $3, $4, $5)
     RETURNING id, full_name, email, phone, role, is_active`,
    [fullName, email, phone, role, isActive]
  );
  const row = res.rows[0];
  const id = String(row.id);
  userIds.push(id);
  return {
    id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    isActive: row.is_active,
    token: auth.issueToken(row, false).token,
  };
}

async function seedListing({
  ownerId,
  title,
  description = 'Synthetic integration fixture listing',
  price = 3500000,
  areaM2 = 25,
  address = '268 Lý Thường Kiệt, Phường 14',
  district = 'Quận 10',
  provinceCode = null,
  wardCode = null,
  roomTypeCode = 'private_room',
  lat = 10.772583,
  lng = 106.657806,
  status = 'approved',
  rejectReason = null,
  coverImageUrl = 'https://example.com/photos/cover.jpg',
  extraImageUrls = [],
  amenities = [],
}) {
  const roomTypeId = roomTypeCode ? roomTypeIds[roomTypeCode] || null : null;
  const res = await query(
    `INSERT INTO listings (
       owner_id, title, description, price, area_m2, address, district,
       province_code, ward_code, room_type_id, lat, lng, geom, status, reject_reason
     )
     VALUES (
       $1, $2, $3, $4, $5, $6, $7,
       $8, $9, $10, $11, $12, ST_SetSRID(ST_MakePoint($12, $11), 4326)::geography, $13, $14
     )
     RETURNING id`,
    [
      ownerId,
      title,
      description,
      price,
      areaM2,
      address,
      district,
      provinceCode,
      wardCode,
      roomTypeId,
      lat,
      lng,
      status,
      rejectReason,
    ]
  );
  const id = String(res.rows[0].id);
  listingIds.push(id);

  if (coverImageUrl) {
    await query(
      `INSERT INTO listing_images (listing_id, url, is_cover, sort_order)
       VALUES ($1, $2, true, 0)`,
      [id, coverImageUrl]
    );
  }
  for (let i = 0; i < extraImageUrls.length; i += 1) {
    await query(
      `INSERT INTO listing_images (listing_id, url, is_cover, sort_order)
       VALUES ($1, $2, false, $3)`,
      [id, extraImageUrls[i], i + 1]
    );
  }
  for (const amenityId of amenities) {
    await query(
      `INSERT INTO listing_amenities (listing_id, amenity_id)
       VALUES ($1, $2)`,
      [id, amenityId]
    );
  }
  return id;
}

function expectError(response, status, code) {
  expect(response.status).toBe(status);
  expect(response.body).toEqual({
    success: false,
    error: { code, message: expect.any(String) },
  });
}

beforeAll(async () => {
  assertTestTarget();
  const rtRes = await query('SELECT id, code FROM room_types WHERE is_active = true');
  roomTypeIds = Object.fromEntries(rtRes.rows.map((r) => [r.code, r.id]));

  const amRes = await query('SELECT id, name FROM amenities ORDER BY id');
  amenityIds = Object.fromEntries(amRes.rows.map((r) => [r.name, r.id]));
});

afterEach(async () => {
  if (listingIds.length) {
    await query('DELETE FROM listings WHERE id = ANY($1::bigint[])', [listingIds]);
    listingIds.length = 0;
  }
  if (userIds.length) {
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [userIds]);
    userIds.length = 0;
  }
});

describe('GET /api/v1/listings/map (UC-07 — Public Map Discovery)', () => {
  test('returns only approved listings with coordinates & summary fields, excluding pending/rejected and PII', async () => {
    const landlordWithPhone = await seedUser({
      fullName: 'Landlord Map Owner',
      role: 'landlord',
      phone: '0909123456',
      isActive: true,
    });
    const uniqueTag = `MapTag-${randomUUID().slice(0, 8)}`;

    const approvedId = await seedListing({
      ownerId: landlordWithPhone.id,
      title: `${uniqueTag} Approved Room`,
      price: 3600000,
      areaM2: 24.5,
      address: '268 Lý Thường Kiệt, Phường 14',
      district: 'Quận 10',
      roomTypeCode: 'private_room',
      lat: 10.772583,
      lng: 106.657806,
      status: 'approved',
      coverImageUrl: 'https://example.com/photos/approved-cover.jpg',
    });

    const pendingId = await seedListing({
      ownerId: landlordWithPhone.id,
      title: `${uniqueTag} Pending Room`,
      price: 3200000,
      areaM2: 22,
      district: 'Quận 10',
      lat: 10.7731,
      lng: 106.6582,
      status: 'pending',
    });

    const rejectedId = await seedListing({
      ownerId: landlordWithPhone.id,
      title: `${uniqueTag} Rejected Room`,
      price: 3000000,
      areaM2: 20,
      district: 'Quận 10',
      lat: 10.774,
      lng: 106.659,
      status: 'rejected',
      rejectReason: 'Ảnh bị mờ',
    });

    const res = await api.get('/api/v1/listings/map').query({ keyword: uniqueTag });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      total: 1,
      limit: 200,
      truncated: false,
    });
    expect(res.body.data.listings).toHaveLength(1);

    const pin = res.body.data.listings[0];
    expect(pin).toEqual({
      id: approvedId,
      title: `${uniqueTag} Approved Room`,
      price: 3600000,
      areaM2: 24.5,
      address: '268 Lý Thường Kiệt, Phường 14',
      district: 'Quận 10',
      provinceCode: null,
      wardCode: null,
      lat: 10.772583,
      lng: 106.657806,
      roomType: { code: 'private_room', name: expect.any(String) },
      coverImageUrl: 'https://example.com/photos/approved-cover.jpg',
    });

    const returnedIds = res.body.data.listings.map((item) => item.id);
    expect(returnedIds).not.toContain(pendingId);
    expect(returnedIds).not.toContain(rejectedId);

    // Strictly zero landlord PII or internal moderation fields
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain(landlordWithPhone.phone);
    expect(serialized).not.toContain(landlordWithPhone.email);
    expect(pin).not.toHaveProperty('phone');
    expect(pin).not.toHaveProperty('email');
    expect(pin).not.toHaveProperty('ownerId');
    expect(pin).not.toHaveProperty('rejectReason');
    expect(pin).not.toHaveProperty('reviewedBy');
  });

  test('matches public GET /api/v1/listings across multi-criteria filters', async () => {
    const landlord = await seedUser({
      fullName: 'Filter Parity Landlord',
      role: 'landlord',
      phone: null,
      isActive: true,
    });
    const uniqueTag = `Parity-${randomUUID().slice(0, 8)}`;
    const acId = amenityIds['Máy lạnh'];
    const wifiId = amenityIds.Wifi;

    const matchingId = await seedListing({
      ownerId: landlord.id,
      title: `${uniqueTag} Studio Match`,
      price: 4200000,
      areaM2: 28,
      address: '100 Điện Biên Phủ',
      district: 'Bình Thạnh',
      roomTypeCode: 'studio',
      lat: 10.79612,
      lng: 106.70589,
      status: 'approved',
      amenities: [acId, wifiId].filter(Boolean),
    });

    await seedListing({
      ownerId: landlord.id,
      title: `${uniqueTag} Too Expensive`,
      price: 6500000,
      areaM2: 30,
      district: 'Bình Thạnh',
      roomTypeCode: 'studio',
      lat: 10.797,
      lng: 106.706,
      status: 'approved',
      amenities: [acId, wifiId].filter(Boolean),
    });

    const filterQuery = {
      keyword: uniqueTag,
      district: 'Bình Thạnh',
      roomType: 'studio',
      maxPrice: '4500000',
      minAreaM2: '25',
      maxAreaM2: '35',
      amenityIds: [String(acId), String(wifiId)],
    };

    const [mapRes, listRes] = await Promise.all([
      api.get('/api/v1/listings/map').query(filterQuery),
      api.get('/api/v1/listings').query(filterQuery),
    ]);

    expect(mapRes.status).toBe(200);
    expect(listRes.status).toBe(200);
    expect(mapRes.body.data.total).toBe(listRes.body.pagination.total);
    expect(mapRes.body.data.listings.map((item) => item.id)).toEqual([matchingId]);
    expect(listRes.body.data.map((item) => item.id)).toEqual([matchingId]);
  });

  test('rejects invalid filter parameters with 400 VALIDATION_ERROR', async () => {
    const res1 = await api.get('/api/v1/listings/map').query({ minAreaM2: '40', maxAreaM2: '20' });
    expectError(res1, 400, 'VALIDATION_ERROR');

    const res2 = await api.get('/api/v1/listings/map').query({ wardCode: '27133' });
    expectError(res2, 400, 'VALIDATION_ERROR');

    const res3 = await api.get('/api/v1/listings/map').query({ page: '1' });
    expectError(res3, 400, 'VALIDATION_ERROR');
  });
});

describe('/api/v1/favorites foundational auth mount (T005)', () => {
  test('enforces requireAuth on /api/v1/favorites routes', async () => {
    const guestRes = await api.get('/api/v1/favorites');
    expectError(guestRes, 401, 'UNAUTHORIZED');

    const inactiveUser = await seedUser({
      fullName: 'Inactive User',
      role: 'tenant',
      isActive: false,
    });
    const inactiveRes = await api
      .get('/api/v1/favorites')
      .set('Authorization', `Bearer ${inactiveUser.token}`);
    expectError(inactiveRes, 403, 'INACTIVE_ACCOUNT');
  });
});

describe('GET /api/v1/listings/:id & GET /api/v1/listings/:id/contact (UC-09)', () => {
  test('public GET /api/v1/listings/:id never leaks landlord phone or email to Guests or authenticated callers', async () => {
    const landlord = await seedUser({
      fullName: 'Private Landlord',
      role: 'landlord',
      phone: '0912345678',
      isActive: true,
    });
    const tenant = await seedUser({
      fullName: 'Viewing Tenant',
      role: 'tenant',
      isActive: true,
    });
    const approvedId = await seedListing({
      ownerId: landlord.id,
      title: 'Public Privacy Check Listing',
      status: 'approved',
    });

    const guestRes = await api.get(`/api/v1/listings/${approvedId}`);
    expect(guestRes.status).toBe(200);
    expect(JSON.stringify(guestRes.body)).not.toContain(landlord.phone);
    expect(JSON.stringify(guestRes.body)).not.toContain(landlord.email);
    expect(guestRes.body.data).not.toHaveProperty('phone');
    expect(guestRes.body.data).not.toHaveProperty('email');
    expect(guestRes.body.data).not.toHaveProperty('landlord');

    const authRes = await api
      .get(`/api/v1/listings/${approvedId}`)
      .set('Authorization', `Bearer ${tenant.token}`);
    expect(authRes.status).toBe(200);
    expect(JSON.stringify(authRes.body)).not.toContain(landlord.phone);
    expect(JSON.stringify(authRes.body)).not.toContain(landlord.email);
  });

  test('enforces requireAuth (401 Guest, 403 inactive) and ID validation (400)', async () => {
    const landlord = await seedUser({
      fullName: 'Contact Landlord',
      role: 'landlord',
      phone: '0987654321',
      isActive: true,
    });
    const inactiveTenant = await seedUser({
      fullName: 'Inactive Tenant',
      role: 'tenant',
      isActive: false,
    });
    const activeTenant = await seedUser({
      fullName: 'Active Tenant',
      role: 'tenant',
      isActive: true,
    });
    const approvedId = await seedListing({
      ownerId: landlord.id,
      title: 'Auth Guard Contact Listing',
      status: 'approved',
    });

    const guestRes = await api.get(`/api/v1/listings/${approvedId}/contact`);
    expectError(guestRes, 401, 'UNAUTHORIZED');

    const inactiveRes = await api
      .get(`/api/v1/listings/${approvedId}/contact`)
      .set('Authorization', `Bearer ${inactiveTenant.token}`);
    expectError(inactiveRes, 403, 'INACTIVE_ACCOUNT');

    const badIdRes = await api
      .get('/api/v1/listings/not-a-valid-id/contact')
      .set('Authorization', `Bearer ${activeTenant.token}`);
    expectError(badIdRes, 400, 'VALIDATION_ERROR');
  });

  test('returns 404 NOT_FOUND for pending, rejected, or non-existent listings', async () => {
    const landlord = await seedUser({
      fullName: 'Unapproved Owner',
      role: 'landlord',
      phone: '0900111222',
      isActive: true,
    });
    const tenant = await seedUser({
      fullName: 'Tenant Requester',
      role: 'tenant',
      isActive: true,
    });

    const pendingId = await seedListing({
      ownerId: landlord.id,
      title: 'Pending Contact Listing',
      status: 'pending',
    });
    const rejectedId = await seedListing({
      ownerId: landlord.id,
      title: 'Rejected Contact Listing',
      status: 'rejected',
      rejectReason: 'Thiếu thông tin',
    });

    const pendingRes = await api
      .get(`/api/v1/listings/${pendingId}/contact`)
      .set('Authorization', `Bearer ${tenant.token}`);
    expectError(pendingRes, 404, 'NOT_FOUND');

    const rejectedRes = await api
      .get(`/api/v1/listings/${rejectedId}/contact`)
      .set('Authorization', `Bearer ${tenant.token}`);
    expectError(rejectedRes, 404, 'NOT_FOUND');

    const missingRes = await api
      .get('/api/v1/listings/999999999999/contact')
      .set('Authorization', `Bearer ${tenant.token}`);
    expectError(missingRes, 404, 'NOT_FOUND');
  });

  test('returns landlord contact info (including nullable phone) for active tenant, landlord, and admin', async () => {
    const landlordWithPhone = await seedUser({
      fullName: 'Nguyễn Văn An',
      role: 'landlord',
      phone: '0901234567',
      isActive: true,
    });
    const landlordNoPhone = await seedUser({
      fullName: 'Trần Thị Bình',
      role: 'landlord',
      phone: null,
      isActive: true,
    });
    const tenant = await seedUser({ fullName: 'Active Tenant', role: 'tenant', isActive: true });
    const admin = await seedUser({ fullName: 'Active Admin', role: 'admin', isActive: true });

    const listingWithPhoneId = await seedListing({
      ownerId: landlordWithPhone.id,
      title: 'Approved With Phone',
      status: 'approved',
    });
    const listingNoPhoneId = await seedListing({
      ownerId: landlordNoPhone.id,
      title: 'Approved Without Phone',
      status: 'approved',
    });

    for (const actor of [tenant, landlordWithPhone, admin]) {
      const res = await api
        .get(`/api/v1/listings/${listingWithPhoneId}/contact`)
        .set('Authorization', `Bearer ${actor.token}`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        data: {
          listingId: listingWithPhoneId,
          landlord: {
            fullName: 'Nguyễn Văn An',
            phone: '0901234567',
            email: landlordWithPhone.email,
          },
        },
      });
    }

    const noPhoneRes = await api
      .get(`/api/v1/listings/${listingNoPhoneId}/contact`)
      .set('Authorization', `Bearer ${tenant.token}`);

    expect(noPhoneRes.status).toBe(200);
    expect(noPhoneRes.body).toEqual({
      success: true,
      data: {
        listingId: listingNoPhoneId,
        landlord: {
          fullName: 'Trần Thị Bình',
          phone: null,
          email: landlordNoPhone.email,
        },
      },
    });
  });
});

describe('/api/v1/favorites CRUD, idempotency & lifecycle (UC-10)', () => {
  test('enforces requireAuth (401 Guest, 403 inactive) across GET/POST/DELETE', async () => {
    expectError(await api.get('/api/v1/favorites'), 401, 'UNAUTHORIZED');
    expectError(await api.post('/api/v1/favorites/101'), 401, 'UNAUTHORIZED');
    expectError(await api.delete('/api/v1/favorites/101'), 401, 'UNAUTHORIZED');

    const inactive = await seedUser({ fullName: 'Disabled User', role: 'tenant', isActive: false });
    expectError(
      await api.post('/api/v1/favorites/101').set('Authorization', `Bearer ${inactive.token}`),
      403,
      'INACTIVE_ACCOUNT'
    );
    expectError(
      await api.delete('/api/v1/favorites/101').set('Authorization', `Bearer ${inactive.token}`),
      403,
      'INACTIVE_ACCOUNT'
    );
  });

  test('supports idempotent POST (201 then 200), rejects pending/rejected/missing with 404, and isolates users', async () => {
    const landlord = await seedUser({ fullName: 'Fav Landlord', role: 'landlord', isActive: true });
    const userA = await seedUser({ fullName: 'Fav User A', role: 'tenant', isActive: true });
    const userB = await seedUser({ fullName: 'Fav User B', role: 'tenant', isActive: true });

    const approvedId = await seedListing({
      ownerId: landlord.id,
      title: 'Approved Favorite Room',
      status: 'approved',
    });
    const pendingId = await seedListing({
      ownerId: landlord.id,
      title: 'Pending Favorite Room',
      status: 'pending',
    });
    const rejectedId = await seedListing({
      ownerId: landlord.id,
      title: 'Rejected Favorite Room',
      status: 'rejected',
      rejectReason: 'Không hợp lệ',
    });

    // Reject non-approved or missing listings
    expectError(
      await api.post(`/api/v1/favorites/${pendingId}`).set('Authorization', `Bearer ${userA.token}`),
      404,
      'NOT_FOUND'
    );
    expectError(
      await api.post(`/api/v1/favorites/${rejectedId}`).set('Authorization', `Bearer ${userA.token}`),
      404,
      'NOT_FOUND'
    );
    expectError(
      await api.post('/api/v1/favorites/999999999999').set('Authorization', `Bearer ${userA.token}`),
      404,
      'NOT_FOUND'
    );

    // First save -> 201 Created
    const firstSave = await api
      .post(`/api/v1/favorites/${approvedId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(firstSave.status).toBe(201);
    expect(firstSave.body).toEqual({
      success: true,
      data: { listingId: approvedId, saved: true, savedAt: expect.any(String) },
    });

    // Duplicate save -> 200 OK idempotent
    const dupSave = await api
      .post(`/api/v1/favorites/${approvedId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(dupSave.status).toBe(200);
    expect(dupSave.body).toEqual({
      success: true,
      data: { listingId: approvedId, saved: true, savedAt: firstSave.body.data.savedAt },
    });

    // User A sees the saved listing
    const listA = await api.get('/api/v1/favorites').set('Authorization', `Bearer ${userA.token}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data.total).toBe(1);
    expect(listA.body.data.favoriteIds).toEqual([approvedId]);
    expect(listA.body.data.favorites[0].isAvailable).toBe(true);
    expect(listA.body.data.favorites[0].listing.id).toBe(approvedId);

    // User B does not see User A's favorites
    const listB = await api.get('/api/v1/favorites').set('Authorization', `Bearer ${userB.token}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data).toEqual({ favorites: [], favoriteIds: [], total: 0 });
  });

  test('marks non-approved saved listings isAvailable=false, cascades deletion, and handles idempotent DELETE', async () => {
    const landlord = await seedUser({ fullName: 'Lifecycle Landlord', role: 'landlord', isActive: true });
    const tenant = await seedUser({ fullName: 'Lifecycle Tenant', role: 'tenant', isActive: true });

    const listingToEditId = await seedListing({
      ownerId: landlord.id,
      title: 'Listing That Becomes Pending',
      status: 'approved',
    });
    const listingToDeleteId = await seedListing({
      ownerId: landlord.id,
      title: 'Listing That Gets Deleted',
      status: 'approved',
    });

    await api.post(`/api/v1/favorites/${listingToEditId}`).set('Authorization', `Bearer ${tenant.token}`);
    await api.post(`/api/v1/favorites/${listingToDeleteId}`).set('Authorization', `Bearer ${tenant.token}`);

    // Transition first listing to pending (simulating landlord edit)
    await query("UPDATE listings SET status = 'pending', reject_reason = 'Hidden note' WHERE id = $1", [
      listingToEditId,
    ]);

    // Delete second listing via landlord DELETE endpoint (cascades favorites)
    const delListingRes = await api
      .delete(`/api/v1/listings/${listingToDeleteId}`)
      .set('Authorization', `Bearer ${landlord.token}`);
    expect(delListingRes.status).toBe(200);

    // Fetch favorites: deleted listing is gone via ON DELETE CASCADE; pending listing is isAvailable=false
    const favRes = await api.get('/api/v1/favorites').set('Authorization', `Bearer ${tenant.token}`);
    expect(favRes.status).toBe(200);
    expect(favRes.body.data.total).toBe(1);
    expect(favRes.body.data.favoriteIds).toEqual([listingToEditId]);
    expect(favRes.body.data.favorites[0]).toMatchObject({
      listingId: listingToEditId,
      isAvailable: false,
      listing: {
        id: listingToEditId,
        title: 'Listing That Becomes Pending',
        coverImageUrl: 'https://example.com/photos/cover.jpg',
      },
    });
    expect(favRes.body.data.favorites[0].listing).not.toHaveProperty('price');
    expect(favRes.body.data.favorites[0].listing).not.toHaveProperty('rejectReason');

    // User can remove the unavailable listing
    const rmRes = await api
      .delete(`/api/v1/favorites/${listingToEditId}`)
      .set('Authorization', `Bearer ${tenant.token}`);
    expect(rmRes.status).toBe(200);
    expect(rmRes.body).toEqual({
      success: true,
      data: { listingId: listingToEditId, saved: false, removed: true },
    });

    // Stale DELETE on already-removed/cascade-deleted listing resolves idempotently with 200
    const staleRmRes = await api
      .delete(`/api/v1/favorites/${listingToDeleteId}`)
      .set('Authorization', `Bearer ${tenant.token}`);
    expect(staleRmRes.status).toBe(200);
    expect(staleRmRes.body).toEqual({
      success: true,
      data: { listingId: listingToDeleteId, saved: false, removed: false },
    });
  });
});
