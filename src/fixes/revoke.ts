import { Router } from "express";
import Session from "supertokens-node/recipe/session";
import { verifySession } from "supertokens-node/recipe/session/framework/express";
import type { SessionRequest } from "supertokens-node/framework/express";
import UserRoles from "supertokens-node/recipe/userroles";
import { ADMIN_ROLE, TENANT } from "../supertokens.js";

// Fix D: revoke every session of the user. Only routes that check the database
// notice right away; elsewhere the old access token works until it expires.
export async function revokeAllSessions(userId: string): Promise<number> {
  const revoked = await Session.revokeAllSessionsForUser(userId, undefined, TENANT);
  return revoked.length;
}

export const revokeRouter = Router();

revokeRouter.delete(
  "/fix-d/projects/:id",
  verifySession({
    checkDatabase: true,
    overrideGlobalClaimValidators: async (globalValidators) => [
      ...globalValidators,
      UserRoles.UserRoleClaim.validators.includes(ADMIN_ROLE),
    ],
  }),
  (req: SessionRequest, res) => {
    res.json({ deleted: req.params.id, by: req.session!.getUserId(), check: "revoke + checkDatabase" });
  },
);
