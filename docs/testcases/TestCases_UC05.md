# Roomify — Test Cases for UC-05: Manage Profile

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

Environment, method and summary: [README.md](README.md). Defects: [BugReport.md](BugReport.md).

---

## TC-UC05-01: View profile information

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-01 |
| **Test case name** | View profile information |
| **Description** | Verify that the profile page shows the current account. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - A new Tenant account without a phone number |
| **Expected result** | - Avatar, full name, email, phone and role are displayed correctly |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân"). |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | The form showed the initials avatar, full name, email, an empty phone field and role "Người thuê". |
| **Bug ID** | — |

---

## TC-UC05-02: Update full name

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-02 |
| **Test case name** | Update full name |
| **Description** | Verify the basic flow for the name field. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - Full name `Nguyen Van B` |
| **Expected result** | - A success message is shown<br>- The new name appears in the greeting and remains after reload |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Change the full name.<br>3. Click "Lưu thay đổi".<br>4. Reload the page. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Message "Đã lưu thay đổi hồ sơ." The greeting changed at once and the name remained after reload. |
| **Bug ID** | — |

---

## TC-UC05-03: Update phone number

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-03 |
| **Test case name** | Update phone number |
| **Description** | Verify the basic flow for the phone field. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - Phone `0901 234 567` |
| **Expected result** | - A success message is shown<br>- The phone number remains after reload |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Enter the phone number.<br>3. Click "Lưu thay đổi".<br>4. Reload the page. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Message "Đã lưu thay đổi hồ sơ." The phone number remained after reload. |
| **Bug ID** | — |

---

## TC-UC05-04: Empty full name

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-04 |
| **Test case name** | Empty full name |
| **Description** | Verify alternative flow 4a for a missing name. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - Full name: (empty) |
| **Expected result** | - An error is shown next to the field<br>- Nothing is saved |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Enter the input value.<br>3. Click "Lưu thay đổi". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Field error "Họ và tên phải có từ 2 đến 100 ký tự." Nothing was saved. |
| **Bug ID** | — |

---

## TC-UC05-05: Full name of one character

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-05 |
| **Test case name** | Full name of one character |
| **Description** | Verify the minimum name length. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - Full name `A` |
| **Expected result** | - An error is shown next to the field<br>- Nothing is saved |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Enter the input value.<br>3. Click "Lưu thay đổi". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Field error "Họ và tên phải có từ 2 đến 100 ký tự." Nothing was saved. |
| **Bug ID** | — |

---

## TC-UC05-06: Phone number containing letters

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-06 |
| **Test case name** | Phone number containing letters |
| **Description** | Verify alternative flow 4a for the phone format. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - Phone `09abc12345` |
| **Expected result** | - An error is shown next to the field<br>- Nothing is saved |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Enter the input value.<br>3. Click "Lưu thay đổi". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Field error "Số điện thoại chỉ gồm chữ số (được dùng dấu cách, +, -, ngoặc) và có 7 đến 15 chữ số." Nothing was saved. |
| **Bug ID** | — |

---

## TC-UC05-07: Phone number with six digits

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-07 |
| **Test case name** | Phone number with six digits |
| **Description** | Verify the minimum phone length. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - Phone `123456` |
| **Expected result** | - An error is shown next to the field<br>- Nothing is saved |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Enter the input value.<br>3. Click "Lưu thay đổi". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Field error "Số điện thoại chỉ gồm chữ số (được dùng dấu cách, +, -, ngoặc) và có 7 đến 15 chữ số." Nothing was saved. |
| **Bug ID** | — |

---

## TC-UC05-08: Cancel discards unsaved changes

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-08 |
| **Test case name** | Cancel discards unsaved changes |
| **Description** | Verify alternative flow 3a (cancel edit). |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - Full name `Unsaved Name`<br>- Phone `0909 999 999` |
| **Expected result** | - Both fields return to the stored values<br>- The database is not changed |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Change both fields.<br>3. Click "Hủy". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Both fields returned to the stored values and the database did not change. |
| **Bug ID** | — |

---

## TC-UC05-09: Email and role cannot be changed

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-09 |
| **Test case name** | Email and role cannot be changed |
| **Description** | Verify Special Requirement 3.1. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - Direct API request `PATCH /api/v1/auth/me` with `{"role":"admin"}` |
| **Expected result** | - Email and role inputs are read-only<br>- The API rejects the request and the role is unchanged |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Try to edit email and role.<br>3. Send the API request with the session token. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Both inputs were read-only with the note "Không thể thay đổi". The API returned 400 and the role stayed `tenant`. |
| **Bug ID** | — |

---

## TC-UC05-10: Upload a new avatar image

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC05-10 |
| **Test case name** | Upload a new avatar image |
| **Description** | Verify the avatar upload in the basic flow and Special Requirement 3.2. |
| **Related use case** | UC-05: Manage Profile |
| **Input data** | - A JPG image smaller than 2 MB |
| **Expected result** | - A "Thay đổi ảnh" control accepts the image<br>- The new avatar is shown after saving |
| **Test steps** | 1. Log in and open the profile page ("Trang cá nhân").<br>2. Click "Thay đổi ảnh" and choose the image (it is uploaded at once). |
| **Execution date** | 2026-12-26 |
| **Status** | **Pass** (first run: Fail; retested after the fix) |
| **Actual result** | Message "Đã cập nhật ảnh đại diện."; the picture replaced the initials, remained after reload and its address was saved in the account. Supabase Storage was replaced by a stub in this run. |
| **Bug ID** | BUG-TV1-04 |
