import { call, rolesInToken, signIn } from "./lib/client.js";
import { env } from "../src/supertokens.js";

// Batch 1 check: both seeded users sign in and pass the admin check on the delete route.
async function main() {
  for (const email of [env.adminEmail, env.teammateEmail]) {
    const tokens = await signIn(email, env.seedPassword);
    const r = await call("DELETE", "/projects/42", tokens);
    console.log(
      `${email.padEnd(24)} DELETE /projects/42 -> ${r.status}  core calls: ${r.coreCalls}  role in token: ${JSON.stringify(rolesInToken(tokens.accessToken))}`,
    );
    if (r.status !== 200) {
      console.error("  unexpected status, body:", r.body);
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
