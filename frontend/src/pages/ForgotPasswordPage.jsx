import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/authApi';
import AuthLayout, { FormField } from '../components/AuthLayout';
import Icon from '../components/Icon';
import { apiErrorMessage } from '../utils/apiErrorMessage';

const messages = {
  ACCOUNT_NOT_FOUND: 'Không tìm thấy tài khoản nào đăng ký với email này.',
  VALIDATION_ERROR: 'Email không hợp lệ.',
  RESET_REQUEST_RATE_LIMITED: 'Bạn vừa yêu cầu liên kết. Vui lòng đợi 1 phút rồi thử lại.',
  EMAIL_CONFIG_ERROR: 'Hệ thống chưa gửi được email. Vui lòng thử lại sau.',
  EMAIL_DELIVERY_FAILED: 'Hệ thống chưa gửi được email. Vui lòng thử lại sau.',
};

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async event => {
    event.preventDefault();
    if (loading) return;
    const value = email.trim().toLowerCase();
    setSentTo('');
    // Accounts are Gmail-only (see registration), so reject other addresses before calling the API.
    if (!/^[^\s@]+@gmail\.com$/.test(value)) {
      setError(value ? 'Email không hợp lệ. Vui lòng nhập địa chỉ dạng ban@gmail.com.' : 'Vui lòng nhập email.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await apiRequest('/auth/forgot-password', { method: 'POST', body: { email: value } });
      setSentTo(value);
    } catch (err) { setError(apiErrorMessage(err, messages)); }
    finally { setLoading(false); }
  };

  return <AuthLayout title="Quên mật khẩu?" subtitle="Nhập email của bạn, chúng tôi sẽ gửi liên kết để đặt lại mật khẩu.">
    <form className="auth-form" onSubmit={submit} noValidate aria-busy={loading}>
      <FormField id="email" label="Địa chỉ Email" icon="mail" type="email" autoComplete="email" placeholder="ban@gmail.com"
        value={email} onChange={event => { setEmail(event.target.value); setError(''); }} disabled={loading}
        aria-invalid={!!error} aria-describedby={error ? 'forgot-error' : undefined} />
      {error && <div id="forgot-error" className="message error-message" role="alert">{error}</div>}
      {sentTo && <div className="message" role="status">Đã gửi liên kết đặt lại mật khẩu đến {sentTo}. Liên kết có hiệu lực trong 15 phút.</div>}
      <button type="submit" className="primary-button" disabled={loading}>
        {loading ? 'Đang gửi...' : 'Gửi liên kết xác nhận'}<Icon name="arrow" size={18} />
      </button>
    </form>
    <p className="secondary-text"><Link to="/login">← Quay lại Đăng nhập</Link></p>
  </AuthLayout>;
}
