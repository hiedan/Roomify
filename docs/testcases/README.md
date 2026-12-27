# Roomify — Test Cases and Execution Results (TV1: Admin/Profile)

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

## Documents

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| File | Content |
| --- | --- |
| [TestCases_UC03.md](TestCases_UC03.md) | UC-03 Reset Password, 10 test cases |
| [TestCases_UC05.md](TestCases_UC05.md) | UC-05 Manage Profile, 10 test cases |
| [TestCases_UC19.md](TestCases_UC19.md) | UC-19 Approve Listing, 10 test cases |
| [BugReport.md](BugReport.md) | Defects found during execution |

## Results (executed 2026-12-25, retested 2026-12-26)

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

| Use case | Cases | First run: Pass / Fail | After fixes: Pass / Fail |
| --- | --- | --- | --- |
| UC-03 | 10 | 10 / 0 | 10 / 0 |
| UC-05 | 10 | 9 / 1 | 10 / 0 |
| UC-19 | 10 | 4 / 6 | 10 / 0 |
| **Total** | **30** | **23 / 7** | **30 / 0** |

## Environment and method

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

- Windows 11; React/Vite frontend and Express backend run locally; Chromium driven by Playwright.
- Database: the PostgreSQL test database (`TEST_DATABASE_URL`), all migrations applied. Each test creates its own accounts and listings.
- The test cases are automated in `frontend/e2e/tv1-testcases.spec.js`. Run them from `frontend/`:

```powershell
npx playwright test tv1-testcases
```

- UI messages are quoted in Vietnamese because the product UI is Vietnamese.

## Limits of this execution

*Performed by: Đặng Hiển | Reviewed by: Võ Minh Khang (pending) | Edited by: Đặng Hiển*

- Email: a local in-memory SMTP server received the reset mails. Delivery through a real mail provider was not tested.
- TC-UC03-08 makes the token expire by changing `expires_at` in the test database instead of waiting 15 minutes.
- TC-UC19-06 simulates the OpenStreetMap outage in the test server for one latitude. Other approval cases call the real service, so they need internet access.
- Supabase Storage is stubbed in the test server, so a real avatar upload was not tested.
- Only Chromium was used.
