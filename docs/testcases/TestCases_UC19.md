# Roomify — Test Cases for UC-19: Approve Listing

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

Environment, method and summary: [README.md](README.md). Defects: [BugReport.md](BugReport.md).

---

## TC-UC19-01: Approve a pending listing

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-01 |
| **Test case name** | Approve a pending listing |
| **Description** | Verify the basic flow. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - A pending listing; an Admin account |
| **Expected result** | - A dialog shows the listing title and the nearby-places note<br>- A success message is shown and the listing leaves the pending queue<br>- Status becomes `approved` with reviewer and time recorded |
| **Test steps** | 1. Log in as an Admin and open "Duyệt tin đăng" (`/admin/moderation`).<br>2. Click "Kiểm tra" on the pending listing.<br>3. Click "Duyệt tin đăng".<br>4. Click "Xác nhận duyệt". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** (first run: Fail; retested after the fix) |
| **Actual result** | Message "Đã duyệt tin và đồng bộ 6 địa điểm gần." Status `approved` with reviewer and time; nearby status `synced`; removed from the pending queue. |
| **Bug ID** | BUG-TV1-01 |

---

## TC-UC19-02: Approved listing becomes public

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-02 |
| **Test case name** | Approved listing becomes public |
| **Description** | Verify the success postcondition. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - A pending listing; an Admin account |
| **Expected result** | - A guest finds the listing on `/search` and can open its detail page |
| **Test steps** | 1. Approve the listing as in TC-UC19-01.<br>2. As a guest, open `/search` and then the listing detail. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** (first run: Fail; retested after the fix) |
| **Actual result** | The guest saw the listing on `/search` and opened its detail page. |
| **Bug ID** | BUG-TV1-01 |

---

## TC-UC19-03: Pending listing is hidden from the public

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-03 |
| **Test case name** | Pending listing is hidden from the public |
| **Description** | Verify that only approved listings are published. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - A pending listing |
| **Expected result** | - The listing is not on `/search`<br>- The public detail API returns 404 |
| **Test steps** | 1. As a guest, open `/search`.<br>2. Request `GET /api/v1/listings/{id}`. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | The title was not on `/search`; the detail API returned 404. |
| **Bug ID** | — |

---

## TC-UC19-04: Cancel the approval dialog

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-04 |
| **Test case name** | Cancel the approval dialog |
| **Description** | Verify alternative flow 3a. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - A pending listing; an Admin account |
| **Expected result** | - The dialog closes without sending a request<br>- The listing stays `pending` and open |
| **Test steps** | 1. Log in as an Admin and open "Duyệt tin đăng" (`/admin/moderation`).<br>2. Click "Kiểm tra" on the pending listing.<br>3. Click "Duyệt tin đăng".<br>4. Click "Hủy". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | The dialog closed, no approval request was sent, and the listing stayed `pending`. |
| **Bug ID** | — |

---

## TC-UC19-05: Listing already moderated by another admin

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-05 |
| **Test case name** | Listing already moderated by another admin |
| **Description** | Verify alternative flow 5a. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - Two Admin accounts<br>- Two pending listings |
| **Expected result** | - Admin A is told that the listing was already reviewed<br>- The queue refreshes and no dialog stays behind<br>- The decision of Admin B is kept |
| **Test steps** | 1. Log in as an Admin and open "Duyệt tin đăng" (`/admin/moderation`). (Admin A)<br>2. Click "Kiểm tra" on the pending listing.<br>3. Click "Duyệt tin đăng".<br>4. Admin B rejects the same listing.<br>5. Admin A clicks "Xác nhận duyệt".<br>6. Admin A opens another listing. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** (first run: Fail; retested after the fix) |
| **Actual result** | Notification "Tin này đã được quản trị viên khác xử lý. Hàng chờ đã được tải lại." No dialog appeared on the next listing; the listing stayed `rejected`. |
| **Bug ID** | BUG-TV1-01, BUG-TV1-02 |

---

## TC-UC19-06: Nearby information retrieval fails

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-06 |
| **Test case name** | Nearby information retrieval fails |
| **Description** | Verify alternative flow 4a. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - A pending listing at latitude `10.999999`, for which the test server simulates an OpenStreetMap outage |
| **Expected result** | - The listing is still approved<br>- A warning is shown, nearby status is pending sync and "Đồng bộ lại" is available |
| **Test steps** | 1. Log in as an Admin and open "Duyệt tin đăng" (`/admin/moderation`).<br>2. Click "Kiểm tra" on the pending listing.<br>3. Click "Duyệt tin đăng".<br>4. Click "Xác nhận duyệt". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** (first run: Fail; retested after the fix) |
| **Actual result** | Message "Đã duyệt tin. Dữ liệu địa điểm gần đang chờ đồng bộ lại." Status `approved`, nearby status `pending_sync`, "Đồng bộ lại" shown. |
| **Bug ID** | BUG-TV1-01 |

---

## TC-UC19-07: A non-admin cannot approve

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-07 |
| **Test case name** | A non-admin cannot approve |
| **Description** | Verify role-based access control. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - A Landlord account<br>- Their pending listing |
| **Expected result** | - The moderation page redirects to the dashboard<br>- The approve API returns 403 and the listing stays `pending` |
| **Test steps** | 1. Log in as the Landlord.<br>2. Open `/admin/moderation`.<br>3. Call `POST /api/v1/admin/listings/{id}/approve` with the session token. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Redirected to `/dashboard`; the API returned 403; the listing stayed `pending`. |
| **Bug ID** | — |

---

## TC-UC19-08: A guest cannot approve

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-08 |
| **Test case name** | A guest cannot approve |
| **Description** | Verify that authentication is required. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - No session<br>- A pending listing |
| **Expected result** | - The moderation page redirects to Login<br>- The approve API returns 401 |
| **Test steps** | 1. Without logging in, open `/admin/moderation`.<br>2. Call the approve API without a token. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Redirected to `/login`; the API returned 401; the listing stayed `pending`. |
| **Bug ID** | — |

---

## TC-UC19-09: Double click on the confirm button

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-09 |
| **Test case name** | Double click on the confirm button |
| **Description** | Verify that one listing is approved only once. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - A pending listing; an Admin account |
| **Expected result** | - Exactly one approval request is sent<br>- The listing is approved |
| **Test steps** | 1. Log in as an Admin and open "Duyệt tin đăng" (`/admin/moderation`).<br>2. Click "Kiểm tra" on the pending listing.<br>3. Click "Duyệt tin đăng".<br>4. Double-click "Xác nhận duyệt". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** (first run: Fail; retested after the fix) |
| **Actual result** | One approval request was sent and the listing was approved. |
| **Bug ID** | BUG-TV1-01 |

---

## TC-UC19-10: Network failure during approval

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC19-10 |
| **Test case name** | Network failure during approval |
| **Description** | Verify API error handling. |
| **Related use case** | UC-19: Approve Listing |
| **Input data** | - A pending listing; an Admin account<br>- The approve request is aborted in the browser |
| **Expected result** | - A Vietnamese connection error is shown in the dialog<br>- The listing stays `pending` |
| **Test steps** | 1. Log in as an Admin and open "Duyệt tin đăng" (`/admin/moderation`).<br>2. Click "Kiểm tra" on the pending listing.<br>3. Click "Duyệt tin đăng".<br>4. Block the approve request.<br>5. Click "Xác nhận duyệt". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** (first run: Fail; retested after the fix) |
| **Actual result** | The dialog stayed open with "Không thể kết nối máy chủ. Vui lòng thử lại." and the listing stayed `pending`. |
| **Bug ID** | BUG-TV1-01, BUG-TV1-03 |
