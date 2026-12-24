# supertokens-role-changes

An admin removes a teammate's role. Core shows the role list is empty, but the teammate's live session keeps passing the admin check, even after the access token is refreshed.

This repo reproduces that with SuperTokens and a small Express app. It then runs the same demoted session through four fixes and measures, for each one, how long access survives and how many extra Core calls it costs. A test script checks 22 results against expected values and regenerates the results table.

![One role, three copies: a demotion updates only the copy in Core](assets/three-copies.png)

## Contents

- [Results](#results)
- [Why it happens](#why-it-happens)
- [Quick start](#quick-start)
- [Scripts](#scripts)
- [The four fixes](#the-four-fixes)
- [Which fix for which route](#which-fix-for-which-route)
- [How Core calls are counted](#how-core-calls-are-counted)
- [Project layout](#project-layout)
- [Pinned versions](#pinned-versions)
- [Limits and notes](#limits-and-notes)

## Results

From `npm run fixes`, which writes the full run to `results/results.md`. Each fix starts from a fresh teammate with one session. Per-request cost is measured on a user who is still an admin.

| Fix | Next request after demotion | After a refresh | When access ends | Core calls per request | Core calls at demotion |
|---|---|---|---|---|---|
| No fix | 200 | 200 | Sign-out or session expiry | 0 | 3 |
| A. Max age 0 | 403 | not measured | Next request, on that route | 2, plus a new token | 3 |
| A. Max age 5 s | 200 | not measured | Within 5 s (403 after 6 s) | 0, then 2 once per 5 s | 3 |
| B. Roles from Core | 403 | not measured | Next request, on that route | 1 | 3 |
| C. Update by handle | 200 | 403 | Next refresh, on every route (up to 1 h by default) | 0 | 7 (1 session) |
| D. Revoke + checkDatabase | 401 | 401 | Next request, on checkDatabase routes | 1 | 4 |
| C + B combined | 403 | 403 | Next request on B routes; next refresh elsewhere | 1 on B routes, 0 elsewhere | 7 |

Two more results from the same run:

- **checkDatabase alone doesn't help.** `verifySession({ checkDatabase: true })` still returns 200 to the demoted user, now for 1 Core call. It checks that the session exists, not what the session says.
- **A failed max-age check doesn't repair the token.** A passing check returns a new token with the fresh claim, but a 403 returns none. The same old token still gets 200 on a route without the max age.

The counts are local and say nothing about latency. Use them to compare the fixes with each other.

## Why it happens

A role lives in three places, and `removeUserRole` changes only the first:

1. **The user's roles in Core.** The source of truth.
2. **The stored session payload.** The UserRoles recipe copies the roles here at sign-in.
3. **The access token.** Built from the stored payload at sign-in and again on every refresh.

The role validator reads copy 3. In supertokens-node 24.1.0 it has no default max age, so it never asks Core again on its own. A refresh rebuilds copy 3 from copy 2, which still says `admin`.

You can see it in the token. `npm run inspect-token` decodes it after each step: the token's issue time (`iat`) moves with every refresh, but the role claim's fetch time (`st-role.t`) stays at sign-in.

## Quick start

You need Node.js 20 or later, Docker, and git.

```bash
git clone https://github.com/mostafaibrahim18/supertokens-role-changes.git
cd supertokens-role-changes
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
npm install
npm run core:up               # Core 12.6.0 + PostgreSQL 16 in Docker
npm run core:check            # waits for Core, then prints "Hello"
npm run seed                  # admin role + two users, both admins
npm run dev                   # API on http://localhost:3001; leave it running
```

In a second terminal:

```bash
npm run smoke                 # both users pass the admin check, 0 Core calls
npm run reproduce             # demote; the old session keeps access through 3 refreshes
npm run fixes                 # the four fixes plus C + B, with 22 pass/fail checks
```

When you're done, stop the API with Ctrl+C and run `npm run core:down`.

You need your own Core: the public demo Core at `try.supertokens.com` rejects role creation with 403. `npm run core:check -- --try-demo` shows that refusal. Everything here runs on the free, self-hosted open source tier. To use the managed service instead, set `CORE_URI` and add your API key to the `supertokens` config in `src/supertokens.ts`.

## Scripts

| Command | What it does |
|---|---|
| `npm run core:up` / `core:down` | Start or stop Core and PostgreSQL (`docker-compose.yml`). |
| `npm run core:check` | Wait up to 60 s for Core to answer. `-- --try-demo` also tries role creation on the public demo Core. |
| `npm run seed` | Create the `admin` role with `project:delete`, and two users who both have it. |
| `npm run dev` | Start the Express API. |
| `npm run smoke` | Check that both users pass the admin route. |
| `npm run reproduce` | Demote the teammate, send the old token, refresh three times. Writes `results/reproduce.md`. |
| `npm run inspect-token` | Print Core's roles next to the token's claim after sign-in, demotion and three refreshes. |
| `npm run fixes` | Run every fix, check 22 results against expected values, write `results/results.md`. Exits with 1 if any check fails. `-- --verbose` prints every request. |
| `npm run typecheck` | Run `tsc --noEmit`. |

Each script resets the teammate first, so you can rerun them in any order. Both results files start with the run date and the Core image, SDK and Node versions.

Rerun `npm run fixes` after you upgrade Core or the SDK. A failed check means the behaviour changed.

## The four fixes

![Each fix acts on a different copy of the role](assets/where-each-fix-acts.png)

| Fix | File | Route | What it does |
|---|---|---|---|
| A. Claim max age | `src/fixes/maxAge.ts` | `/fix-a`, `/fix-a5` | `UserRoleClaim.validators.includes("admin", 0)` refetches the roles on every request. `/fix-a5` uses 5 s as a middle ground. |
| B. Read roles from Core | `src/fixes/readFromCore.ts` | `/fix-b` | Middleware that calls `getRolesForUser` and ignores the token. A missing role raises the SDK's `INVALID_CLAIMS` error, so the 403 has the same `claimValidationErrors` body as a failed role validator. |
| C. Update sessions by handle | `src/fixes/updateByHandle.ts` | at demotion | Calls `fetchAndSetClaim` on every session handle of the user, so copy 2 is correct and the next refresh fixes copy 3. |
| D. Revoke + checkDatabase | `src/fixes/revoke.ts` | `/fix-d` | `revokeAllSessionsForUser`, plus `checkDatabase: true` on sensitive routes. |

The demote endpoint runs C or D after removing the role:

```http
POST /admin/demote
{ "email": "teammate@example.test", "then": "none" | "update-sessions" | "revoke" }
```

## Which fix for which route

| Route or situation | Fix | Why |
|---|---|---|
| Destructive or sensitive: delete, billing, admin actions | B, or A with max age 0 | Ends access on the next request. B costs 1 Core call; A costs 2 and a new token. |
| Every other route | C, run on every role change | Every route catches up at the next refresh, with no cost per request. |
| The account itself is the risk: offboarding, compromise | D, plus checkDatabase on sensitive routes | Signs the user out. Remove their roles too, so routes with A or B also refuse the old token. |
| A short delay is acceptable | A with a small max age | Pays for Core calls once per window, not per request. |

C and B combine well: run C on every role change and add B to the few routes where one stale request is too many.

## How Core calls are counted

`src/coreCounter.ts` pairs the SDK's `networkInterceptor`, which runs on every request the SDK sends to Core, with `AsyncLocalStorage`. Each API response reports its own count in `x-core-calls` and the Core paths it hit in `x-core-paths`. You can add the same counter to any app that calls an auth server.

## Project layout

```text
docker-compose.yml        Core 12.6.0 + PostgreSQL 16, image pinned by tag and digest
src/
  supertokens.ts          SDK init: EmailPassword, Session (header tokens), UserRoles
  server.ts               Express app, Core call counter, error handlers
  coreCounter.ts          networkInterceptor + AsyncLocalStorage
  routes/admin.ts         demote, promote, reset, roles (test helpers)
  routes/projects.ts      plain role check and checkDatabase route
  fixes/                  maxAge.ts, readFromCore.ts, updateByHandle.ts, revoke.ts
scripts/
  seed.ts, smoke.ts, core-check.ts
  reproduce.ts            the stale-role run
  run-fixes.ts            the four fixes and the 22 checks
  inspect-token.ts        Core roles vs token claim
  lib/                    HTTP client, terminal tables, version header
results/                  generated by reproduce and fixes
assets/                   diagrams for this README (SVG + PNG)
```

## Pinned versions

- SuperTokens Core 12.6.0 (`supertokens-postgresql:12.6`, pinned by digest) with PostgreSQL 16
- supertokens-node 24.1.0
- Express 4.22.3, TypeScript 5.9.3, Node.js 20 or later
- Recipes: EmailPassword, Session, UserRoles

## Limits and notes

- **Headers, not cookies.** The scripts send tokens in headers so they need no cookie jar. Browsers use cookies by default.
- **Not measured:** fixes A and B after a refresh, and how long the old token lasts after fix D on routes without checkDatabase. The SuperTokens session invalidation docs say it works until it expires, which is one hour by default (`access_token_validity`).
- **Fix C's cost grows with sessions.** It calls `fetchAndSetClaim` once per session; the 7 calls above are for one session. Run it in a background job and retry on failure: sessions it doesn't reach keep the old role until they end.
- **Fix B fails closed.** If Core is down, `getRolesForUser` throws and the route returns 500 instead of letting the request through.
- **Pin your SDK version.** supertokens-node 23.0.0 removed a 5-minute default max age for role claims, so older answers about 5-minute updates no longer apply. The Go SDK still defaults to 300 s.
- **checkDatabase may change.** An SDK issue plans to report payload updates during a database check ([supertokens-node#1061](https://github.com/supertokens/supertokens-node/issues/1061)).
- `/admin/reset`, `/admin/promote` and `/admin/roles` are test helpers. Don't ship them.
