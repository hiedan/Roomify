import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PortalLayout } from '../components/AppLayout';
import Icon from '../components/Icon';
import { apiErrorMessage } from '../utils/apiErrorMessage';

const statusNames = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' };
const rejectionCategories = [
  ['blurry_photos', 'Ảnh mờ hoặc gây hiểu nhầm'],
  ['address_mismatch', 'Sai địa chỉ hoặc vị trí bản đồ'],
  ['unrealistic_pricing', 'Giá không hợp lý'],
  ['duplicate_spam', 'Tin trùng lặp hoặc spam'],
  ['incomplete_information', 'Thông tin chưa đầy đủ'],
];

function DecisionDialog({ listing, decision, onCancel, onConfirm, loading, error }) {
  const dialog = useRef(null);
  const [categories, setCategories] = useState([]);
  const [feedback, setFeedback] = useState('');
  const rejecting = decision === 'rejected';
  const [submitted, setSubmitted] = useState(false);
  const missingReason = submitted && (categories.length === 0 || feedback.trim().length < 10);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  const close = () => {
    if (!loading) {
      dialog.current.close();
      onCancel();
    }
  };
  const submit = event => {
    event.preventDefault();
    if (loading) return;
    if (rejecting && (categories.length === 0 || feedback.trim().length < 10)) {
      setSubmitted(true);
      return;
    }
    onConfirm(rejecting ? { categories, feedback } : {});
  };

  return <dialog ref={dialog} className="confirmation-dialog moderation-dialog" aria-labelledby="moderation-dialog-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <button type="button" className="dialog-close" aria-label="Đóng" onClick={close} disabled={loading}><Icon name="close" size={18} /></button>
    <span className={`dialog-icon${rejecting ? ' is-danger' : ''}`}><Icon name={rejecting ? 'close' : 'shield'} size={24} /></span>
    <h2 id="moderation-dialog-title">{rejecting ? 'Từ chối tin đăng?' : 'Duyệt tin đăng?'}</h2>
    <p>{listing.title}</p>
    <form onSubmit={submit} aria-busy={loading} noValidate>
      {rejecting
        ? <>
          <fieldset className="moderation-categories">
            <legend className="field-label">Danh mục vi phạm</legend>
            {rejectionCategories.map(([value, label]) => <label key={value}>
              <input type="checkbox" checked={categories.includes(value)} disabled={loading}
                onChange={event => setCategories(current => event.target.checked
                  ? [...current, value] : current.filter(item => item !== value))} />
              <span>{label}</span>
            </label>)}
          </fieldset>
          <div className="field-group"><label htmlFor="moderation-feedback" className="field-label">Phản hồi chi tiết cho chủ trọ</label>
            <textarea id="moderation-feedback" className="select-input" rows={4} minLength={10} maxLength={350}
              required value={feedback} aria-invalid={missingReason}
              aria-describedby={missingReason ? 'moderation-reason-error' : undefined} disabled={loading} onChange={event => setFeedback(event.target.value)}
              placeholder="Nêu rõ nội dung cần chỉnh sửa (ít nhất 10 ký tự)" />
          </div>
          {missingReason
            ? <p id="moderation-reason-error" className="field-error" role="alert">Cần nhập lý do từ chối để chủ trọ biết cách chỉnh sửa tin đăng: chọn ít nhất một danh mục và viết phản hồi từ 10 ký tự.</p>
            : categories.length === 0 && <p className="field-hint">Chọn ít nhất một danh mục vi phạm.</p>}
        </>
        : <p className="review-notice">Tin sẽ hiển thị công khai. Roomify sẽ tìm trường học và cửa hàng Bách Hóa Xanh gần vị trí bằng dữ liệu OpenStreetMap; nếu dịch vụ tạm thời không phản hồi, bạn có thể đồng bộ lại sau.</p>}
      {error && <p className="message error-message" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary-button" onClick={close} disabled={loading} autoFocus>Hủy</button>
        <button type="submit" className={rejecting ? 'danger-button' : 'primary-button'}
          disabled={loading}>
          {loading ? 'Đang xử lý...' : rejecting ? 'Xác nhận từ chối' : 'Xác nhận duyệt'}
        </button>
      </div>
    </form>
  </dialog>;
}

function MapPreview({ lat, lng }) {
  const delta = 0.006;
  const bbox = [lng - delta, lat - delta, lng + delta, lat + delta].join(',');
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat},${lng}`;
  return <iframe className="moderation-map" title="Bản đồ vị trí tin đăng" src={src} loading="lazy" />;
}

function ListingInspection({ listing, onDecision, onResync, syncing }) {
  return <section className="content-card moderation-inspection" aria-labelledby="inspection-title">
    <div className="card-heading"><div><p className="eyebrow">CHI TIẾT TIN ĐĂNG #{listing.id}</p><h2 id="inspection-title">{listing.title}</h2>
      <p>{statusNames[listing.status]} · Gửi lúc {new Date(listing.createdAt).toLocaleString('vi-VN')}</p></div>
      <span className={`application-badge application-badge--${listing.status}`}>{statusNames[listing.status]}</span>
    </div>
    {listing.images.length > 0 && <div className="moderation-gallery" aria-label="Ảnh phòng">
      {listing.images.map(image => <a key={image.id} href={image.url} target="_blank" rel="noreferrer">
        <img src={image.url} alt={`Ảnh ${listing.title}`} loading="lazy" />
      </a>)}
    </div>}
    <div className="moderation-detail-grid">
      <section><h3>Thông tin phòng</h3><dl className="application-details">
        <div><dt>Giá thuê/tháng</dt><dd>{Number(listing.price).toLocaleString('vi-VN')} ₫</dd></div>
        <div><dt>Diện tích</dt><dd>{listing.areaM2} m²</dd></div>
        <div><dt>Loại phòng</dt><dd>{listing.roomType?.name || 'Chưa phân loại'}</dd></div>
        <div><dt>Địa chỉ</dt><dd>{listing.address}, {listing.district}</dd></div>
        <div><dt>Tọa độ</dt><dd>{listing.lat}, {listing.lng}</dd></div>
        {listing.description && <div><dt>Mô tả</dt><dd>{listing.description}</dd></div>}
        <div><dt>Tiện nghi</dt><dd>{listing.amenities.length ? listing.amenities.map(item => item.name).join(', ') : 'Chưa có tiện nghi'}</dd></div>
      </dl>
      <h3>Chủ trọ</h3><dl className="application-details">
        <div><dt>Họ tên</dt><dd>{listing.landlord.fullName}</dd></div>
        <div><dt>Email</dt><dd><a href={`mailto:${listing.landlord.email}`}>{listing.landlord.email}</a></dd></div>
        <div><dt>Điện thoại</dt><dd>{listing.landlord.phone || 'Chưa cung cấp'}</dd></div>
      </dl></section>
      <section><h3>Vị trí trên bản đồ</h3><MapPreview lat={listing.lat} lng={listing.lng} />
        <a className="moderation-map-link" href={`https://www.openstreetmap.org/?mlat=${listing.lat}&mlon=${listing.lng}#map=16/${listing.lat}/${listing.lng}`}
          target="_blank" rel="noreferrer">Mở bản đồ lớn</a>
      </section>
    </div>
    {listing.status === 'rejected' && listing.rejectReason && <p className="message error-message">Lý do từ chối: {listing.rejectReason}</p>}
    {listing.status === 'approved' && <section className="moderation-nearby" aria-label="Thông tin địa điểm gần">
      <div><h3>Địa điểm gần</h3><p>{listing.nearbySyncStatus === 'synced'
        ? `Đã đồng bộ ${listing.nearbyPlaces.length} địa điểm.`
        : 'Chưa đồng bộ được dữ liệu địa điểm gần.'}</p>
        {listing.nearbySyncStatus === 'pending_sync' && <p className="nearby-sync-notice">Dữ liệu đã lưu trước đó có thể chưa được cập nhật.</p>}
      </div>
      {listing.nearbySyncStatus !== 'synced' && <button type="button" className="secondary-button" onClick={onResync} disabled={syncing}>
        <Icon name="refresh" size={16} />{syncing ? 'Đang đồng bộ...' : 'Đồng bộ lại'}
      </button>}
      {listing.nearbyPlaces.length > 0 && <ul>{listing.nearbyPlaces.map(place => <li key={place.id}>
        <strong>{place.name}</strong> · {place.distanceKm} km · {place.address || place.category}
      </li>)}</ul>}
      {listing.nearbyCategoryStatuses.length > 0 && <ul className="nearby-category-statuses">
        {listing.nearbyCategoryStatuses.map(result => <li key={result.category}>
          {result.category === 'education' ? 'Trường học/đại học' : 'Bách Hóa Xanh'}: {result.status === 'found'
            ? `${listing.nearbyPlaces.filter(place => place.category === result.category).length} địa điểm gần`
            : 'Không tìm thấy trong bán kính 2 km'}
        </li>)}</ul>}
      <p className="nearby-source">Nguồn dữ liệu: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>.</p>
    </section>}
    {listing.status === 'pending' && <div className="moderation-actions">
      <button type="button" className="danger-button" onClick={() => onDecision('rejected')}>Từ chối tin đăng</button>
      <button type="button" className="primary-button" onClick={() => onDecision('approved')}><Icon name="check" size={17} />Duyệt tin đăng</button>
    </div>}
  </section>;
}

