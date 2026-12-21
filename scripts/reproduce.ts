import { mkdirSync, writeFileSync } from "node:fs";
import { call, refresh, rolesInToken, signIn, type Tokens } from "./lib/client.js";
import { env } from "../src/supertokens.js";

// Reproduces the stale role: the admin demotes the teammate, and the teammate's
// existing session keeps passing the admin check, even after three refreshes.
type Row = { step: string; route: string; status: number | string; coreCalls: number | string; roleInToken: string };
const rows: Row[] = [];

function roleText(tokens: Tokens): string {
  const r = rolesInToken(tokens.accessToken) as { v?: unknown; t?: number } | undefined;
  return r ? `${JSON.stringify(r.v)} (t=${r.t})` : "none";
}

async function del(step: string, path: string, tokens: Tokens) {
  const r = await call("DELETE", path, tokens);
  rows.push({ step, route: `DELETE ${path}`, status: r.status, coreCalls: r.coreCalls, roleInToken: roleText(tokens) });
  return r;
}

async function main() {
  const admin = await signIn(env.adminEmail, env.seedPassword);

  // Reset: teammate is an admin with no old sessions, then signs in once.
  await call("POST", "/admin/reset", admin, { email: env.teammateEmail });
  const teammate = await signIn(env.teammateEmail, env.seedPassword);
  await del("1. before demotion", "/projects/42", teammate);

  // The admin removes the role. Core is updated right away.
  const demote = await call("POST", "/admin/demote", admin, { email: env.teammateEmail });
  const rolesInCore = JSON.stringify((demote.body as { rolesInCore?: unknown }).rolesInCore);
  rows.push({ step: "2. admin demotes teammate", route: "POST /admin/demote", status: demote.status, coreCalls: demote.coreCalls, roleInToken: `roles in Core now: ${rolesInCore}` });

  // The teammate's existing token still passes.
  await del("3. same token after demotion", "/projects/42", teammate);

  // Refresh three times. Each new token is built from the stored session payload.
  for (let i = 1; i <= 3; i++) {
    const r = await refresh(teammate);
    rows.push({ step: `4.${i} refresh #${i}`, route: "POST /auth/session/refresh", status: r.status, coreCalls: r.coreCalls, roleInToken: roleText(teammate) });
    await del(`4.${i} after refresh #${i}`, "/projects/42", teammate);
  }

  // checkDatabase on its own: the session exists, so the check still passes.
  await del("5. checkDatabase: true", "/checkdb/projects/42", teammate);

  // Restore the role so the script can run again.
  await call("POST", "/admin/promote", admin, { email: env.teammateEmail });

  const header = "| Step | Route | Status | Core calls | Role in token |\n|---|---|---|---|---|";
  const table = [header, ...rows.map((r) => `| ${r.step} | ${r.route} | ${r.status} | ${r.coreCalls} | ${r.roleInToken} |`)].join("\n");
  console.log(table);
  mkdirSync("results", { recursive: true });
  writeFileSync("results/reproduce.md", `# Stale role reproduction\n\nRun: ${new Date().toISOString()}\n\n${table}\n`);
  console.log("\nSaved to results/reproduce.md");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
