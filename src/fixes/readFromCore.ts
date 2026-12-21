import { Router, type NextFunction, type Response } from "express";
import Session from "supertokens-node/recipe/session";
import { verifySession } from "supertokens-node/recipe/session/framework/express";
import type { SessionRequest } from "supertokens-node/framework/express";
import UserRoles from "supertokens-node/recipe/userroles";
import { ADMIN_ROLE } from "../supertokens.js";

// Fix B: ignore the role copy in the token and ask Core for the current roles.
// A missing role is reported as the SDK's own INVALID_CLAIMS error, so the response is
// the same 403 { message: "invalid claim", claimValidationErrors } that a failed role
// validator sends, and frontend SDKs can handle it the same way.
export function requireRoleFromCore(role: string) {
  return async (req: SessionRequest, _res: Response, next: NextFunction) => {
    try {
      const session = req.session!;
      const { roles } = await UserRoles.getRolesForUser(session.getTenantId(), session.getUserId());
      if (roles.includes(role)) return next();
      next(
        new Session.Error({
          type: Session.Error.INVALID_CLAIMS,
          message: "INVALID_CLAIMS",
          payload: [
            {
              id: UserRoles.UserRoleClaim.key,
              reason: { message: "wrong value", expectedToInclude: role, actualValue: roles },
            },
          ],
        }),
      );
    } catch (err) {
      next(err); // Express 4 does not catch errors thrown by async middleware
    }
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
