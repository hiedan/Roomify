// Executes docs/testcases (UC-03, UC-05, UC-19) through the real UI against Roomify-Test.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import net from 'node:net';

const require = createRequire(import.meta.url);
const db = require('./testDatabase.cjs');
const listings = require('../../backend/src/services/listingService');
const moderation = require('../../backend/src/services/adminListingModerationService');
const { validListingInput } = require('../../backend/tests/fixtures/listingFixtures');

const NEW_PASSWORD = 'ResetSyntheticFixture!456';
const OUTAGE_LAT = 10.999999; // see e2e/server.cjs
const mails = [];
let sink;

// Minimal SMTP server: keeps reset mails in memory instead of delivering them.
// Started on first use so the other groups can run in parallel workers; UC-03 needs one worker.
async function startSink() {
  if (sink) return;
  sink = net.createServer(socket => {
    let buffer = '';
    let data = null;
    let to = '';
    socket.on('error', () => {});
    socket.write('220 sink\r\n');
    socket.on('data', chunk => {
      buffer += chunk.toString('utf8');
      let end;
      while ((end = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data !== null) {
          if (line !== '.') { data += `${line}\n`; continue; }
          mails.push({ to, body: data.replace(/=\n/g, '').replace(/=3D/g, '=') });
          data = null;
          socket.write('250 OK\r\n');
        } else if (/^EHLO/i.test(line)) socket.write('250-sink\r\n250 AUTH PLAIN\r\n');
        else if (/^AUTH/i.test(line)) socket.write('235 OK\r\n');
        else if (/^RCPT TO:/i.test(line)) { to = line.match(/<(.*)>/)[1]; socket.write('250 OK\r\n'); }
        else if (/^DATA/i.test(line)) { data = ''; socket.write('354 Send\r\n'); }
        else if (/^QUIT/i.test(line)) socket.end('221 Bye\r\n');
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise((resolve, reject) => sink.once('error', reject).listen(4325, '127.0.0.1', resolve));
}

test.afterEach(async () => { await db.cleanup(); });
test.afterAll(async () => { sink?.close(); await db.pool.end(); });

async function login(page, user, password = user.password) {
  await page.goto('/login');
  await page.getByLabel(/^(Địa chỉ )?Email$/).fill(user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}
async function signedIn(page, user, password) {
  await login(page, user, password);
  await expect(page.getByRole('main', { name: 'Thông tin tài khoản' })).toBeVisible();
}
async function accountWithRole(role) {
  const user = await db.account();
  await db.query('UPDATE users SET role = $1 WHERE id = $2', [role, user.id]);
  return user;
}
const row = async (sql, ...params) => (await db.query(sql, params)).rows[0];

// ---------- UC-03 ----------
async function requestLink(page, email) {
  await startSink();
  await page.goto('/forgot-password');
  await page.getByLabel('Địa chỉ Email').fill(email);
  await page.getByRole('button', { name: 'Gửi liên kết xác nhận' }).click();
}
async function resetLink(page, user) {
  const before = mails.length;
  await requestLink(page, user.email);
  await expect(page.getByRole('status')).toContainText(user.email);
  await expect.poll(() => mails.length).toBe(before + 1);
  return mails.at(-1).body.match(/reset-password\?token=[\w-]+/)[0];
}
async function submitPassword(page, password, confirmation = password) {
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(password);
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(confirmation);
  await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
}
const passwordHash = async user => (await row('SELECT password_hash FROM users WHERE id = $1', user.id)).password_hash;

test('TC-UC03-01 send reset link to a registered email', async ({ page }) => {
  await startSink();
  const user = await db.account();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click();
  await page.getByLabel('Địa chỉ Email').fill(user.email);
  await page.getByRole('button', { name: 'Gửi liên kết xác nhận' }).click();
  await expect(page.getByRole('status')).toContainText('Đã gửi liên kết');
  await expect.poll(() => mails.filter(mail => mail.to === user.email).length).toBe(1);
  expect(mails.at(-1).body).toContain('/reset-password?token=');
});

test('TC-UC03-02 unregistered email', async ({ page }) => {
  const before = mails.length;
  await requestLink(page, `nobody-${randomUUID()}@gmail.com`);
  await expect(page.getByRole('alert')).toContainText('Không tìm thấy tài khoản');
  expect(mails.length).toBe(before);
});

for (const [id, name, value, message] of [
  ['TC-UC03-03', 'invalid email format', 'tester.gmail.com', 'Email không hợp lệ'],
  ['TC-UC03-04', 'empty email', '', 'Vui lòng nhập email'],
]) {
  test(`${id} ${name}`, async ({ page }) => {
    let calls = 0;
    page.on('request', request => { if (request.url().endsWith('/auth/forgot-password')) calls += 1; });
    await requestLink(page, value);
    await expect(page.getByRole('alert')).toContainText(message);
    expect(calls).toBe(0);
  });
}

test('TC-UC03-05 email with capitals and surrounding spaces', async ({ page }) => {
  const user = await db.account();
  await requestLink(page, `  ${user.email.toUpperCase()}  `);
  await expect(page.getByRole('status')).toContainText(user.email);
  await expect.poll(() => mails.filter(mail => mail.to === user.email).length).toBe(1);
});

test('TC-UC03-06 set a new password and log in with it', async ({ page }) => {
  const user = await db.account();
  await page.goto(`/${await resetLink(page, user)}`);
  await submitPassword(page, NEW_PASSWORD);
  await expect(page.getByRole('status')).toContainText('Đã đặt lại mật khẩu');
  await signedIn(page, user, NEW_PASSWORD);
});

test('TC-UC03-07 old password is rejected after reset', async ({ page }) => {
  const user = await db.account();
  await page.goto(`/${await resetLink(page, user)}`);
  await submitPassword(page, NEW_PASSWORD);
  await expect(page.getByRole('status')).toContainText('Đã đặt lại mật khẩu');
  await login(page, user);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('TC-UC03-08 expired reset link', async ({ page }) => {
  const user = await db.account();
  const link = await resetLink(page, user);
  await db.query("UPDATE password_reset_tokens SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 minute' WHERE user_id = $1", [user.id]);
  const before = await passwordHash(user);
  await page.goto(`/${link}`);
  await submitPassword(page, NEW_PASSWORD);
  await expect(page.getByRole('alert')).toContainText('hết hạn');
  expect(await passwordHash(user)).toBe(before);
});

test('TC-UC03-09 reuse a used reset link', async ({ page }) => {
  const user = await db.account();
  const link = await resetLink(page, user);
  await page.goto(`/${link}`);
  await submitPassword(page, NEW_PASSWORD);
  await expect(page.getByRole('status')).toContainText('Đã đặt lại mật khẩu');
  const after = await passwordHash(user);
  await page.goto(`/${link}`);
  await submitPassword(page, 'AnotherSynthetic!789');
  await expect(page.getByRole('alert')).toContainText('đã được sử dụng');
  expect(await passwordHash(user)).toBe(after);
});

test('TC-UC03-10 new password too short or confirmation mismatch', async ({ page }) => {
  const user = await db.account();
  const link = await resetLink(page, user);
  const before = await passwordHash(user);
  await page.goto(`/${link}`);
  await submitPassword(page, 'short');
  await expect(page.getByRole('alert')).toContainText('ít nhất 8 ký tự');
  await submitPassword(page, NEW_PASSWORD, `${NEW_PASSWORD}x`);
  await expect(page.getByRole('alert')).toContainText('không khớp');
  expect(await passwordHash(user)).toBe(before);
});

// ---------- UC-05 ----------
const profileRow = user => row('SELECT full_name, phone, role, email FROM users WHERE id = $1', user.id);
const save = page => page.getByRole('button', { name: 'Lưu thay đổi' }).click();
async function openProfile(page, role) {
  const user = role ? await accountWithRole(role) : await db.account();
  await signedIn(page, user);
  return user;
}

test('TC-UC05-01 view profile information', async ({ page }) => {
  const user = await openProfile(page);
  await expect(page.locator('#profile-name')).toHaveValue('Browser Synthetic User');
  await expect(page.locator('#profile-email')).toHaveValue(user.email);
  await expect(page.locator('#profile-phone')).toHaveValue('');
  await expect(page.locator('#profile-role')).toHaveValue('Người thuê');
});

test('TC-UC05-02 update full name', async ({ page }) => {
  const user = await openProfile(page);
  await page.locator('#profile-name').fill('Nguyen Van B');
  await save(page);
  await expect(page.getByRole('status')).toContainText('Đã lưu');
  await expect(page.getByRole('heading', { name: 'Xin chào, Nguyen Van B' })).toBeVisible();
  await page.reload();
  await expect(page.locator('#profile-name')).toHaveValue('Nguyen Van B');
  expect((await profileRow(user)).full_name).toBe('Nguyen Van B');
});

test('TC-UC05-03 update phone number', async ({ page }) => {
  const user = await openProfile(page);
  await page.locator('#profile-phone').fill('0901 234 567');
  await save(page);
  await expect(page.getByRole('status')).toContainText('Đã lưu');
  await page.reload();
  await expect(page.locator('#profile-phone')).toHaveValue('0901 234 567');
  expect((await profileRow(user)).phone).toBe('0901 234 567');
});

for (const [id, name, field, value, message] of [
  ['TC-UC05-04', 'empty full name', '#profile-name', '', '2 đến 100'],
  ['TC-UC05-05', 'full name of one character', '#profile-name', 'A', '2 đến 100'],
  ['TC-UC05-06', 'phone number containing letters', '#profile-phone', '09abc12345', '7 đến 15'],
  ['TC-UC05-07', 'phone number with six digits', '#profile-phone', '123456', '7 đến 15'],
]) {
  test(`${id} ${name}`, async ({ page }) => {
    const user = await openProfile(page);
    const before = await profileRow(user);
    await page.locator(field).fill(value);
    await save(page);
    await expect(page.locator(`${field}-error`)).toContainText(message);
    expect(await profileRow(user)).toEqual(before);
  });
}

test('TC-UC05-08 cancel discards unsaved changes', async ({ page }) => {
  const user = await openProfile(page);
  await page.locator('#profile-name').fill('Unsaved Name');
  await page.locator('#profile-phone').fill('0909 999 999');
  await page.getByRole('button', { name: 'Hủy' }).click();
  await expect(page.locator('#profile-name')).toHaveValue('Browser Synthetic User');
  await expect(page.locator('#profile-phone')).toHaveValue('');
  expect((await profileRow(user)).full_name).toBe('Browser Synthetic User');
});

test('TC-UC05-09 email and role are read-only', async ({ page }) => {
  const user = await openProfile(page);
  await expect(page.locator('#profile-email')).not.toBeEditable();
  await expect(page.locator('#profile-role')).not.toBeEditable();
  const token = await page.evaluate(() => sessionStorage.getItem('roomify-auth-token'));
  const response = await page.request.patch('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${token}` }, data: { role: 'admin' },
  });
  expect(response.status()).toBe(400);
  expect((await profileRow(user)).role).toBe('tenant');
});

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg==', 'base64');

test('TC-UC05-10 upload a new avatar image', async ({ page }) => {
  // Storage itself is stubbed in e2e/server.cjs, so the public URL is answered here.
  await page.route('**/storage/v1/object/public/avatars/**', route => route.fulfill({ contentType: 'image/png', body: PIXEL }));
  const user = await openProfile(page);
  await page.locator('#account-profile input[type="file"]').setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(
    (await page.evaluate(() => document.createElement('canvas').toDataURL('image/jpeg'))).split(',')[1], 'base64') });
  await expect(page.getByRole('status').filter({ hasText: 'ảnh đại diện' })).toBeVisible();
  const image = page.locator('#account-profile .avatar img');
  await expect(image).toHaveAttribute('src', /\/avatars\/[0-9a-f]{64}\?v=/);
  await page.reload();
  await expect(image).toBeVisible();
  expect((await row('SELECT avatar_url FROM users WHERE id = $1', user.id)).avatar_url).toContain('/avatars/');
});

// ---------- UC-19 ----------
async function pendingListing(extra = {}) {
  const owner = await accountWithRole('landlord');
  const title = `TC Room ${randomUUID().slice(0, 8)}`;
  const listing = await listings.createListing(String(owner.id), { ...validListingInput, ...extra, title });
  return { owner, id: listing.id, title };
}
const listingRow = id => row('SELECT status, reviewed_by, reviewed_at, nearby_sync_status FROM listings WHERE id = $1', id);
async function openListing(page, listing) {
  await page.locator('article').filter({ hasText: listing.title }).getByRole('button').click();
  await expect(page.getByRole('heading', { name: listing.title, level: 2 })).toBeVisible();
}
async function inspect(page, extra) {
  const listing = await pendingListing(extra);
  const admin = await accountWithRole('admin');
  await signedIn(page, admin);
  await page.goto('/admin/moderation');
  await openListing(page, listing);
  return { listing, admin };
}
const openApproval = page => page.getByRole('button', { name: 'Duyệt tin đăng', exact: true }).last().click();
const confirm = page => page.getByRole('button', { name: 'Xác nhận duyệt' });
const published = page => expect(page.locator('.moderation-message[role="status"]')).toContainText('Đã duyệt tin', { timeout: 60000 });

test('TC-UC19-01 approve a pending listing', async ({ page }) => {
  const { listing, admin } = await inspect(page);
  await openApproval(page);
  await expect(page.getByRole('dialog')).toContainText(listing.title);
  await expect(page.getByRole('dialog')).toContainText('Bách Hóa Xanh');
  await confirm(page).click();
  await published(page);
  const stored = await listingRow(listing.id);
  expect(stored.status).toBe('approved');
  expect(String(stored.reviewed_by)).toBe(String(admin.id));
  expect(stored.reviewed_at).not.toBeNull();
  await page.getByLabel('Trạng thái').selectOption('pending');
  await expect(page.getByText('Đang tải tin đăng...')).toHaveCount(0);
  await expect(page.locator('article').filter({ hasText: listing.title })).toHaveCount(0);
});

test('TC-UC19-02 approved listing becomes publicly visible', async ({ page, browser }) => {
  const { listing } = await inspect(page);
  await openApproval(page);
  await confirm(page).click();
  await published(page);
  const guest = await browser.newPage();
  try {
    await guest.goto('/search');
    await expect(guest.getByText(listing.title).first()).toBeVisible();
    await guest.goto(`/listings/${listing.id}`);
    await expect(guest.getByRole('heading', { name: listing.title })).toBeVisible();
  } finally { await guest.close(); }
});

test('TC-UC19-03 pending listing is hidden from the public', async ({ page }) => {
  const listing = await pendingListing();
  await page.goto('/search');
  await expect(page.getByRole('heading').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(listing.title)).toHaveCount(0);
  const response = await page.request.get(`/api/v1/listings/${listing.id}`);
  expect(response.status()).toBe(404);
});

test('TC-UC19-04 cancel the approval dialog', async ({ page }) => {
  const { listing } = await inspect(page);
  let calls = 0;
  page.on('request', request => { if (request.url().endsWith('/approve')) calls += 1; });
  await openApproval(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: listing.title, level: 2 })).toBeVisible();
  expect(calls).toBe(0);
  expect((await listingRow(listing.id)).status).toBe('pending');
});

test('TC-UC19-05 listing already moderated by another admin', async ({ page }) => {
  const second = await pendingListing();
  const { listing } = await inspect(page);
  const other = await accountWithRole('admin');
  await openApproval(page);
  await moderation.rejectListing(String(other.id), listing.id, {
    categories: ['duplicate_spam'], feedback: 'Rejected first by another administrator.',
  });
  await confirm(page).click();
  await expect(page.locator('article').filter({ hasText: listing.title })).toHaveCount(0);
  const notice = await page.getByRole('alert').allInnerTexts();
  await openListing(page, second);
  const reopened = await page.getByRole('dialog').count();
  expect(notice.join(' ')).toContain('đã được quản trị viên khác xử lý');
  expect(reopened).toBe(0);
  expect((await listingRow(listing.id)).status).toBe('rejected');
});

test('TC-UC19-06 nearby place retrieval fails', async ({ page }) => {
  const { listing } = await inspect(page, { lat: OUTAGE_LAT });
  await openApproval(page);
  await confirm(page).click();
  await published(page);
  await expect(page.getByRole('button', { name: 'Đồng bộ lại' })).toBeVisible();
  const stored = await listingRow(listing.id);
  expect(stored.status).toBe('approved');
  expect(stored.nearby_sync_status).toBe('pending_sync');
});

test('TC-UC19-07 non-admin cannot approve', async ({ page }) => {
  const listing = await pendingListing();
  await signedIn(page, listing.owner);
  await page.goto('/admin/moderation');
  await expect(page).toHaveURL(/\/dashboard$/);
  const token = await page.evaluate(() => sessionStorage.getItem('roomify-auth-token'));
  const response = await page.request.post(`/api/v1/admin/listings/${listing.id}/approve`, {
    headers: { Authorization: `Bearer ${token}` }, data: {},
  });
  expect(response.status()).toBe(403);
  expect((await listingRow(listing.id)).status).toBe('pending');
});

test('TC-UC19-08 guest cannot approve', async ({ page }) => {
  const listing = await pendingListing();
  await page.goto('/admin/moderation');
  await expect(page).toHaveURL(/\/login$/);
  const response = await page.request.post(`/api/v1/admin/listings/${listing.id}/approve`, { data: {} });
  expect(response.status()).toBe(401);
  expect((await listingRow(listing.id)).status).toBe('pending');
});

test('TC-UC19-09 double click on confirm', async ({ page }) => {
  const { listing } = await inspect(page);
  let calls = 0;
  page.on('request', request => { if (request.url().endsWith('/approve')) calls += 1; });
  await openApproval(page);
  await confirm(page).dblclick();
  await published(page);
  expect(calls).toBe(1);
  expect((await listingRow(listing.id)).status).toBe('approved');
});

test('TC-UC19-10 network failure during approval', async ({ page }) => {
  const { listing } = await inspect(page);
  await page.route('**/admin/listings/*/approve', route => route.abort());
  await openApproval(page);
  await confirm(page).click();
  const alert = page.getByRole('dialog').getByRole('alert');
  await expect(alert).toBeVisible();
  expect((await listingRow(listing.id)).status).toBe('pending');
  await expect(alert).toContainText('Không thể kết nối máy chủ');
});

// Not one of the 30 documented cases: UC-20 shares the decision call fixed for UC-19.
test('UC20-smoke reject a pending listing with a reason', async ({ page }) => {
  const { listing } = await inspect(page);
  // UC-18 step 3: the queue shows the listing ID.
  await expect(page.locator('article').filter({ hasText: listing.title })).toContainText(`#${listing.id}`);
  await page.getByRole('button', { name: 'Từ chối tin đăng', exact: true }).click();
  // UC-20 4a: no reason gives an error on the feedback field and keeps the listing pending.
  await page.getByRole('button', { name: 'Xác nhận từ chối' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Cần nhập lý do từ chối');
  await expect(page.getByLabel('Phản hồi chi tiết cho chủ trọ')).toHaveAttribute('aria-invalid', 'true');
  expect((await listingRow(listing.id)).status).toBe('pending');
  await page.getByLabel('Tin trùng lặp hoặc spam').check();
  await page.getByLabel('Phản hồi chi tiết cho chủ trọ').fill('This listing duplicates another one.');
  await page.getByRole('button', { name: 'Xác nhận từ chối' }).click();
  await expect(page.locator('.moderation-message[role="status"]')).toContainText('Đã từ chối');
  expect((await listingRow(listing.id)).status).toBe('rejected');
});

// UC-22: closing the account table's dialog blanked the whole page.
test('UC22-smoke account dialogs keep the page on screen', async ({ page }) => {
  const admin = await accountWithRole('admin');
  const target = await accountWithRole('landlord');
  await signedIn(page, admin);
  await page.goto('/admin');
  await page.getByLabel('Tìm tài khoản', { exact: true }).fill(target.email);
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  const entry = page.locator('tbody tr').filter({ hasText: target.email });
  const dialog = page.getByRole('dialog');
  const heading = page.getByRole('heading', { name: 'Quản lý người dùng' });
  const stored = () => row('SELECT role, is_active FROM users WHERE id = $1', target.id);

  await entry.getByRole('button', { name: 'Khóa', exact: true }).click();
  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(heading).toBeVisible();

  await entry.getByRole('button', { name: 'Khóa', exact: true }).click();
  await page.getByLabel('Lý do khóa tài khoản').fill('Test lock reason');
  await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(entry.getByRole('button', { name: 'Mở khóa' })).toBeVisible();
  expect((await stored()).is_active).toBe(false);

  await entry.getByRole('button', { name: 'Mở khóa' }).click();
  await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(entry.getByRole('button', { name: 'Khóa', exact: true })).toBeVisible();

  await entry.getByRole('combobox').selectOption('tenant');
  await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.getByText(`Tài khoản #${target.id} đã được cập nhật thành công.`)).toBeVisible();
  await expect(heading).toBeVisible();
  expect((await stored()).role).toBe('tenant');
});

test('UC03-smoke a reset signs out sessions opened before it', async ({ page, browser }) => {
  const user = await db.account();
  const other = await browser.newPage();
  await signedIn(other, user);
  const link = await resetLink(page, user);
  await signedIn(page, user);
  await page.goto(`/${link}`);
  await submitPassword(page, NEW_PASSWORD);
  await expect(page.getByRole('status')).toContainText('Đã đặt lại mật khẩu');
  await page.getByRole('link', { name: '← Quay lại Đăng nhập' }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
  await other.reload();
  await expect(other.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
  await other.close();
});

test('UC22-smoke emptying the last page goes back a page', async ({ page }) => {
  const admin = await accountWithRole('admin');
  const name = `Trang ${randomUUID()}`;
  for (let i = 0; i < 11; i += 1) {
    const user = await db.account();
    await db.query('UPDATE users SET full_name = $1, is_active = false WHERE id = $2', [name, user.id]);
  }
  await signedIn(page, admin);
  await page.goto('/admin');
  await page.getByLabel('Tìm tài khoản', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await page.locator('#account-status-filter').selectOption('locked');
  const pager = page.getByRole('navigation', { name: 'Phân trang tài khoản' });
  await pager.getByRole('button', { name: 'Tiếp theo' }).click();
  await expect(pager).toContainText('Trang 2 / 2');
  await page.locator('tbody tr').getByRole('button', { name: 'Mở khóa' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(pager).toContainText('Trang 1 / 1');
  await expect(page.locator('tbody tr')).toHaveCount(10);
});
