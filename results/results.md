# Four fixes, one demoted session

Run: 2026-12-21T12:43:37.980Z

## Summary

| Fix | Next request after demotion | After a refresh | When access ends | Core calls per request (still admin) | Core calls at demotion | New access token on each request | What the demoted user sees |
|---|---|---|---|---|---|---|---|
| Baseline: plain validator | 200 | 200 | not until sign-out or session expiry | 0 | 3 | no | nothing changes |
| A. Claim max age 0 | 403 | n/a | next request (this route only) | 2 | 3 | yes | 403 on this route; routes without a max age still return 200 |
| A'. Claim max age 5 s | 200 | n/a | within the max age (here: 403 after 6 s) | 0 (refetch once per 5 s) | 3 | only when it refetches | 403 once the claim is older than the max age |
| B. Read roles from Core | 403 | n/a | next request (this route only) | 1 | 3 | no | 403 on this route |
| C. Update sessions by handle | 200 | 403 | next refresh (every route) | 0 | 7 | no | 403 everywhere after the next refresh |
| D. Revoke + checkDatabase | 401 | refresh -> 401 | next request on checkDatabase routes; token expiry elsewhere | 1 | 4 | no | 401 and signs in again; routes without checkDatabase still return 200 |

## Every request

| Fix | Step | Route | Status | Core calls | New access token |
|---|---|---|---|---|---|
| Baseline: plain validator | admin (still admin), steady request | DELETE /projects/42 | 200 | 0 | no |
| Baseline: plain validator | admin demotes teammate (then: none, sessions touched: 0) | POST /admin/demote | 200 | 3 | - |
| Baseline: plain validator | teammate, next request | DELETE /projects/42 | 200 | 0 | no |
| Baseline: plain validator | refresh | POST /auth/session/refresh | 200 | 1 | yes |
| Baseline: plain validator | teammate, after refresh | DELETE /projects/42 | 200 | 0 | no |
| A. Claim max age 0 | admin (still admin), steady request | DELETE /fix-a/projects/42 | 200 | 2 | yes |
| A. Claim max age 0 | admin demotes teammate (then: none, sessions touched: 0) | POST /admin/demote | 200 | 3 | - |
| A. Claim max age 0 | teammate, next request | DELETE /fix-a/projects/42 | 403 | 2 | no |
| A. Claim max age 0 | teammate, same token on a route without max age | DELETE /projects/42 | 200 | 0 | no |
| A'. Claim max age 5 s | admin (still admin), steady request | DELETE /fix-a5/projects/42 | 200 | 0 | no |
| A'. Claim max age 5 s | admin demotes teammate (then: none, sessions touched: 0) | POST /admin/demote | 200 | 3 | - |
| A'. Claim max age 5 s | teammate, next request (claim < 5 s old) | DELETE /fix-a5/projects/42 | 200 | 0 | no |
| A'. Claim max age 5 s | teammate, after waiting 6 s | DELETE /fix-a5/projects/42 | 403 | 2 | no |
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
