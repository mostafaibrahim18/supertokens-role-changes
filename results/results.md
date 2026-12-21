# Four fixes, one demoted session

- Run: 2026-12-21T14:30:35.614Z
- Core image: supertokens-postgresql:12.6 (Core API up to 5.8)
- SDK: supertokens-node 24.1.0
- Runtime: Node.js v24.15.0

## Summary

| Fix | Next request after demotion | After a refresh | When access ends | Core calls per request (still admin) | Core calls at demotion | New access token on each request | What the demoted user sees |
|---|---|---|---|---|---|---|---|
| No fix (plain role check) | 200 | 200 | sign-out or session expiry | 0 | 3 | no | nothing changes |
| A. Claim max age 0 | 403 | - | next request, this route only | 2 | 3 | yes | 403 here; routes without a max age still return 200 |
| A. Claim max age 5 s | 200 | - | within 5 s (403 after 6 s) | 0, 2 once per 5 s | 3 | on refetch | 403 once the claim is older than 5 s |
| B. Read roles from Core | 403 | - | next request, this route only | 1 | 3 | no | 403 on this route |
| C. Update sessions by handle | 200 | 403 | next refresh, every route | 0 | 7 | no | 403 everywhere after the next refresh |
| D. Revoke + checkDatabase | 401 | 401 | next request on checkDatabase routes | 1 | 4 | no | 401, signs in again; other routes still return 200 |
| C + B combined | 403 | 403 | next request on B routes; next refresh elsewhere | 1 on B routes, 0 elsewhere | 7 | no | 403 on B routes now, everywhere after refresh |

## Checks (22 of 22 passed)

| Fix | Check | Expected | Actual | Result |
|---|---|---|---|---|
| No fix (plain role check) | next request | 200 | 200 | PASS |
| No fix (plain role check) | after refresh | 200 | 200 | PASS |
| No fix (plain role check) | Core calls per request | 0 | 0 | PASS |
| A. Claim max age 0 | next request | 403 | 403 | PASS |
| A. Claim max age 0 | 403 body: SDK invalid-claim format | st-role | st-role | PASS |
| A. Claim max age 0 | same token, route without max age | 200 | 200 | PASS |
| A. Claim max age 0 | Core calls per request | 2 | 2 | PASS |
| A. Claim max age 0 | new access token per request | yes | yes | PASS |
| A. Claim max age 5 s | next request (claim < 5 s old) | 200 | 200 | PASS |
| A. Claim max age 5 s | after waiting 6 s | 403 | 403 | PASS |
| B. Read roles from Core | next request | 403 | 403 | PASS |
| B. Read roles from Core | 403 body: SDK invalid-claim format | st-role | st-role | PASS |
| B. Read roles from Core | Core calls per request | 1 | 1 | PASS |
| C. Update sessions by handle | next request (token already issued) | 200 | 200 | PASS |
| C. Update sessions by handle | after refresh | 403 | 403 | PASS |
| C. Update sessions by handle | Core calls at demotion (1 session) | 7 | 7 | PASS |
| D. Revoke + checkDatabase | next request (checkDatabase route) | 401 | 401 | PASS |
| D. Revoke + checkDatabase | same token, route without checkDatabase | 200 | 200 | PASS |
| D. Revoke + checkDatabase | refresh | 401 | 401 | PASS |
| C + B combined | next request (route with B) | 403 | 403 | PASS |
| C + B combined | route without B, before refresh | 200 | 200 | PASS |
| C + B combined | route without B, after refresh | 403 | 403 | PASS |

## Every request

| Fix | Step | Route | Status | Core calls | New access token |
|---|---|---|---|---|---|
| No fix (plain role check) | admin (still admin), steady request | DELETE /projects/42 | 200 | 0 | no |
| No fix (plain role check) | admin demotes teammate (then: none, sessions touched: 0) | POST /admin/demote | 200 | 3 | - |
| No fix (plain role check) | teammate, next request | DELETE /projects/42 | 200 | 0 | no |
| No fix (plain role check) | refresh | POST /auth/session/refresh | 200 | 1 | yes |
| No fix (plain role check) | teammate, after refresh | DELETE /projects/42 | 200 | 0 | no |
| A. Claim max age 0 | admin (still admin), steady request | DELETE /fix-a/projects/42 | 200 | 2 | yes |
| A. Claim max age 0 | admin demotes teammate (then: none, sessions touched: 0) | POST /admin/demote | 200 | 3 | - |
| A. Claim max age 0 | teammate, next request | DELETE /fix-a/projects/42 | 403 | 2 | no |
| A. Claim max age 0 | teammate, same token on a route without max age | DELETE /projects/42 | 200 | 0 | no |
| A. Claim max age 5 s | admin (still admin), steady request | DELETE /fix-a5/projects/42 | 200 | 0 | no |
| A. Claim max age 5 s | admin demotes teammate (then: none, sessions touched: 0) | POST /admin/demote | 200 | 3 | - |
| A. Claim max age 5 s | teammate, next request (claim < 5 s old) | DELETE /fix-a5/projects/42 | 200 | 0 | no |
| A. Claim max age 5 s | teammate, after waiting 6 s | DELETE /fix-a5/projects/42 | 403 | 2 | no |
| B. Read roles from Core | admin (still admin), steady request | DELETE /fix-b/projects/42 | 200 | 1 | no |
| B. Read roles from Core | admin demotes teammate (then: none, sessions touched: 0) | POST /admin/demote | 200 | 3 | - |
| B. Read roles from Core | teammate, next request | DELETE /fix-b/projects/42 | 403 | 1 | no |
| C. Update sessions by handle | admin (still admin), steady request | DELETE /projects/42 | 200 | 0 | no |
| C. Update sessions by handle | admin demotes teammate (then: update-sessions, sessions touched: 1) | POST /admin/demote | 200 | 7 | - |
| C. Update sessions by handle | teammate, next request (token already issued) | DELETE /projects/42 | 200 | 0 | no |
| C. Update sessions by handle | refresh | POST /auth/session/refresh | 200 | 1 | yes |
| C. Update sessions by handle | teammate, after refresh | DELETE /projects/42 | 403 | 0 | no |
| D. Revoke + checkDatabase | admin (still admin), steady request | DELETE /fix-d/projects/42 | 200 | 1 | no |
| D. Revoke + checkDatabase | admin demotes teammate (then: revoke, sessions touched: 1) | POST /admin/demote | 200 | 4 | - |
| D. Revoke + checkDatabase | teammate, next request (checkDatabase route) | DELETE /fix-d/projects/42 | 401 | 1 | no |
| D. Revoke + checkDatabase | teammate, same token on a route without checkDatabase | DELETE /projects/42 | 200 | 0 | no |
| D. Revoke + checkDatabase | refresh | POST /auth/session/refresh | 401 | 1 | no |
| C + B combined | admin (still admin), steady request | DELETE /fix-b/projects/42 | 200 | 1 | no |
| C + B combined | admin demotes teammate (then: update-sessions, sessions touched: 1) | POST /admin/demote | 200 | 7 | - |
| C + B combined | teammate, next request (route with B) | DELETE /fix-b/projects/42 | 403 | 1 | no |
| C + B combined | teammate, same token on a route without B | DELETE /projects/42 | 200 | 0 | no |
| C + B combined | refresh | POST /auth/session/refresh | 200 | 1 | yes |
| C + B combined | teammate, route without B, after refresh | DELETE /projects/42 | 403 | 0 | no |
