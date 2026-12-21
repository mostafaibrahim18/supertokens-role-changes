# supertokens-role-changes

An admin removes a teammate's role. The roles table is right, but the teammate's live session keeps passing the admin check, even after the access token is refreshed.

This repo reproduces that with SuperTokens in a small Express app, then sends the same demoted session through four fixes. For each fix it measures how long access survives and how many extra SuperTokens Core calls the fix costs.

## Why it happens

One role lives in three places:

1. **Core:** the user's roles. `removeUserRole` changes this copy right away.
2. **The stored session payload:** copied from Core at sign-in.
3. **The access token:** built from the stored payload at sign-in and again on every refresh.

The role validator reads copy 3 and, with no max age, never asks Core again. A refresh rebuilds copy 3 from copy 2, which still says `admin`.

## Stack (pinned)

- SuperTokens Core 12.6.0 (self-hosted, PostgreSQL 16) via Docker Compose, pinned by tag and digest
- Node.js 20+, Express 4.22.3, supertokens-node 24.1.0
- Recipes: EmailPassword, Session, UserRoles. All three are in the free open source tier.

The same code works against the managed SuperTokens service: change `CORE_URI` and add your API key to the `supertokens` config. The public demo Core at `try.supertokens.com` refuses role creation (HTTP 403), so run your own Core or use a managed one.

## Run it

```bash
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
npm install
npm run core:up               # Core + Postgres in Docker
npm run core:check            # waits for Core, then prints "Hello"
npm run seed                  # admin role + two users (both admins)
npm run dev                   # API on http://localhost:3001; leave it running
```

In a second terminal:

```bash
npm run smoke                 # both users pass the admin check
npm run reproduce             # demote; the old session keeps access through 3 refreshes
npm run inspect-token         # Core's roles vs the token's role, across 3 refreshes
npm run fixes                 # the four fixes, plus C + B combined, with pass/fail checks
```

`npm run reproduce` writes `results/reproduce.md`, and `npm run fixes` writes `results/results.md`. Each file starts with the run's date and the Core image, SDK and Node versions. Every script resets the teammate first, so you can run them as often as you like.

`npm run fixes` checks each result against the expected one (for example, fix A must return 403 on the next request and cost 2 Core calls) and exits with an error if any check fails. If you upgrade Core or the SDK, run it again: a failed check tells you the behaviour changed. Add `--verbose` to print every request.

`npm run inspect-token` decodes the teammate's access token after sign-in, after the demotion and after each of three refreshes. The token's issue time (`iat`) moves with every refresh; the role claim's fetch time (`t`) never does.

Every API response carries `x-core-calls` (how many Core calls that request made) and `x-core-paths` (which ones). The counter is the SDK's `networkInterceptor` plus `AsyncLocalStorage`; see `src/coreCounter.ts`.

## The four fixes

| Fix | Where | What it does |
|---|---|---|
| A. Claim max age | `src/fixes/maxAge.ts` | `UserRoleClaim.validators.includes("admin", 0)` refetches the roles on each request. `/fix-a5` uses 5 s as a middle ground. |
| B. Read roles from Core | `src/fixes/readFromCore.ts` | Middleware that calls `getRolesForUser` and ignores the token's copy. A missing role raises the SDK's `INVALID_CLAIMS` error, so the 403 has the same `claimValidationErrors` body as a failed role validator. |
| C. Update sessions by handle | `src/fixes/updateByHandle.ts` | After the demotion, `fetchAndSetClaim` on every session handle of the user. |
| D. Revoke + checkDatabase | `src/fixes/revoke.ts` | `revokeAllSessionsForUser`, plus `checkDatabase: true` on sensitive routes. |

The demote endpoint picks C or D with `then`: `POST /admin/demote {"email": "...", "then": "update-sessions" | "revoke"}`.

## Results

See `results/results.md` for the summary table and every request, and `results/reproduce.md` for the stale-role run. In short:

- **A (max age 0):** 403 on the next request, on that route only; 2 Core calls and a new access token on every request.
- **B (roles from Core):** 403 on the next request, on that route only; 1 Core call per request.
- **C (update by handle):** the token already issued still works; 403 on every route after the next refresh. The cost is paid once, at demotion.
- **D (revoke + checkDatabase):** 401 on the next request on checkDatabase routes; routes without checkDatabase accept the old token until it expires.
- **checkDatabase on its own** does not catch a removed role: it checks that the session exists, not what it says.
- **C + B combined:** 403 on the next request on routes with B, and on every route after the next refresh. B routes cost 1 Core call per request; the rest cost nothing.

## Notes

- Pin your SDK version. supertokens-node 23.0.0 removed a 5-minute default max age for role claims, so older answers that say roles update within 5 minutes are out of date. The Go SDK still defaults to 300 s.
- On supertokens-node 24.1.0 with Core 12.1+, payload changes made by session handle reach the token at the next refresh, not the next request (see the SDK changelog).
- `/admin/reset`, `/admin/promote` and `/admin/roles` are test helpers; don't ship them.
