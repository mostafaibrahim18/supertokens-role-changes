# Stale role reproduction

- Run: 2026-12-21T14:14:39.076Z
- Core image: supertokens-postgresql:12.6 (Core API up to 5.8)
- SDK: supertokens-node 24.1.0
- Runtime: Node.js v24.15.0

| Step | Route | Status | Core calls | Role in token |
|---|---|---|---|---|
| 1. before demotion | DELETE /projects/42 | 200 | 0 | ["admin"] (t=1797862478942) |
| 2. admin demotes teammate | POST /admin/demote | 200 | 3 | roles in Core now: [] |
| 3. same token after demotion | DELETE /projects/42 | 200 | 0 | ["admin"] (t=1797862478942) |
| 4.1 refresh #1 | POST /auth/session/refresh | 200 | 1 | ["admin"] (t=1797862478942) |
| 4.1 after refresh #1 | DELETE /projects/42 | 200 | 0 | ["admin"] (t=1797862478942) |
| 4.2 refresh #2 | POST /auth/session/refresh | 200 | 1 | ["admin"] (t=1797862478942) |
| 4.2 after refresh #2 | DELETE /projects/42 | 200 | 0 | ["admin"] (t=1797862478942) |
| 4.3 refresh #3 | POST /auth/session/refresh | 200 | 1 | ["admin"] (t=1797862478942) |
| 4.3 after refresh #3 | DELETE /projects/42 | 200 | 0 | ["admin"] (t=1797862478942) |
| 5. checkDatabase: true | DELETE /checkdb/projects/42 | 200 | 1 | ["admin"] (t=1797862478942) |
