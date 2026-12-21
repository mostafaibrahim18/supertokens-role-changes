import { Router } from "express";
import { verifySession } from "supertokens-node/recipe/session/framework/express";
import type { SessionRequest } from "supertokens-node/framework/express";
import UserRoles from "supertokens-node/recipe/userroles";
import { ADMIN_ROLE } from "../supertokens.js";

export const projectsRouter = Router();

// Baseline: the standard role check from the docs. It reads the role from the access token.
projectsRouter.delete(
  "/projects/:id",
  verifySession({
    overrideGlobalClaimValidators: async (globalValidators) => [
      ...globalValidators,
      UserRoles.UserRoleClaim.validators.includes(ADMIN_ROLE),
    ],
  }),
  (req: SessionRequest, res) => {
    res.json({ deleted: req.params.id, by: req.session!.getUserId(), check: "plain" });
  },
);

// Same check plus checkDatabase: Core confirms the session still exists, but the role
// is still read from the access token.
projectsRouter.delete(
  "/checkdb/projects/:id",
  verifySession({
    checkDatabase: true,
    overrideGlobalClaimValidators: async (globalValidators) => [
      ...globalValidators,
      UserRoles.UserRoleClaim.validators.includes(ADMIN_ROLE),
    ],
  }),
  (req: SessionRequest, res) => {
    res.json({ deleted: req.params.id, by: req.session!.getUserId(), check: "checkDatabase" });
  },
);
