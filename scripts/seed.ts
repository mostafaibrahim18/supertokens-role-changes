import supertokens from "supertokens-node";
import EmailPassword from "supertokens-node/recipe/emailpassword";
import UserRoles from "supertokens-node/recipe/userroles";
import { ADMIN_ROLE, DELETE_PERMISSION, TENANT, env, initSuperTokens } from "../src/supertokens.js";

// Creates the admin role and two users (an admin and a teammate), both with the admin role.
// Safe to run again: existing users are reused and their admin role is restored.
initSuperTokens();

async function ensureUser(email: string): Promise<string> {
  const signUp = await EmailPassword.signUp(TENANT, email, env.seedPassword);
  if (signUp.status === "OK") return signUp.user.id;
  const existing = await supertokens.listUsersByAccountInfo(TENANT, { email });
  if (!existing[0]) throw new Error(`could not create or find ${email}: ${signUp.status}`);
  return existing[0].id;
}

async function main() {
  const role = await UserRoles.createNewRoleOrAddPermissions(ADMIN_ROLE, [DELETE_PERMISSION]);
  console.log(`role "${ADMIN_ROLE}": ${role.createdNewRole ? "created" : "already existed"}`);

  for (const email of [env.adminEmail, env.teammateEmail]) {
    const userId = await ensureUser(email);
    await UserRoles.addRoleToUser(TENANT, userId, ADMIN_ROLE);
    const { roles } = await UserRoles.getRolesForUser(TENANT, userId);
    console.log(`${email.padEnd(24)} ${userId}  roles: ${JSON.stringify(roles)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
