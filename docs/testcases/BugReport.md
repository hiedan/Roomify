# Roomify — Bug Report (UC-03, UC-05, UC-19)

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

Defects found while executing the test cases in this folder. Environment: see [README.md](README.md).

## Summary

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Bug ID | Title | Severity | Status | Test cases |
| --- | --- | --- | --- | --- |
| BUG-TV1-01 | Approving or rejecting a listing fails with "Route not found" | Critical | Fixed | UC19-01, 02, 05, 06, 09, 10 |
| BUG-TV1-02 | No notice for an already reviewed listing; approval dialog reappears | Major | Fixed | UC19-05 |
| BUG-TV1-03 | Network error during approval is shown in English | Minor | Fixed | UC19-10 |
| BUG-TV1-04 | Profile page has no avatar upload | Major | Fixed | UC05-10 |

---

## BUG-TV1-01: Approving or rejecting a listing fails with "Route not found"

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Bug ID** | BUG-TV1-01 |
| **Description** | The moderation page put the decision value (`approved` / `rejected`) into the URL, but the API routes are `/approve` and `/reject`. No listing could be approved or rejected from the UI (UC-19 and UC-20). |
| **Steps to reproduce** | 1. Log in as an Admin and open `/admin/moderation`.<br>2. Open a pending listing and click "Duyệt tin đăng".<br>3. Click "Xác nhận duyệt". |
| **Expected result** | The listing is approved and a success message is shown. |
| **Actual result** | The dialog shows "Route not found" and the listing stays `pending`. |
| **Severity** | Critical |
| **Status** | Fixed in `frontend/src/pages/AdminModerationPage.jsx`; all UC-19 cases passed on retest. |

## BUG-TV1-02: No notice for an already reviewed listing; approval dialog reappears

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Bug ID** | BUG-TV1-02 |
| **Description** | When another admin had already reviewed the listing, the page cleared the selection but kept the dialog state, so the error was never shown (UC-19 alternative flow 5a). |
| **Steps to reproduce** | 1. Admin A opens a pending listing and clicks "Duyệt tin đăng".<br>2. Admin B rejects the same listing.<br>3. Admin A clicks "Xác nhận duyệt".<br>4. Admin A opens another pending listing. |
| **Expected result** | A notice says the listing was already reviewed, the queue refreshes, and no dialog remains. |
| **Actual result** | The dialog closed with no notification. Opening another listing popped up the approval dialog by itself. |
| **Severity** | Major |
| **Status** | Fixed; TC-UC19-05 passed on retest. |

## BUG-TV1-03: Network error during approval is shown in English

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Bug ID** | BUG-TV1-03 |
| **Description** | The Vietnamese UI showed the raw client error text. |
| **Steps to reproduce** | 1. Open a pending listing and click "Duyệt tin đăng".<br>2. Cut the connection to the API.<br>3. Click "Xác nhận duyệt". |
| **Expected result** | A Vietnamese connection error is shown. |
| **Actual result** | "Cannot reach the server. Please retry." |
| **Severity** | Minor |
| **Status** | Fixed; TC-UC19-10 passed on retest. |

## BUG-TV1-04: Profile page has no avatar upload

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Bug ID** | BUG-TV1-04 |
| **Description** | The UC-05 specification and prototype include changing the avatar (JPG/PNG, up to 2 MB). The backend has no upload endpoint and no column to store an avatar, so the UI shows initials only. |
| **Steps to reproduce** | 1. Log in.<br>2. Open the profile page. |
| **Expected result** | A "Thay đổi ảnh" control uploads a new avatar. |
| **Actual result** | There is no upload control. |
| **Severity** | Major |
| **Status** | Fixed (Supabase Storage, `POST /api/v1/auth/me/avatar`, column `users.avatar_url`); TC-UC05-10 passed on retest with a stubbed Storage. A real upload has not been tested. |
