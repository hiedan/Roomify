jest.mock('../src/db', () => ({ query: jest.fn() }));

const request = require('supertest');
const { ZodError } = require('zod');
const db = require('../src/db');
const { createApp } = require('../src/app');
const auth = require('../src/services/authService');
const listingSearch = require('../src/services/listingSearchService');
const favoriteService = require('../src/services/favoriteService');

const api = request(createApp());

function makeMapRow(overrides = {}) {
  return {
    id: '101',
    title: 'Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM',
    price: 3500000,
    area_m2: 25.5,
    address: '268 Lý Thường Kiệt, Phường 14',
    district: 'Quận 10',
    province_code: '79',
    ward_code: '27133',
    lat: 10.772583,
    lng: 106.657806,
    room_type_code: 'private_room',
    room_type_name: 'Phòng trọ riêng',
    cover_image_url: 'https://example.com/photos/room-main.jpg',
    ...overrides,
  };
}

describe('listingSearchService.searchMapListings (UC-07 unit tests)', () => {
  beforeEach(() => {
    db.query.mockReset();
  });

  test('rejects unknown query keys with ZodError (.strict())', async () => {
    await expect(
      listingSearch.searchMapListings({ page: '1' })
    ).rejects.toThrow(ZodError);
    await expect(
      listingSearch.searchMapListings({ unknownFilter: 'abc' })
    ).rejects.toThrow(ZodError);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('rejects minAreaM2 > maxAreaM2', async () => {
    await expect(
      listingSearch.searchMapListings({ minAreaM2: '35', maxAreaM2: '20' })
    ).rejects.toThrow(ZodError);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('rejects wardCode without provinceCode', async () => {
    await expect(
      listingSearch.searchMapListings({ wardCode: '27133' })
    ).rejects.toThrow(ZodError);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('rejects unsupported provinceCode with 400 VALIDATION_ERROR', async () => {
    await expect(
      listingSearch.searchMapListings({ provinceCode: '99' })
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(db.query).not.toHaveBeenCalled();
  });

  test('rejects unsupported roomType with 400 VALIDATION_ERROR', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    await expect(
      listingSearch.searchMapListings({ roomType: 'penthouse' })
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  test('rejects unsupported amenityIds with 400 VALIDATION_ERROR', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
    await expect(
      listingSearch.searchMapListings({ amenityIds: ['1', '9999'] })
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  test('rejects unsupported district with 400 VALIDATION_ERROR', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    await expect(
      listingSearch.searchMapListings({ district: 'Không Tồn Tại' })
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  test('returns camelCase map pins with MAP_MAX_RESULTS=200 and truncated=false when total <= 200', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ total: '2' }] })
      .mockResolvedValueOnce({
        rows: [
          makeMapRow({ id: '101' }),
          makeMapRow({
            id: '102',
            room_type_code: null,
            room_type_name: null,
            cover_image_url: null,
          }),
        ],
      });

    const result = await listingSearch.searchMapListings({});

    expect(result).toEqual({
      listings: [
        {
          id: '101',
          title: 'Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM',
          price: 3500000,
          areaM2: 25.5,
          address: '268 Lý Thường Kiệt, Phường 14',
          district: 'Quận 10',
          provinceCode: '79',
          wardCode: '27133',
          lat: 10.772583,
          lng: 106.657806,
          roomType: { code: 'private_room', name: 'Phòng trọ riêng' },
          coverImageUrl: 'https://example.com/photos/room-main.jpg',
        },
        {
          id: '102',
          title: 'Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM',
          price: 3500000,
          areaM2: 25.5,
          address: '268 Lý Thường Kiệt, Phường 14',
          district: 'Quận 10',
          provinceCode: '79',
          wardCode: '27133',
          lat: 10.772583,
          lng: 106.657806,
          roomType: null,
          coverImageUrl: null,
        },
      ],
      total: 2,
      limit: 200,
      truncated: false,
    });

    // Verify SQL filters strictly by approved and caps LIMIT to 200
    const [countSql] = db.query.mock.calls[0];
    const [selectSql, selectParams] = db.query.mock.calls[1];
    expect(countSql).toContain("l.status = 'approved'");
    expect(selectSql).toContain("l.status = 'approved'");
    expect(selectSql).toContain('LIMIT $1');
    expect(selectParams).toEqual([200]);
  });

  test('sets truncated=true when total exceeds MAP_MAX_RESULTS (200)', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ total: '205' }] })
      .mockResolvedValueOnce({ rows: [makeMapRow({ id: '501' })] });

    const result = await listingSearch.searchMapListings({});
    expect(result.total).toBe(205);
    expect(result.limit).toBe(200);
    expect(result.truncated).toBe(true);
  });
});

describe('Express routing for GET /api/v1/listings/map and /api/v1/favorites (unit Supertest)', () => {
  beforeEach(() => {
    db.query.mockReset();
  });

  test('routes GET /api/v1/listings/map before /:id and returns standard success envelope', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ total: '1' }] })
      .mockResolvedValueOnce({ rows: [makeMapRow({ id: '101' })] });

    const res = await api.get('/api/v1/listings/map');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({
      listings: [
        {
          id: '101',
          title: 'Phòng trọ cao cấp gần ĐH Bách Khoa TP.HCM',
          price: 3500000,
          areaM2: 25.5,
          address: '268 Lý Thường Kiệt, Phường 14',
          district: 'Quận 10',
          provinceCode: '79',
          wardCode: '27133',
          lat: 10.772583,
          lng: 106.657806,
          roomType: { code: 'private_room', name: 'Phòng trọ riêng' },
          coverImageUrl: 'https://example.com/photos/room-main.jpg',
        },
      ],
      total: 1,
      limit: 200,
      truncated: false,
    });
  });

  test('returns 400 VALIDATION_ERROR on invalid map filter parameters', async () => {
    const res = await api.get('/api/v1/listings/map').query({ minAreaM2: '50', maxAreaM2: '10' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
    });
  });

  test('enforces requireAuth on /api/v1/favorites mount', async () => {
    const res = await api.get('/api/v1/favorites');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'A Bearer session token is required' },
    });
  });
});

