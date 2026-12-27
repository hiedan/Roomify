import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { roleNames } from './AppLayout';
import Icon from './Icon';

const PAGE_SIZE = 10;
const initialSummary = { totalUsers: 0, tenants: 0, landlords: 0, lockedAccounts: 0 };

function AccountActionDialog({ action, saving, onCancel, onConfirm }) {
  const dialog = useRef(null);
  const [reason, setReason] = useState('');
  const locking = action.type === 'lock';

  useEffect(() => {
    // React clears the ref before this cleanup runs, so hold on to the element.
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  const cancel = () => {
    dialog.current.close();
    onCancel();
  };
  const confirm = event => {
    event.preventDefault();
    onConfirm(reason.trim());
  };

  return <dialog ref={dialog} className="confirmation-dialog" aria-labelledby="account-action-title"
    onCancel={event => { event.preventDefault(); cancel(); }}>
    <form onSubmit={confirm}>
      <button type="button" className="dialog-close" aria-label="Đóng xác nhận" onClick={cancel}><Icon name="close" size={18} /></button>
      <span className={`dialog-icon ${locking ? 'is-danger' : ''}`}><Icon name={locking ? 'lock' : 'shield'} size={25} /></span>
      <h2 id="account-action-title">{action.title}</h2>
      <p>{action.user.fullName} · {action.user.email}</p>
      {action.type === 'role' && <p>Vai trò mới: <strong>{roleNames[action.role]}</strong></p>}
      {locking && <div className="field-group account-lock-reason">
        <label className="field-label" htmlFor="account-lock-reason">Lý do khóa tài khoản</label>
        <textarea id="account-lock-reason" className="select-input" required maxLength={500} rows={4}
          value={reason} onChange={event => setReason(event.target.value)} autoFocus />
      </div>}
      <div className="dialog-actions">
        <button type="button" className="secondary-button" onClick={cancel} disabled={saving}>Hủy</button>
        <button type="submit" className={locking ? 'danger-button' : 'primary-button'}
          disabled={saving || (locking && !reason.trim())}>
          <Icon name={locking ? 'lock' : 'check'} size={16} />{saving ? 'Đang cập nhật...' : 'Xác nhận'}
        </button>
      </div>
    </form>
  </dialog>;
}

function formattedDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(date);
}

export default function AdminAccountManagement({ refreshKey, onAccountChanged }) {
  const { request } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [accountStatus, setAccountStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState(initialSummary);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(null);
  const [action, setAction] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      search, role, status: accountStatus, page: String(page), limit: String(PAGE_SIZE),
    });
    setLoading(true);
    setError('');
    request(`/admin/users?${params.toString()}`, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setUsers(result.users);
        setSummary(result.summary);
        setPagination(result.pagination);
        setPage(result.pagination.page); // The server clamps a page that no longer exists.
        setHasLoaded(true);
      })
      .catch(requestError => {
        if (!controller.signal.aborted) setError(requestError.message || 'Không thể tải danh sách tài khoản.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [request, search, role, accountStatus, page, refreshKey, reload]);

  const submitSearch = event => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setRole('all');
    setAccountStatus('all');
    setPage(1);
  };

  const confirmAction = async reason => {
    if (!action || saving) return;
    const pendingAction = action;
    setAction(null);
    setSaving(true);
    setMessage(null);
    try {
      let result;
      if (pendingAction.type === 'role') {
        result = await request(`/admin/users/${encodeURIComponent(pendingAction.user.id)}/role`, {
          method: 'PATCH', body: { role: pendingAction.role },
        });
      } else {
        result = await request(`/admin/users/${encodeURIComponent(pendingAction.user.id)}/status`, {
          method: 'PATCH',
          body: pendingAction.type === 'lock' ? { isActive: false, reason } : { isActive: true },
        });
      }
      setMessage({ type: 'success', text: `Tài khoản #${result.user.id} đã được cập nhật thành công.` });
      setReload(value => value + 1);
      onAccountChanged();
    } catch (requestError) {
      setMessage({ type: 'error', text: requestError.message || 'Không thể cập nhật tài khoản.' });
    } finally {
      setSaving(false);
    }
  };

  const pageCount = Math.max(1, Math.ceil(pagination.total / pagination.limit));

  return <section className="admin-account-management" aria-labelledby="admin-accounts-heading">
    <div className="admin-account-summary" aria-label="Thống kê tài khoản">
      <article className="account-metric"><span>Tổng tài khoản</span><strong>{hasLoaded ? summary.totalUsers : '—'}</strong></article>
      <article className="account-metric"><span>Người thuê</span><strong>{hasLoaded ? summary.tenants : '—'}</strong></article>
      <article className="account-metric"><span>Chủ trọ</span><strong>{hasLoaded ? summary.landlords : '—'}</strong></article>
      <article className="account-metric account-metric--locked"><span>Tài khoản bị khóa</span><strong>{hasLoaded ? summary.lockedAccounts : '—'}</strong></article>
    </div>

    <section className="content-card">
      <div className="card-heading"><div><h2 id="admin-accounts-heading">Danh sách tài khoản</h2>
        <p>Tìm theo tên, email hoặc số điện thoại; dùng bộ lọc để thu hẹp kết quả.</p></div>
        <span className="card-heading-icon"><Icon name="users" size={23} /></span></div>
      <form className="account-list-filters" onSubmit={submitSearch}>
        <div className="field-group account-list-search">
          <label className="field-label" htmlFor="account-list-search">Tìm tài khoản</label>
          <input id="account-list-search" className="select-input" type="search" maxLength={100}
            value={searchInput} onChange={event => setSearchInput(event.target.value)}
            placeholder="Tên, email hoặc số điện thoại" />
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="account-role-filter">Vai trò</label>
          <select id="account-role-filter" className="select-input" value={role}
            onChange={event => { setRole(event.target.value); setPage(1); }}>
            <option value="all">Tất cả</option>
            <option value="tenant">Người thuê</option>
            <option value="landlord">Chủ trọ</option>
            <option value="admin">Quản trị viên</option>
          </select>
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="account-status-filter">Trạng thái</label>
          <select id="account-status-filter" className="select-input" value={accountStatus}
            onChange={event => { setAccountStatus(event.target.value); setPage(1); }}>
            <option value="all">Tất cả</option>
            <option value="active">Hoạt động</option>
            <option value="locked">Bị khóa</option>
          </select>
        </div>
        <button type="submit" className="primary-button" disabled={loading}><Icon name="users" size={16} />Tìm kiếm</button>
      </form>

      {message && <div className={`message account-list-message${message.type === 'error' ? ' error-message' : ''}`}
        role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</div>}
      {error && <div className="message error-message account-list-message account-list-error" role="alert">
        <span>{error}</span><button type="button" className="secondary-button" onClick={() => setReload(value => value + 1)}>Thử lại</button>
      </div>}

      {loading && <p className="account-list-loading" role="status">Đang tải danh sách tài khoản...</p>}
      {!loading && !error && users.length === 0 && <div className="empty-state account-list-empty">
        <span className="empty-state-icon"><Icon name="users" size={28} /></span>
        <h3>Không tìm thấy tài khoản</h3>
        <p>Không có tài khoản nào phù hợp với từ khóa hoặc bộ lọc hiện tại.</p>
        {(search || role !== 'all' || accountStatus !== 'all') &&
          <button type="button" className="secondary-button" onClick={clearFilters}>Xóa bộ lọc</button>}
      </div>}
      {!loading && !error && users.length > 0 && <>
        <div className="account-table-scroll">
          <table className="account-table">
            <thead><tr><th scope="col">Tài khoản</th><th scope="col">Điện thoại</th><th scope="col">Vai trò</th>
              <th scope="col">Ngày đăng ký</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead>
            <tbody>{users.map(user => <tr key={user.id}>
              <td><strong>{user.fullName}</strong><span className="account-table-subtext">{user.email}</span><span className="account-table-id">ID: {user.id}</span></td>
              <td>{user.phone || '—'}</td>
              <td><span className={`role-badge ${user.role}`}>{roleNames[user.role]}</span></td>
              <td>{formattedDate(user.createdAt)}</td>
              <td><span className={`account-status-badge ${user.isActive ? 'is-active' : 'is-locked'}`}>
                {user.isActive ? 'Hoạt động' : 'Bị khóa'}</span></td>
              <td><div className="account-row-actions">
                {user.role === 'admin' && <span className="protected-account-note">Được bảo vệ</span>}
                {user.role !== 'admin' && <select className="select-input account-role-action" aria-label={`Đổi vai trò ${user.fullName}`}
                  value={user.role} disabled={saving}
                  onChange={event => setAction({ type: 'role', user, role: event.target.value,
                    title: 'Xác nhận thay đổi vai trò?' })}>
                  <option value="tenant">Người thuê</option><option value="landlord">Chủ trọ</option>
                </select>}
                <button type="button" className={user.isActive ? 'danger-text-button' : 'secondary-button'}
                  disabled={saving || user.role === 'admin'}
                  title={user.role === 'admin' ? 'Tài khoản Admin được bảo vệ' : undefined}
                  onClick={() => setAction({ type: user.isActive ? 'lock' : 'unlock', user,
                    title: user.isActive ? 'Khóa tài khoản này?' : 'Mở khóa tài khoản này?' })}>
                  <Icon name={user.isActive ? 'lock' : 'refresh'} size={15} />{user.isActive ? 'Khóa' : 'Mở khóa'}
                </button>
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <nav className="search-pagination account-list-pagination" aria-label="Phân trang tài khoản">
          <span>{pagination.total} tài khoản · Trang {page} / {pageCount}</span>
          <button type="button" disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)}>Trước</button>
          <button type="button" disabled={loading || page >= pageCount} onClick={() => setPage(value => value + 1)}>Tiếp theo</button>
        </nav>
      </>}
    </section>
    {action && <AccountActionDialog action={action} saving={saving} onCancel={() => setAction(null)} onConfirm={confirmAction} />}
  </section>;
}
