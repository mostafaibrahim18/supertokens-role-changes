import { Router } from "express";
import { verifySession } from "supertokens-node/recipe/session/framework/express";
import type { SessionRequest } from "supertokens-node/framework/express";
import UserRoles from "supertokens-node/recipe/userroles";
import { ADMIN_ROLE } from "../supertokens.js";

// Fix A: give the role validator a max age. When the claim in the token is older
// than this, the SDK refetches the roles from Core before checking them.
function requireAdminWithMaxAge(maxAgeInSeconds: number) {
  return verifySession({
    overrideGlobalClaimValidators: async (globalValidators) => [
      ...globalValidators,
      UserRoles.UserRoleClaim.validators.includes(ADMIN_ROLE, maxAgeInSeconds),
    ],
  });
}

export const maxAgeRouter = Router();

// Max age 0: refetch on every request.
maxAgeRouter.delete("/fix-a/projects/:id", requireAdminWithMaxAge(0), (req: SessionRequest, res) => {
  res.json({ deleted: req.params.id, by: req.session!.getUserId(), check: "maxAge 0" });
});

// Middle ground: refetch when the claim is older than 5 seconds (short, so the test stays quick).
maxAgeRouter.delete("/fix-a5/projects/:id", requireAdminWithMaxAge(5), (req: SessionRequest, res) => {
  res.json({ deleted: req.params.id, by: req.session!.getUserId(), check: "maxAge 5" });
});