export default function AdminModerationPage() {
  const { request } = useAuth();
  const [filter, setFilter] = useState('pending');
  const [listings, setListings] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detailRevision, setDetailRevision] = useState(0);
  const [listing, setListing] = useState(null);
  const [decision, setDecision] = useState(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');
  const reload = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    request(`/admin/listings?status=${filter}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setListings(result.listings); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Không thể tải hàng chờ kiểm duyệt.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [request, filter, revision]);

  useEffect(() => {
    if (!selectedId) { setListing(null); return undefined; }
    const controller = new AbortController();
    setListing(null);
    setActionError('');
    request(`/admin/listings/${encodeURIComponent(selectedId)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setListing(result.listing); })
      .catch(err => { if (!controller.signal.aborted) setActionError(err.message || 'Không thể tải chi tiết tin đăng.'); });
    return () => controller.abort();
  }, [request, selectedId, detailRevision]);

  const submitDecision = async body => {
    if (!listing || actionLoading) return;
    setActionLoading(true);
    setActionError('');
    try {
      const action = decision === 'approved' ? 'approve' : 'reject';
      const result = await request(`/admin/listings/${encodeURIComponent(listing.id)}/${action}`, {
        method: 'POST',
        body,
      });
      if (decision === 'approved') {
        setMessage(result.nearbySync.status === 'synced'
          ? `Đã duyệt tin và đồng bộ ${result.nearbySync.placeCount} địa điểm gần.`
          : 'Đã duyệt tin. Dữ liệu địa điểm gần đang chờ đồng bộ lại.');
      } else {
        setMessage('Đã từ chối tin đăng; phản hồi đã lưu để chủ trọ xem trong Tin của tôi.');
      }
      setDecision(null);
      setSelectedId(decision === 'approved' ? listing.id : null);
      if (decision === 'approved') {
        setFilter('approved');
        setDetailRevision(value => value + 1);
      }
      reload();
    } catch (err) {
      setActionError(apiErrorMessage(err, {
        LISTING_ALREADY_REVIEWED: 'Tin này đã được quản trị viên khác xử lý. Hàng chờ đã được tải lại.',
        VALIDATION_ERROR: 'Nội dung chưa hợp lệ. Phản hồi cần có ít nhất 10 ký tự.',
      }));
      if (err.code === 'LISTING_ALREADY_REVIEWED') {
        // Close the dialog too, or it reappears on the next listing the admin opens.
        setDecision(null);
        setSelectedId(null);
        reload();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const resync = async () => {
    if (!listing || syncing) return;
    setSyncing(true);
    setActionError('');
    try {
      const result = await request(`/admin/listings/${encodeURIComponent(listing.id)}/nearby-sync`, {
        method: 'POST', body: {},
      });
      setMessage(result.nearbySync.status === 'synced'
        ? `Đã đồng bộ ${result.nearbySync.placeCount} địa điểm gần.`
        : result.nearbySync.warning || 'Chưa đồng bộ được dữ liệu địa điểm gần.');
      const updated = await request(`/admin/listings/${encodeURIComponent(listing.id)}`);
      setListing(updated.listing);
      reload();
    } catch (err) {
      setActionError(err.message || 'Không thể đồng bộ địa điểm gần.');
    } finally {
      setSyncing(false);
    }
  };

  return <PortalLayout kind="admin" sectionTitle="Duyệt tin đăng">
    <main className="portal-content" aria-label="Kiểm duyệt tin đăng">
      <div className="portal-page-heading"><div><p className="eyebrow">KIỂM DUYỆT NỘI DUNG</p><h1>Duyệt tin đăng</h1>
        <p>Kiểm tra thông tin và vị trí trước khi công khai tin cho người thuê.</p></div>
        <button type="button" className="secondary-button" onClick={reload} disabled={loading}><Icon name="refresh" size={16} />Tải lại</button>
      </div>
      {message && <p className="message moderation-message" role="status">{message}</p>}
      <section className="content-card moderation-queue" aria-labelledby="moderation-queue-title">
        <div className="card-heading"><div><h2 id="moderation-queue-title">Danh sách tin đăng</h2>
          <p>{filter === 'pending' ? 'Tin chờ duyệt, sắp xếp từ cũ đến mới.' : `Tin ${statusNames[filter].toLocaleLowerCase('vi')}.`}</p></div>
          <span className="card-heading-icon"><Icon name="grid" size={22} /></span>
        </div>
        <div className="queue-toolbar"><label htmlFor="moderation-status">Trạng thái</label>
          <select id="moderation-status" className="select-input" value={filter} onChange={event => {
            setFilter(event.target.value); setSelectedId(null); setMessage(''); setActionError('');
          }}>
            {Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select><span>Tối đa 100 tin</span>
        </div>
        {loading ? <p className="queue-empty">Đang tải tin đăng...</p>
          : error ? <p className="queue-message message error-message" role="alert">{error}</p>
          : listings.length === 0 ? <p className="queue-empty">{filter === 'pending'
            ? 'All caught up! Hiện không có tin đăng nào chờ duyệt.'
            : `Không có tin đăng ${statusNames[filter].toLocaleLowerCase('vi')}.`}</p>
          : <div className="moderation-list">{listings.map(item => <article className={`moderation-item${selectedId === item.id ? ' is-selected' : ''}`} key={item.id}>
            <div><h3>{item.title}</h3><p>{item.landlord.fullName} · {item.landlord.email}</p>
              <span>#{item.id} · {Number(item.price).toLocaleString('vi-VN')} ₫/tháng · {new Date(item.createdAt).toLocaleString('vi-VN')}</span>
            </div>
            <button type="button" className="secondary-button" onClick={() => {
              setSelectedId(item.id); setActionError(''); setMessage('');
            }}>{selectedId === item.id ? 'Đang xem' : 'Kiểm tra'}<Icon name="chevron" size={15} /></button>
          </article>)}</div>}
      </section>
      {actionError && !decision && <p className="message error-message moderation-message" role="alert">{actionError}</p>}
      {selectedId && !listing && <p className="queue-empty">Đang tải chi tiết tin đăng...</p>}
      {listing && <ListingInspection listing={listing} onDecision={setDecision} onResync={resync} syncing={syncing} />}
      {decision && listing && <DecisionDialog listing={listing} decision={decision} onCancel={() => {
        setDecision(null); setActionError('');
      }} onConfirm={submitDecision} loading={actionLoading} error={actionError} />}
    </main>
  </PortalLayout>;
}
