import Session from "supertokens-node/recipe/session";
import UserRoles from "supertokens-node/recipe/userroles";
import { TENANT } from "../supertokens.js";

// Fix C: after changing roles, rewrite the role claim in every stored session of the user.
// Tokens already issued keep their copy until the next refresh.
export async function refreshRoleClaimForAllSessions(userId: string): Promise<number> {
  const handles = await Session.getAllSessionHandlesForUser(userId, undefined, TENANT);
  for (const handle of handles) {
    await Session.fetchAndSetClaim(handle, UserRoles.UserRoleClaim);
  }
  return handles.length;
}
