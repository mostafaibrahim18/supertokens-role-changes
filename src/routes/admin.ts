import { Router } from "express";
import supertokens from "supertokens-node";
import { verifySession } from "supertokens-node/recipe/session/framework/express";
import UserRoles from "supertokens-node/recipe/userroles";
import { ADMIN_ROLE, TENANT } from "../supertokens.js";
import { refreshRoleClaimForAllSessions } from "../fixes/updateByHandle.js";
import { revokeAllSessions } from "../fixes/revoke.js";

export const adminRouter = Router();

const adminOnly = verifySession({
  overrideGlobalClaimValidators: async (globalValidators) => [
    ...globalValidators,
    UserRoles.UserRoleClaim.validators.includes(ADMIN_ROLE),
  ],
});

async function findUserId(email: unknown): Promise<string | undefined> {
  if (typeof email !== "string") return undefined;
  const users = await supertokens.listUsersByAccountInfo(TENANT, { email });
  return users[0]?.id;
}

// An admin removes the admin role from a teammate.
// then: "none" (default) changes only Core and leaves the teammate's live sessions as they are,
// "update-sessions" also rewrites the role claim in each stored session (fix C),
// "revoke" also revokes all of the teammate's sessions (fix D).
adminRouter.post("/admin/demote", adminOnly, async (req, res) => {
  const userId = await findUserId(req.body?.email);
  if (!userId) return void res.status(404).json({ error: "user not found" });
  await UserRoles.removeUserRole(TENANT, userId, ADMIN_ROLE);

  const then = req.body?.then ?? "none";
  let sessionsTouched = 0;
  if (then === "update-sessions") sessionsTouched = await refreshRoleClaimForAllSessions(userId);
  else if (then === "revoke") sessionsTouched = await revokeAllSessions(userId);

  const { roles } = await UserRoles.getRolesForUser(TENANT, userId);
  res.setHeader("x-sessions-touched", String(sessionsTouched));
  res.json({ userId, rolesInCore: roles, then, sessionsTouched });
});

// Read-only: the user's current roles in Core (copy 1), for the token inspector.
adminRouter.get("/admin/roles", adminOnly, async (req, res) => {
  const userId = await findUserId(req.query.email);
  if (!userId) return void res.status(404).json({ error: "user not found" });
  const { roles } = await UserRoles.getRolesForUser(TENANT, userId);
  res.json({ userId, rolesInCore: roles });
});

// Test helper: restores the role and signs the user out everywhere, so each run starts
// from one fresh session.
adminRouter.post("/admin/reset", adminOnly, async (req, res) => {
  const userId = await findUserId(req.body?.email);
  if (!userId) return void res.status(404).json({ error: "user not found" });
  await UserRoles.addRoleToUser(TENANT, userId, ADMIN_ROLE);
  const revoked = await revokeAllSessions(userId);
  res.json({ userId, revokedSessions: revoked });
});

// Restores the role so the test can run again.
adminRouter.post("/admin/promote", adminOnly, async (req, res) => {
  const userId = await findUserId(req.body?.email);
  if (!userId) return void res.status(404).json({ error: "user not found" });
  await UserRoles.addRoleToUser(TENANT, userId, ADMIN_ROLE);
  const { roles } = await UserRoles.getRolesForUser(TENANT, userId);
  res.json({ userId, rolesInCore: roles });
});
