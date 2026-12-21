import { call, decodePayload, refresh, signIn, type Tokens } from "./lib/client.js";
import { c, printTable, statusColor } from "./lib/table.js";
import { runHeader } from "./lib/versions.js";
import { env } from "../src/supertokens.js";

// Shows the three copies of the role side by side: what Core says (copy 1) and what the
// access token says (copy 3), across a demotion and three refreshes. Each refresh issues a
// new token (iat moves), but the role claim keeps the time it was fetched at sign-in (t).

const time = (ms: number) => new Date(ms).toISOString().slice(11, 23);

async function rolesInCore(admin: Tokens): Promise<string> {
  const r = await call("GET", `/admin/roles?email=${encodeURIComponent(env.teammateEmail)}`, admin);
  return JSON.stringify((r.body as { rolesInCore?: unknown }).rolesInCore);
}

async function snapshot(moment: string, admin: Tokens, teammate: Tokens) {
  const p = decodePayload(teammate.accessToken) as { iat: number; "st-role"?: { v: unknown; t: number } };
  const del = await call("DELETE", "/projects/42", teammate);
  return [moment, await rolesInCore(admin), JSON.stringify(p["st-role"]?.v), time(p["st-role"]?.t ?? 0), time(p.iat * 1000), String(del.status)];
}

async function main() {
  const admin = await signIn(env.adminEmail, env.seedPassword);
  await call("POST", "/admin/reset", admin, { email: env.teammateEmail });
  const teammate = await signIn(env.teammateEmail, env.seedPassword);

  const rows: string[][] = [];
  rows.push(await snapshot("after sign-in", admin, teammate));
  await call("POST", "/admin/demote", admin, { email: env.teammateEmail });
  rows.push(await snapshot("after demotion", admin, teammate));
  for (let i = 1; i <= 3; i++) {
    await new Promise((r) => setTimeout(r, 1100)); // let iat (whole seconds) move
    await refresh(teammate);
    rows.push(await snapshot(`after refresh #${i}`, admin, teammate));
  }
  await call("POST", "/admin/reset", admin, { email: env.teammateEmail });

  console.log(c.dim((await runHeader()).line));
  printTable(
    "Core says no roles; every refreshed token still says admin",
    ["Moment", "Roles in Core (copy 1)", "st-role.v in token (copy 3)", "Role fetched at (t)", "Token issued at (iat)", "DELETE"],
    rows,
    (v, row, col) => {
      const demoted = row[0] !== "after sign-in";
      if (col === 5) return statusColor(v, demoted);
      if (col === 2 && demoted) return c.red(v);
      if (col === 1 && demoted) return c.green(v);
      return v;
    },
  );
  console.log(c.dim("\nTimes are UTC. iat moves with every refresh; t never does, so the role was never fetched again."));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