describe('listingSearchService.getApprovedListingContact (UC-09 unit tests)', () => {
  beforeEach(() => {
    db.query.mockReset();
  });

  test('rejects invalid or out-of-range listing IDs with 400 VALIDATION_ERROR', async () => {
    for (const badId of ['0', '-5', 'abc', '1.5', '9223372036854775808']) {
      await expect(listingSearch.getApprovedListingContact(badId)).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'A valid listing ID is required',
      });
    }
    expect(db.query).not.toHaveBeenCalled();
  });

  test('throws 404 NOT_FOUND when listing is missing or not approved', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    await expect(listingSearch.getApprovedListingContact('101')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Listing not found',
    });
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain("l.status = 'approved'");
    expect(params).toEqual(['101']);
  });

  test('returns landlord contact info and maps empty/null phone to null', async () => {
    db.query.mockResolvedValueOnce({
      rows: [
        {
          listing_id: '101',
          full_name: 'Nguyễn Văn An',
          phone: '0901234567',
          email: 'an.landlord@example.com',
        },
      ],
    });

    const withPhone = await listingSearch.getApprovedListingContact('101');
    expect(withPhone).toEqual({
      listingId: '101',
      landlord: {
        fullName: 'Nguyễn Văn An',
        phone: '0901234567',
        email: 'an.landlord@example.com',
      },
    });

    db.query.mockResolvedValueOnce({
      rows: [
        {
          listing_id: '102',
          full_name: 'Trần Thị Bình',
          phone: null,
          email: 'binh.landlord@example.com',
        },
      ],
    });

    const withoutPhone = await listingSearch.getApprovedListingContact('102');
    expect(withoutPhone).toEqual({
      listingId: '102',
      landlord: {
        fullName: 'Trần Thị Bình',
        phone: null,
        email: 'binh.landlord@example.com',
      },
    });
  });
});

describe('Express routing for UC-09 contact isolation & reveal (unit Supertest)', () => {
  beforeEach(() => {
    db.query.mockReset();
  });

  test('GET /api/v1/listings/:id never leaks landlord phone or email to Guests', async () => {
    db.query.mockResolvedValueOnce({
      rows: [
        {
          id: '101',
          title: 'Phòng trọ Quận 10',
          description: 'Thoáng mát',
          price: 3500000,
          area_m2: 25,
          address: '268 Lý Thường Kiệt',
          district: 'Quận 10',
          province_code: null,
          ward_code: null,
          room_type_code: 'private_room',
          room_type_name: 'Phòng trọ riêng',
          cover_image_url: 'https://example.com/photos/cover.jpg',
          images: [{ url: 'https://example.com/photos/cover.jpg', isCover: true }],
          amenities: [],
          created_at: new Date('2026-12-06T00:00:00.000Z'),
        },
      ],
    });

    const res = await api.get('/api/v1/listings/101');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).not.toHaveProperty('phone');
    expect(res.body.data).not.toHaveProperty('email');
    expect(res.body.data).not.toHaveProperty('landlord');
    expect(res.body.data).not.toHaveProperty('ownerId');
  });

  test('GET /api/v1/listings/:id/contact rejects unauthenticated Guest with 401', async () => {
    const res = await api.get('/api/v1/listings/101/contact');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'A Bearer session token is required' },
    });
  });

  test('GET /api/v1/listings/:id/contact rejects inactive user with 403 INACTIVE_ACCOUNT', async () => {
    const token = auth.issueToken({ id: '9', role: 'tenant' }, false).token;
    db.query.mockResolvedValueOnce({
      rows: [{ id: '9', full_name: 'Inactive', email: 'in@example.test', role: 'tenant', is_active: false }],
    });

    const res = await api
      .get('/api/v1/listings/101/contact')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'INACTIVE_ACCOUNT', message: 'Account is inactive' },
    });
  });

  test('GET /api/v1/listings/:id/contact returns 200 with landlord contact for active authenticated user', async () => {
    const token = auth.issueToken({ id: '10', role: 'tenant' }, false).token;
    db.query
      .mockResolvedValueOnce({
        rows: [{ id: '10', full_name: 'Active Tenant', email: 't@example.test', role: 'tenant', is_active: true }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            listing_id: '101',
            full_name: 'Nguyễn Văn An',
            phone: '0901234567',
            email: 'an.landlord@example.com',
          },
        ],
      });

    const res = await api
      .get('/api/v1/listings/101/contact')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        listingId: '101',
        landlord: {
          fullName: 'Nguyễn Văn An',
          phone: '0901234567',
          email: 'an.landlord@example.com',
        },
      },
    });
  });
});

