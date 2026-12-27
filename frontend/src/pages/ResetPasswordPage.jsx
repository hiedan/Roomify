import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/authApi';
import { useAuth } from '../context/AuthContext';
import AuthLayout, { FormField } from '../components/AuthLayout';
import Icon from '../components/Icon';
import { apiErrorMessage } from '../utils/apiErrorMessage';

const invalidLink = 'Liên kết đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc đã được sử dụng.';

export default function ResetPasswordPage() {
  const token = useSearchParams()[0].get('token') || '';
  const { user, request } = useAuth();
  const [form, setForm] = useState({ password: '', confirmation: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const update = key => event => { setForm({ ...form, [key]: event.target.value }); setError(''); };

  const submit = async event => {
    event.preventDefault();
    if (loading) return;
    // Same policy as authService.validatePassword.
    if ([...form.password].length < 8 || new TextEncoder().encode(form.password).length > 72) {
      setError('Mật khẩu phải có ít nhất 8 ký tự và không quá 72 byte.');
      return;
    }
    if (form.password !== form.confirmation) {
      setError('Mật khẩu xác nhận không khớp. Vui lòng nhập lại.');
      return;
    }
    setLoading(true);
    try {
      await apiRequest('/auth/reset-password', { method: 'POST', body: { token, newPassword: form.password } });
      setDone(true);
      // The reset revoked this browser's session too if it was the same account.
      if (user) request('/auth/me').catch(() => {});
    } catch (err) {
      // The password was checked above, so a validation error here can only be a malformed token.
      setError(apiErrorMessage(err, { INVALID_RESET_TOKEN: invalidLink, VALIDATION_ERROR: invalidLink }));
    } finally { setLoading(false); }
  };

  return <AuthLayout title="Đặt lại mật khẩu" subtitle="Nhập mật khẩu mới cho tài khoản của bạn.">
    {done ? <div className="message" role="status">Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới.</div>
      : !token ? <div className="message error-message" role="alert">{invalidLink}</div>
      : <form className="auth-form" onSubmit={submit} noValidate aria-busy={loading}>
        <FormField id="password" label="Mật khẩu mới" icon="lock" type="password" autoComplete="new-password"
          placeholder="Tối thiểu 8 ký tự" value={form.password} onChange={update('password')} disabled={loading} />
        <FormField id="confirmation" label="Xác nhận mật khẩu" icon="lock" type="password" autoComplete="new-password"
          placeholder="Nhập lại mật khẩu" value={form.confirmation} onChange={update('confirmation')} disabled={loading} />
        {error && <div className="message error-message" role="alert">{error}</div>}
        <button type="submit" className="primary-button" disabled={loading}>
          {loading ? 'Đang lưu...' : 'Đặt lại mật khẩu'}<Icon name="arrow" size={18} />
        </button>
      </form>}
    {!done && <p className="secondary-text"><Link to="/forgot-password">Yêu cầu liên kết mới</Link></p>}
    <p className="secondary-text"><Link to="/login">← Quay lại Đăng nhập</Link></p>
  </AuthLayout>;
}
