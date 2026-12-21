import { Router, type NextFunction, type Response } from "express";
import { verifySession } from "supertokens-node/recipe/session/framework/express";
import type { SessionRequest } from "supertokens-node/framework/express";
import UserRoles from "supertokens-node/recipe/userroles";
import { ADMIN_ROLE } from "../supertokens.js";

// Fix B: ignore the role copy in the token and ask Core for the current roles.
export function requireRoleFromCore(role: string) {
  return async (req: SessionRequest, res: Response, next: NextFunction) => {
    const session = req.session!;
    const { roles } = await UserRoles.getRolesForUser(session.getTenantId(), session.getUserId());
    if (!roles.includes(role)) {
      res.status(403).json({ message: "invalid claim", reason: `role "${role}" not found in Core` });
      return;
    }
    next();
  };
}

export const readFromCoreRouter = Router();

readFromCoreRouter.delete(
  "/fix-b/projects/:id",
  verifySession(),
  requireRoleFromCore(ADMIN_ROLE),
  (req: SessionRequest, res) => {
    res.json({ deleted: req.params.id, by: req.session!.getUserId(), check: "roles from Core" });
  },
);