describe('favoriteService (UC-10 unit tests)', () => {
  beforeEach(() => {
    db.query.mockReset();
  });

  test('rejects invalid listingId on addFavorite and removeFavorite with 400 VALIDATION_ERROR', async () => {
    for (const badId of ['0', '-1', 'abc', '9223372036854775808']) {
      await expect(favoriteService.addFavorite('10', badId, {})).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
      });
      await expect(favoriteService.removeFavorite('10', badId, {})).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    }
    expect(db.query).not.toHaveBeenCalled();
  });

  test('rejects unknown JSON body keys on addFavorite and removeFavorite', async () => {
    await expect(favoriteService.addFavorite('10', '101', { extra: true })).rejects.toThrow(ZodError);
    await expect(favoriteService.removeFavorite('10', '101', { extra: true })).rejects.toThrow(ZodError);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('listUserFavorites projects approved items as available and non-approved as minimal safe unavailable', async () => {
    db.query.mockResolvedValueOnce({
      rows: [
        {
          listing_id: '101',
          saved_at: new Date('2026-12-06T05:10:00.000Z'),
          status: 'approved',
          title: 'Phòng trọ Quận 10',
          price: 3500000,
          area_m2: 25.5,
          address: '268 Lý Thường Kiệt',
          district: 'Quận 10',
          province_code: '79',
          ward_code: '27133',
          room_type_code: 'private_room',
          room_type_name: 'Phòng trọ riêng',
          cover_image_url: 'https://example.com/photos/101.jpg',
        },
        {
          listing_id: '95',
          saved_at: new Date('2026-12-05T11:20:00.000Z'),
          status: 'pending',
          title: 'Studio Bình Thạnh đang duyệt lại',
          price: 5000000,
          area_m2: 32,
          address: '45 Điện Biên Phủ',
          district: 'Bình Thạnh',
          province_code: null,
          ward_code: null,
          room_type_code: 'studio',
          room_type_name: 'Studio',
          cover_image_url: 'https://example.com/photos/95.jpg',
        },
        {
          listing_id: '90',
          saved_at: new Date('2026-12-04T09:00:00.000Z'),
          status: 'rejected',
          title: 'Phòng bị từ chối',
          price: 2800000,
          area_m2: 18,
          address: '12 Đường ABC',
          district: 'Thủ Đức',
          province_code: null,
          ward_code: null,
          room_type_code: null,
          room_type_name: null,
          cover_image_url: null,
        },
      ],
    });

    const result = await favoriteService.listUserFavorites('10');

    expect(result).toEqual({
      favorites: [
        {
          listingId: '101',
          savedAt: '2026-12-06T05:10:00.000Z',
          isAvailable: true,
          listing: {
            id: '101',
            title: 'Phòng trọ Quận 10',
            price: 3500000,
            areaM2: 25.5,
            address: '268 Lý Thường Kiệt',
            district: 'Quận 10',
            provinceCode: '79',
            wardCode: '27133',
            roomType: { code: 'private_room', name: 'Phòng trọ riêng' },
            coverImageUrl: 'https://example.com/photos/101.jpg',
          },
        },
        {
          listingId: '95',
          savedAt: '2026-12-05T11:20:00.000Z',
          isAvailable: false,
          listing: {
            id: '95',
            title: 'Studio Bình Thạnh đang duyệt lại',
            coverImageUrl: 'https://example.com/photos/95.jpg',
          },
        },
        {
          listingId: '90',
          savedAt: '2026-12-04T09:00:00.000Z',
          isAvailable: false,
          listing: {
            id: '90',
            title: 'Phòng bị từ chối',
            coverImageUrl: null,
          },
        },
      ],
      favoriteIds: ['101', '95', '90'],
      total: 3,
    });

    // Verify unavailable listings omit sensitive/stale details
    for (const item of result.favorites.slice(1)) {
      expect(item.listing).not.toHaveProperty('price');
      expect(item.listing).not.toHaveProperty('areaM2');
      expect(item.listing).not.toHaveProperty('address');
      expect(item.listing).not.toHaveProperty('district');
      expect(item.listing).not.toHaveProperty('description');
      expect(item.listing).not.toHaveProperty('rejectReason');
      expect(item.listing).not.toHaveProperty('phone');
      expect(item.listing).not.toHaveProperty('email');
    }
  });

  test('addFavorite throws 404 when listing is missing or not approved', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    await expect(favoriteService.addFavorite('10', '999', {})).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Listing not found',
    });
  });

  test('addFavorite returns created=true on new save and created=false idempotently on duplicate', async () => {
    const savedDate = new Date('2026-12-06T05:10:00.000Z');
    db.query
      .mockResolvedValueOnce({ rows: [{ id: '101' }] })
      .mockResolvedValueOnce({ rows: [{ created_at: savedDate }] });

    const first = await favoriteService.addFavorite('10', '101', {});
    expect(first).toEqual({
      created: true,
      data: { listingId: '101', saved: true, savedAt: '2026-12-06T05:10:00.000Z' },
    });

    db.query
      .mockResolvedValueOnce({ rows: [{ id: '101' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ created_at: savedDate }] });

    const second = await favoriteService.addFavorite('10', '101', {});
    expect(second).toEqual({
      created: false,
      data: { listingId: '101', saved: true, savedAt: '2026-12-06T05:10:00.000Z' },
    });
  });

  test('removeFavorite resolves idempotently whether row existed or not', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ listing_id: '101' }] });
    const removed = await favoriteService.removeFavorite('10', '101', {});
    expect(removed).toEqual({ listingId: '101', saved: false, removed: true });

    db.query.mockResolvedValueOnce({ rows: [] });
    const alreadyGone = await favoriteService.removeFavorite('10', '101', {});
    expect(alreadyGone).toEqual({ listingId: '101', saved: false, removed: false });
  });
});

