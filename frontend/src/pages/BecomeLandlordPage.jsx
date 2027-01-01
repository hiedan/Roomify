import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import useLandlordApplication from '../hooks/useLandlordApplication';
import AppLayout from '../components/AppLayout';
import Icon from '../components/Icon';

function ApplicationForm({ previous, onSubmitted }) {
  const { user, request } = useAuth();
  const [form, setForm] = useState({ contactName: previous?.contactName || user.fullName,
    citizenId: previous?.citizenId || '', phone: previous?.phone || '',
    permanentAddress: previous?.permanentAddress || '', message: previous?.message || '' });
  const [frontPhoto, setFrontPhoto] = useState(null);
  const [backPhoto, setBackPhoto] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);
  const update = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const choosePhoto = setPhoto => event => {
    const file = event.target.files?.[0] || null;
    if (file && (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setPhoto(null);
      setFileError('Ảnh phải là JPG hoặc PNG và có dung lượng không quá 5 MB.');
      event.target.value = '';
      return;
    }
    setFileError('');
    setPhoto(file);
  };
  const submit = async event => {
    event.preventDefault();
    if (loading) return;
    if (!frontPhoto || !backPhoto) {
      setError('Vui lòng tải lên ảnh mặt trước và mặt sau CCCD.');
      return;
    }
    setLoading(true);
    setError('');
    const controller = new AbortController();
    pending.current = controller;
    try {
      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => body.append(key, value));
      body.append('frontIdPhoto', frontPhoto);
      body.append('backIdPhoto', backPhoto);
      const result = await request('/landlord-requests', { method: 'POST', body, signal: controller.signal });
      if (!controller.signal.aborted) onSubmitted(result.application);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || 'Không thể gửi yêu cầu. Vui lòng thử lại.');
    } finally { if (!controller.signal.aborted) setLoading(false); }
  };

  return <form className="application-form" onSubmit={submit} aria-busy={loading}>
    <div className="field-group"><label htmlFor="contact-name" className="field-label">Họ và tên liên hệ</label>
      <input id="contact-name" className="select-input" value={form.contactName} onChange={update('contactName')} autoComplete="name" required minLength={2} maxLength={100} disabled={loading} /></div>
    <div className="field-group"><label htmlFor="citizen-id" className="field-label">Số CCCD</label>
      <input id="citizen-id" className="select-input" value={form.citizenId} onChange={update('citizenId')} inputMode="numeric" autoComplete="off" pattern="[0-9]{9,12}" required maxLength={12} disabled={loading} />
      <p className="field-hint">Nhập từ 9 đến 12 chữ số.</p></div>
    <div className="field-group"><label htmlFor="contact-phone" className="field-label">Số điện thoại liên hệ</label>
      <input id="contact-phone" type="tel" className="select-input" value={form.phone} onChange={update('phone')} autoComplete="tel" placeholder="0901 234 567" required maxLength={30} disabled={loading} />
      <p className="field-hint">Nhập số điện thoại có từ 9 đến 15 chữ số.</p></div>
    <div className="field-group"><label htmlFor="permanent-address" className="field-label">Địa chỉ thường trú</label>
      <textarea id="permanent-address" className="select-input" value={form.permanentAddress} onChange={update('permanentAddress')} autoComplete="street-address" rows={2} minLength={5} maxLength={255} required disabled={loading} /></div>
    <div className="field-group"><label htmlFor="front-id-photo" className="field-label">Ảnh CCCD mặt trước</label>
      <input id="front-id-photo" type="file" className="select-input" accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={choosePhoto(setFrontPhoto)} required disabled={loading} />
      {frontPhoto && <p className="field-hint">{frontPhoto.name}</p>}</div>
    <div className="field-group"><label htmlFor="back-id-photo" className="field-label">Ảnh CCCD mặt sau</label>
      <input id="back-id-photo" type="file" className="select-input" accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={choosePhoto(setBackPhoto)} required disabled={loading} />
      {backPhoto && <p className="field-hint">{backPhoto.name}</p>}</div>
    <div className="field-group"><label htmlFor="application-message" className="field-label">Thông tin bổ sung <span className="optional-label">(không bắt buộc)</span></label>
      <textarea id="application-message" className="select-input" value={form.message} onChange={update('message')} placeholder="Giới thiệu về phòng hoặc nhu cầu đăng tin của bạn" rows={4} maxLength={1000} disabled={loading} /></div>
    <p className="field-hint"><Icon name="info" size={16} />Ảnh JPG/PNG tối đa 5 MB. Thông tin và ảnh CCCD chỉ được cung cấp cho quản trị viên để xét duyệt.</p>
    {fileError && <div className="message error-message" role="alert">{fileError}</div>}
    {error && <div className="message error-message" role="alert">{error}</div>}
    <div className="form-actions"><Link className="secondary-link-button" to="/dashboard">Quay lại</Link>
      <button type="submit" className="primary-button" disabled={loading}>{loading ? 'Đang gửi...' : 'Gửi yêu cầu xét duyệt'}<Icon name="arrow" size={17} /></button></div>
  </form>;
}

export default function BecomeLandlordPage() {
  const { application, loading, error, store, reload } = useLandlordApplication();
  const pending = application?.status === 'pending';
  return <AppLayout><main className="application-page" aria-label="Đăng ký trở thành chủ trọ">
    <Link to="/dashboard" className="back-link">← Quay lại trang chủ</Link>
    <div className="section-heading"><h1>Trở thành chủ trọ</h1><p>Hoàn tất thông tin để gửi yêu cầu cấp quyền đăng tin cho thuê.</p></div>
    {loading ? <div className="content-card application-state"><p role="status">Đang tải thông tin...</p></div>
      : error ? <div className="content-card application-state"><p className="message error-message" role="alert">{error}</p><button className="secondary-button" type="button" onClick={reload}>Thử tải lại</button></div>
      : pending ? <section className="content-card application-state" aria-label="Yêu cầu đang chờ duyệt">
        <span className="empty-state-icon"><Icon name="shield" size={28} /></span><h2>Đã gửi yêu cầu, đang chờ duyệt</h2>
        <p>Quản trị viên sẽ kiểm tra thông tin của bạn. Trong thời gian chờ, vai trò tài khoản vẫn là <strong>Người thuê</strong>.</p>
        <dl className="application-details"><div><dt>Họ và tên</dt><dd>{application.contactName}</dd></div><div><dt>Số điện thoại</dt><dd>{application.phone}</dd></div>{application.message && <div><dt>Thông tin bổ sung</dt><dd>{application.message}</dd></div>}</dl>
        <div className="application-state-actions"><Link to="/dashboard#account-profile" className="secondary-link-button">Xem hồ sơ</Link><button type="button" className="primary-button" onClick={reload}><Icon name="refresh" size={17} />Kiểm tra kết quả</button></div>
      </section> : <section className="content-card">
        <div className="card-heading"><div><h2>Thông tin đăng ký chủ trọ</h2><p>Role chỉ thay đổi khi quản trị viên phê duyệt yêu cầu.</p></div><span className="card-heading-icon"><Icon name="building" size={24} /></span></div>
        {application?.status === 'rejected' && <div className="application-rejected message error-message" role="status"><strong>Yêu cầu trước bị từ chối.</strong><p>{application.rejectionReason}</p><span>Bạn có thể bổ sung thông tin và gửi lại.</span></div>}
        <ApplicationForm previous={application} onSubmitted={store} />
      </section>}
  </main></AppLayout>;
}
