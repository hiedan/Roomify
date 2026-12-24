jest.mock('../src/db', () => ({
  pool: { connect: jest.fn() },
  query: jest.fn(),
}));

const { pool, query } = require('../src/db');
const { syncNearbyPlaces } = require('../src/services/nearbyPlaceService');

const LISTING_ID = '101';
let client;

function element(type, id, tags, lat, lon) {
  return { type, id, tags, ...(type === 'node' ? { lat, lon } : { center: { lat, lon } }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  client = {
    query: jest.fn(async sql => {
      if (sql.startsWith('SELECT status, lat, lng, nearby_sync_status')) {
        return { rows: [{ status: 'approved', lat: 10.7726, lng: 106.6578, nearby_sync_status: 'pending_sync' }] };
      }
      return { rows: [] };
    }),
    release: jest.fn(),
  };
  pool.connect.mockResolvedValue(client);
});

test('queries OpenStreetMap Overpass without a key and stores nearest education and Bach Hoa Xanh results', async () => {
  query.mockResolvedValueOnce({ rows: [{ status: 'approved', lat: 10.7726, lng: 106.6578 }] });
  const elements = [
    element('node', 11, { amenity: 'school', name: 'Synthetic School', 'addr:housenumber': '12',
      'addr:street': 'Education Street', 'addr:city': 'Ho Chi Minh City' }, 10.773, 106.658),
    element('way', 12, { amenity: 'university', name: 'Synthetic University' }, 10.774, 106.659),
    element('relation', 13, { amenity: 'college', name: 'Far College' }, 10.80, 106.70),
    element('node', 21, { shop: 'supermarket', name: 'Bách Hóa Xanh Nguyễn Trãi',
      'addr:full': '99 Nguyễn Trãi, Ho Chi Minh City' }, 10.774, 106.659),
    element('way', 22, { shop: 'convenience', name: 'Bách Hoá Xanh Central' }, 10.773, 106.658),
    element('node', 23, { shop: 'supermarket', name: 'Other grocery store' }, 10.773, 106.658),
    element('node', 24, { amenity: 'school' }, 10.773, 106.658),
  ];
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ elements }),
  });

  const result = await syncNearbyPlaces(LISTING_ID);

  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe('https://overpass-api.de/api/interpreter');
  expect(options.method).toBe('POST');
  expect(options.headers['User-Agent']).toContain('Roomify');
  const queryText = new URLSearchParams(options.body).get('data');
  expect(queryText).toContain('around:2000,10.772600,106.657800');
  expect(queryText).toContain('amenity');
  expect(queryText).toContain('Bach Hoa Xanh');
  expect(result).toEqual({ status: 'synced', placeCount: 4, emptyCategories: [] });
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO nearby_places'),
    [LISTING_ID, 'education', 'Synthetic School', '12 Education Street, Ho Chi Minh City',
      expect.any(Number), 10.773, 106.658, 'node/11']
  );
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO nearby_places'),
    [LISTING_ID, 'education', 'Synthetic University', null,
      expect.any(Number), 10.774, 106.659, 'way/12']
  );
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO nearby_places'),
    [LISTING_ID, 'bach_hoa_xanh', 'Bách Hóa Xanh Nguyễn Trãi', '99 Nguyễn Trãi, Ho Chi Minh City',
      expect.any(Number), 10.774, 106.659, 'node/21']
  );
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO nearby_places'),
    [LISTING_ID, 'bach_hoa_xanh', 'Bách Hoá Xanh Central', null,
      expect.any(Number), 10.773, 106.658, 'way/22']
  );
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO nearby_place_sync_results'),
    [LISTING_ID, 'education', 'found']
  );
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO nearby_place_sync_results'),
    [LISTING_ID, 'bach_hoa_xanh', 'found']
  );
  expect(client.query).toHaveBeenCalledWith('COMMIT');
});

test('persists explicit no_locations state for each empty category', async () => {
  query.mockResolvedValueOnce({ rows: [{ status: 'approved', lat: 10.7726, lng: 106.6578 }] });
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ elements: [] }) });

  const result = await syncNearbyPlaces(LISTING_ID);

  expect(result).toEqual({
    status: 'synced',
    placeCount: 0,
    emptyCategories: ['education', 'bach_hoa_xanh'],
  });
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO nearby_place_sync_results'),
    [LISTING_ID, 'education', 'no_locations']
  );
  expect(client.query).toHaveBeenCalledWith(
    expect.stringContaining('INSERT INTO nearby_place_sync_results'),
    [LISTING_ID, 'bach_hoa_xanh', 'no_locations']
  );
  expect(client.query).toHaveBeenCalledWith('COMMIT');
});

test('provider failures are logged and returned as retryable status without undoing approval', async () => {
  query.mockResolvedValueOnce({ rows: [{ status: 'approved', lat: 10.7726, lng: 106.6578 }] })
    .mockResolvedValueOnce({ rows: [] });
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('provider unavailable'));
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(syncNearbyPlaces(LISTING_ID)).resolves.toMatchObject({
    status: 'pending_sync',
    placeCount: 0,
    warning: expect.stringContaining('Retry'),
  });
  expect(query).toHaveBeenLastCalledWith(expect.stringContaining("nearby_sync_status = 'pending_sync'"), [LISTING_ID]);
  expect(log).toHaveBeenCalledWith('Nearby place retrieval failed', {
    listingId: LISTING_ID,
    error: 'provider unavailable',
  });
  expect(pool.connect).not.toHaveBeenCalled();
});

test('invalid Overpass responses are treated as provider failures', async () => {
  query.mockResolvedValueOnce({ rows: [{ status: 'approved', lat: 10.7726, lng: 106.6578 }] })
    .mockResolvedValueOnce({ rows: [] });
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ elements: null }) });
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(syncNearbyPlaces(LISTING_ID)).resolves.toMatchObject({
    status: 'pending_sync',
    warning: expect.stringContaining('Retry'),
  });
  expect(query).toHaveBeenLastCalledWith(expect.stringContaining("nearby_sync_status = 'pending_sync'"), [LISTING_ID]);
});

test('refuses to sync a listing that is not approved', async () => {
  query.mockResolvedValueOnce({ rows: [{ status: 'pending', lat: 10, lng: 106 }] });
  const fetch = jest.spyOn(global, 'fetch');
  await expect(syncNearbyPlaces(LISTING_ID))
    .rejects.toMatchObject({ status: 409, code: 'LISTING_NOT_APPROVED' });
  expect(fetch).not.toHaveBeenCalled();
  expect(pool.connect).not.toHaveBeenCalled();
});
