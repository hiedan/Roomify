# Roomify — Test Cases for UC-03: Reset Password

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

Environment, method and summary: [README.md](README.md). Defects: [BugReport.md](BugReport.md).

---

## TC-UC03-01: Send a reset link to a registered email

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-01 |
| **Test case name** | Send a reset link to a registered email |
| **Description** | Verify the basic flow for a registered account. |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - Email of an active account (`@gmail.com`) |
| **Expected result** | - A success message says the link was sent<br>- One email with a `/reset-password?token=...` link arrives |
| **Test steps** | 1. Open the Login page and click "Quên mật khẩu?".<br>2. Enter the registered email.<br>3. Click "Gửi liên kết xác nhận".<br>4. Check the mailbox. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Message "Đã gửi liên kết đặt lại mật khẩu đến `<email>`. Liên kết có hiệu lực trong 15 phút." One email with a reset link was received. |
| **Bug ID** | — |

---

## TC-UC03-02: Unregistered email

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-02 |
| **Test case name** | Unregistered email |
| **Description** | Verify alternative flow 4a (email not found). |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - A valid `@gmail.com` address with no account |
| **Expected result** | - An error says no account uses this email<br>- No email is sent |
| **Test steps** | 1. Open the Login page and click "Quên mật khẩu?".<br>2. Enter the unregistered email.<br>3. Click "Gửi liên kết xác nhận". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Error "Không tìm thấy tài khoản nào đăng ký với email này." No email was sent. |
| **Bug ID** | — |

---

## TC-UC03-03: Invalid email format

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-03 |
| **Test case name** | Invalid email format |
| **Description** | Verify alternative flow 4b (invalid format). |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - `tester.gmail.com` |
| **Expected result** | - A validation error is shown<br>- No request is sent to the server |
| **Test steps** | 1. Open the Login page and click "Quên mật khẩu?".<br>2. Enter the input value.<br>3. Click "Gửi liên kết xác nhận". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Error "Email không hợp lệ. Vui lòng nhập địa chỉ dạng ban@gmail.com." No request was sent. |
| **Bug ID** | — |

---

## TC-UC03-04: Empty email

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-04 |
| **Test case name** | Empty email |
| **Description** | Verify that the email field is required. |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - (empty) |
| **Expected result** | - A validation error is shown<br>- No request is sent to the server |
| **Test steps** | 1. Open the Login page and click "Quên mật khẩu?".<br>2. Leave the email empty.<br>3. Click "Gửi liên kết xác nhận". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Error "Vui lòng nhập email." No request was sent. |
| **Bug ID** | — |

---

## TC-UC03-05: Email with capital letters and surrounding spaces

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-05 |
| **Test case name** | Email with capital letters and surrounding spaces |
| **Description** | Verify that the email is normalised before lookup. |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - Registered email in upper case with two spaces before and after |
| **Expected result** | - The account is found<br>- The link is sent to the registered lowercase address |
| **Test steps** | 1. Open the Login page and click "Quên mật khẩu?".<br>2. Enter the input value.<br>3. Click "Gửi liên kết xác nhận". |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | The success message showed the lowercase address and the email was delivered to it. |
| **Bug ID** | — |

---

## TC-UC03-06: Set a new password and log in with it

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-06 |
| **Test case name** | Set a new password and log in with it |
| **Description** | Verify the complete reset flow. |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - New password `ResetSyntheticFixture!456` (entered twice) |
| **Expected result** | - A success message is shown<br>- Login with the new password opens the dashboard |
| **Test steps** | 1. Request a reset link and open it from the received email.<br>2. Enter and confirm the new password.<br>3. Click "Đặt lại mật khẩu".<br>4. Log in with the new password. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Message "Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới." Login with the new password opened the dashboard. |
| **Bug ID** | — |

---

## TC-UC03-07: Old password is rejected after a reset

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-07 |
| **Test case name** | Old password is rejected after a reset |
| **Description** | Verify that the previous password no longer works. |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - The password used before the reset |
| **Expected result** | - Login fails with a credential error<br>- The user stays on the Login page |
| **Test steps** | 1. Reset the password as in TC-UC03-06.<br>2. Log in with the old password. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Login failed with "Invalid email or password" and the page stayed on `/login`. |
| **Bug ID** | — |

---

## TC-UC03-08: Expired reset link

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-08 |
| **Test case name** | Expired reset link |
| **Description** | Verify the 15-minute token lifetime (Special Requirement 3.1). |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - A link whose expiry time has passed (the tester moved `expires_at` into the past in the test database)<br>- A valid new password |
| **Expected result** | - An error says the link is invalid or expired<br>- The password is not changed |
| **Test steps** | 1. Request a reset link.<br>2. Make the token expire.<br>3. Open the link and submit a new password. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Error "Liên kết đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc đã được sử dụng." The stored password did not change. |
| **Bug ID** | — |

---

## TC-UC03-09: Reuse a used reset link

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-09 |
| **Test case name** | Reuse a used reset link |
| **Description** | Verify that a reset token works only once. |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - A link already used to reset the password<br>- A second new password |
| **Expected result** | - The second attempt is rejected<br>- The password from the first reset is kept |
| **Test steps** | 1. Request a reset link and open it from the received email.<br>2. Reset the password.<br>3. Open the same link again and submit another password. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | The second attempt showed "Liên kết đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc đã được sử dụng." The first new password was kept. |
| **Bug ID** | — |

---

## TC-UC03-10: Invalid new password

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Field | Content |
| --- | --- |
| **Test case ID** | TC-UC03-10 |
| **Test case name** | Invalid new password |
| **Description** | Verify password validation on the reset form. |
| **Related use case** | UC-03: Reset Password |
| **Input data** | - `short` (5 characters)<br>- A valid password with a different confirmation |
| **Expected result** | - A validation error is shown for each input<br>- The password is not changed |
| **Test steps** | 1. Request a reset link and open it from the received email.<br>2. Submit the short password.<br>3. Submit a valid password with a different confirmation. |
| **Execution date** | 2026-12-25 |
| **Status** | **Pass** |
| **Actual result** | Errors "Mật khẩu phải có ít nhất 8 ký tự và không quá 72 byte." and "Mật khẩu xác nhận không khớp. Vui lòng nhập lại." The password did not change. |
| **Bug ID** | — |
