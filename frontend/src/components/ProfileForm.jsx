import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { roleNames } from './AppLayout';
import { FormField } from './AuthLayout';
import { apiErrorMessage } from '../utils/apiErrorMessage';

// Same limits as the PATCH /auth/me schema in authProfileService.
function validate({ fullName, phone }) {
  const errors = {};
  const name = fullName.trim();
  if (name.length < 2 || name.length > 100) errors.fullName = 'Họ và tên phải có từ 2 đến 100 ký tự.';
  const value = phone.trim();
  const digits = value.replace(/\D/g, '').length;
  if (value && (!/^\+?[0-9 ()-]+$/.test(value) || digits < 7 || digits > 15)) {
    errors.phone = 'Số điện thoại chỉ gồm chữ số (được dùng dấu cách, +, -, ngoặc) và có 7 đến 15 chữ số.';
  }
  return errors;
}

// Same limits as the avatar upload middleware.
const AVATAR_RULE = 'Ảnh phải là JPG hoặc PNG, tối đa 2 MB.';

export function AvatarUpload() {
  const { uploadAvatar } = useAuth();
  const input = useRef(null);
  const [status, setStatus] = useState({ type: '', message: '' });
  const [saving, setSaving] = useState(false);

  const choose = async event => {
    const file = event.target.files[0];
    event.target.value = ''; // Picking the same file again must retry.
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setStatus({ type: 'error', message: AVATAR_RULE });
      return;
    }
    setStatus({ type: '', message: '' });
    setSaving(true);
    try {
      await uploadAvatar(file);
      setStatus({ type: 'success', message: 'Đã cập nhật ảnh đại diện.' });
    } catch (error) {
      setStatus({ type: 'error', message: apiErrorMessage(error, {
        VALIDATION_ERROR: AVATAR_RULE,
        AVATAR_UNAVAILABLE: 'Máy chủ chưa được cấu hình để lưu ảnh đại diện.',
        AVATAR_UPLOAD_FAILED: 'Không lưu được ảnh. Vui lòng thử lại.',
      }) });
    } finally { setSaving(false); }
  };

  return <div className="avatar-upload">
    <input ref={input} type="file" accept="image/jpeg,image/png" onChange={choose} hidden />
    <button type="button" className="secondary-button" disabled={saving} onClick={() => input.current.click()}>
      {saving ? 'Đang tải ảnh...' : 'Thay đổi ảnh'}
    </button>
    {status.message && <p className={`message${status.type === 'error' ? ' error-message' : ''}`}
      role={status.type === 'error' ? 'alert' : 'status'}>{status.message}</p>}
  </div>;
}

export default function ProfileForm() {
  const { user, updateProfile } = useAuth();
  const [form, setForm] = useState({ fullName: user.fullName, phone: user.phone });
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ type: '', message: '' });
  const [saving, setSaving] = useState(false);

  const update = key => event => {
    setForm({ ...form, [key]: event.target.value });
    setErrors({ ...errors, [key]: undefined });
    setStatus({ type: '', message: '' });
  };
  const cancel = () => {
    setForm({ fullName: user.fullName, phone: user.phone });
    setErrors({});
    setStatus({ type: '', message: '' });
  };
  const submit = async event => {
    event.preventDefault();
    if (saving) return;
    const found = validate(form);
    setErrors(found);
    setStatus({ type: '', message: '' });
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const saved = await updateProfile({ fullName: form.fullName.trim(), phone: form.phone.trim() });
      setForm({ fullName: saved.fullName, phone: saved.phone });
      setStatus({ type: 'success', message: 'Đã lưu thay đổi hồ sơ.' });
    } catch (error) {
      setStatus({ type: 'error', message: apiErrorMessage(error, {
        VALIDATION_ERROR: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
      }) });
    } finally { setSaving(false); }
  };
  const field = (id, key) => ({
    value: form[key], onChange: update(key), disabled: saving,
    'aria-invalid': !!errors[key], 'aria-describedby': errors[key] ? `${id}-error` : undefined,
  });
  const fieldError = (id, key) => errors[key] &&
    <p className="field-error" id={`${id}-error`} role="alert">{errors[key]}</p>;

  return <form className="profile-form" onSubmit={submit} noValidate aria-busy={saving}>
    <FormField id="profile-name" label="Họ và tên" icon="user" autoComplete="name" maxLength={100} {...field('profile-name', 'fullName')} />
    {fieldError('profile-name', 'fullName')}
    <div className="field-grid">
      <div>
        <FormField id="profile-email" label="Địa chỉ Email" icon="mail" type="email" value={user.email} readOnly />
        <p className="field-hint">Không thể thay đổi</p>
      </div>
      <div>
        <FormField id="profile-phone" label="Số điện thoại" icon="phone" type="tel" autoComplete="tel" maxLength={20}
          placeholder="0901 234 567" {...field('profile-phone', 'phone')} />
        {fieldError('profile-phone', 'phone')}
      </div>
    </div>
    <div>
      <FormField id="profile-role" label="Vai trò" icon="shield" value={roleNames[user.role]} readOnly />
      <p className="field-hint">Không thể thay đổi</p>
    </div>
    {status.message && <p className={`message${status.type === 'error' ? ' error-message' : ''}`}
      role={status.type === 'error' ? 'alert' : 'status'}>{status.message}</p>}
    <div className="form-actions">
      <button type="button" className="secondary-button" onClick={cancel} disabled={saving}>Hủy</button>
      <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
    </div>
  </form>;
}
