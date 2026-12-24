# PA5 Reflective Report

**Course:** CS300 / CSC13002 – Introduction to Software Engineering  
**Project:** Roomify  
**Group:** 13  
**Prepared by:** Nguyễn Hữu Nghĩa (TV2)  
**Status:** Draft for team review

> Complete the blank sections using each member's own account before submission. The individual reflection for Nguyễn Hữu Nghĩa is drafted from the documented PA5 assignment and work recorded in the project; please verify that it accurately represents your experience.

## 1. Project and Team Context

Roomify is a web-based room-rental platform. For PA5, the team divided implementation and verification responsibilities across five members:

| Member | PA5 responsibility |
|---|---|
| TV1 – Đặng Hiển | Frontend Admin/Profile features, including UC-03, UC-05, UC-18–20 and UC-22; UI for UC-23–26; API integration checks and assigned test cases. |
| TV2 – Nguyễn Hữu Nghĩa | Backend/database Admin and Authentication APIs and services; database migrations where needed for UC-03, UC-05 and UC-18–22; UC-21 nearby-place retrieval; coordination with TV1 on UC-23–26. |
| TV3 – Đỗ Quốc Đại | Tenant-facing frontend features for UC-07–12 and UC-13; assigned test cases and AI recommendation checks. |
| TV4 – Từ Thái Hưng | Tenant-facing backend/API/database features for UC-07–12; API-contract coordination, map/search/details/contact testing, and technical documentation. |
| TV5 – Võ Minh Khang | Integration and blocker coordination, QA planning and reporting, AI usage report, Git-log review, and demo coordination. |

## 2. Individual Reflections

### TV1 – Đặng Hiển


### TV2 – Nguyễn Hữu Nghĩa

My PA5 responsibility covered backend and database work for the Admin and Authentication APIs, including support for UC-21 and coordination with TV1 on UC-23–26. A significant constraint in UC-21 was that the Google Maps option required billing setup that was not available to me, so I moved nearby-place retrieval to OpenStreetMap's Overpass service and updated the related persistence, retry behavior, attribution, tests, and documentation. Targeted automated tests and the frontend production build passed; a later backend test run also exposed an Admin-list response returning identity fields that the test expected to be private, and I narrowed the list response while preserving access through the protected detail endpoint. This work reinforced the importance of testing real integration boundaries and limiting sensitive data in summary APIs; the real Overpass flow and the remaining full-system checks still need to be verified before claiming the feature is fully integrated.

**Personal detail to verify/add:** [Add one specific example of how you coordinated with another member, and one improvement you would make to your own process.]

### TV3 – Đỗ Quốc Đại


### TV4 – Từ Thái Hưng


### TV5 – Võ Minh Khang


## 3. Team Reflection

### What worked well


### Challenges and how the team addressed them


### What the team would improve in a future iteration


## 4. Development Process, Tools, and Quality

The PA5 work was divided by functional responsibility, with frontend and backend work requiring shared API contracts and integration. Database changes were handled through version-controlled migrations, while automated unit and integration tests were used to check service behavior, API responses, and persistence. For UC-21, mocked backend tests verified Overpass response parsing and failure handling; these checks do not replace a manual test against the live public service. The team should record actual test commands, environments, outcomes, and unresolved checks in the PA5 test deliverables.

An AI coding assistant was used as a development aid for implementation, test analysis, and documentation. Generated changes were reviewed and validated rather than treated as verified solely because they were produced by an AI tool. The team should ensure that its separate AI Usage Report records the tools and use cases accurately.

## 5. Completion Notes

- The individual reflection sections for TV1, TV3, TV4, and TV5 are intentionally blank for those members to write themselves.
- The team reflection is intentionally blank because it should represent the team's shared experience, not an account inferred by one member.
- Confirm that every statement in the individual reflection matches the contributor's actual work and experience.
- Link this report to the final Test Plan, Test Execution, Bug Report, and AI Usage Report when those deliverables are ready.