describe('Express routing for /api/v1/favorites CRUD (unit Supertest)', () => {
  beforeEach(() => {
    db.query.mockReset();
  });

  test('POST /api/v1/favorites/:listingId returns 201 on create and 200 on idempotent repeat', async () => {
    const token = auth.issueToken({ id: '10', role: 'tenant' }, false).token;
    const savedDate = new Date('2026-12-06T05:10:00.000Z');

    db.query
      .mockResolvedValueOnce({
        rows: [{ id: '10', full_name: 'Tenant', email: 't@example.test', role: 'tenant', is_active: true }],
      })
      .mockResolvedValueOnce({ rows: [{ id: '101' }] })
      .mockResolvedValueOnce({ rows: [{ created_at: savedDate }] });

    const createRes = await api
      .post('/api/v1/favorites/101')
      .set('Authorization', `Bearer ${token}`);
    expect(createRes.status).toBe(201);
    expect(createRes.body).toEqual({
      success: true,
      data: { listingId: '101', saved: true, savedAt: '2026-12-06T05:10:00.000Z' },
    });

    db.query
      .mockResolvedValueOnce({
        rows: [{ id: '10', full_name: 'Tenant', email: 't@example.test', role: 'tenant', is_active: true }],
      })
      .mockResolvedValueOnce({ rows: [{ id: '101' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ created_at: savedDate }] });

    const repeatRes = await api
      .post('/api/v1/favorites/101')
      .set('Authorization', `Bearer ${token}`);
    expect(repeatRes.status).toBe(200);
    expect(repeatRes.body).toEqual({
      success: true,
      data: { listingId: '101', saved: true, savedAt: '2026-12-06T05:10:00.000Z' },
    });
  });

  test('DELETE /api/v1/favorites/:listingId returns 200 idempotently', async () => {
    const token = auth.issueToken({ id: '10', role: 'tenant' }, false).token;
    db.query
      .mockResolvedValueOnce({
        rows: [{ id: '10', full_name: 'Tenant', email: 't@example.test', role: 'tenant', is_active: true }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const res = await api
      .delete('/api/v1/favorites/101')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: { listingId: '101', saved: false, removed: false },
    });
  });
});
