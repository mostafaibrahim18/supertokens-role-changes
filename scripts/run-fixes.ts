import { mkdirSync, writeFileSync } from "node:fs";
import { call, refresh, signIn, type Tokens } from "./lib/client.js";
import { env } from "../src/supertokens.js";

// Runs the same demoted session through each fix and writes results/results.md.
// Each fix starts from a teammate who is an admin with a fresh session, then gets demoted.

type Then = "none" | "update-sessions" | "revoke";
type Step = { fix: string; step: string; route: string; status: number; coreCalls: number; newToken: string };
type Summary = {
  fix: string;
  nextRequest: number;
  afterRefresh: string;
  accessEnds: string;
  steadyCalls: string;
  demoteCalls: number;
  newTokenEachRequest: string;
  userSees: string;
};

const steps: Step[] = [];
const summaries: Summary[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let admin: Tokens;

async function hit(fix: string, step: string, method: string, path: string, tokens: Tokens) {
  const r = await call(method, path, tokens);
  steps.push({ fix, step, route: `${method} ${path}`, status: r.status, coreCalls: r.coreCalls, newToken: r.newAccessToken ? "yes" : "no" });
  return r;
}

async function doRefresh(fix: string, tokens: Tokens) {
  const r = await refresh(tokens);
  steps.push({ fix, step: "refresh", route: "POST /auth/session/refresh", status: r.status, coreCalls: r.coreCalls, newToken: r.status === 200 ? "yes" : "no" });
  return r.status;
}

// Cost for a user who is still an admin: the second of two requests, so one-off work is excluded.
async function steadyCost(fix: string, path: string) {
  await call("DELETE", path, admin);
  const r = await hit(fix, "admin (still admin), steady request", "DELETE", path, admin);
  return r;
}

async function demotedTeammate(fix: string, then: Then) {
  // Start clean: admin role back, old sessions revoked, then exactly one new session.
  await call("POST", "/admin/reset", admin, { email: env.teammateEmail });
  const teammate = await signIn(env.teammateEmail, env.seedPassword);
  const d = await call("POST", "/admin/demote", admin, { email: env.teammateEmail, then });
  const touched = (d.body as { sessionsTouched?: number }).sessionsTouched ?? 0;
  steps.push({ fix, step: `admin demotes teammate (then: ${then}, sessions touched: ${touched})`, route: "POST /admin/demote", status: d.status, coreCalls: d.coreCalls, newToken: "-" });
  return { teammate, demoteCalls: d.coreCalls };
}

async function main() {
  admin = await signIn(env.adminEmail, env.seedPassword);

  // Baseline: the plain validator, for comparison.
  {
    const fix = "Baseline: plain validator";
    const steady = await steadyCost(fix, "/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "none");
    const next = await hit(fix, "teammate, next request", "DELETE", "/projects/42", teammate);
    await doRefresh(fix, teammate);
    const after = await hit(fix, "teammate, after refresh", "DELETE", "/projects/42", teammate);
    summaries.push({
      fix, nextRequest: next.status, afterRefresh: String(after.status),
      accessEnds: "not until sign-out or session expiry", steadyCalls: String(steady.coreCalls), demoteCalls,
      newTokenEachRequest: steady.newAccessToken ? "yes" : "no", userSees: "nothing changes",
    });
  }

  // Fix A: claim max age 0.
  {
    const fix = "A. Claim max age 0";
    const steady = await steadyCost(fix, "/fix-a/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "none");
    const next = await hit(fix, "teammate, next request", "DELETE", "/fix-a/projects/42", teammate);
    // Gotcha: a failed max-age check does not repair the token for routes without a max age.
    const plain = await hit(fix, "teammate, same token on a route without max age", "DELETE", "/projects/42", teammate);
    summaries.push({
      fix, nextRequest: next.status, afterRefresh: "n/a",
      accessEnds: "next request (this route only)", steadyCalls: String(steady.coreCalls), demoteCalls,
      newTokenEachRequest: steady.newAccessToken ? "yes" : "no",
      userSees: `403 on this route; routes without a max age still return ${plain.status}`,
    });
  }

  // Fix A, middle ground: claim max age 5 s.
  {
    const fix = "A'. Claim max age 5 s";
    const steady = await steadyCost(fix, "/fix-a5/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "none");
    const next = await hit(fix, "teammate, next request (claim < 5 s old)", "DELETE", "/fix-a5/projects/42", teammate);
    await sleep(6000);
    const later = await hit(fix, "teammate, after waiting 6 s", "DELETE", "/fix-a5/projects/42", teammate);
    summaries.push({
      fix, nextRequest: next.status, afterRefresh: "n/a",
      accessEnds: `within the max age (here: ${later.status} after 6 s)`, steadyCalls: `${steady.coreCalls} (refetch once per 5 s)`, demoteCalls,
      newTokenEachRequest: steady.newAccessToken ? "yes" : "only when it refetches",
      userSees: "403 once the claim is older than the max age",
    });
  }

  // Fix B: read roles from Core in the handler.
  {
    const fix = "B. Read roles from Core";
    const steady = await steadyCost(fix, "/fix-b/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "none");
    const next = await hit(fix, "teammate, next request", "DELETE", "/fix-b/projects/42", teammate);
    summaries.push({
      fix, nextRequest: next.status, afterRefresh: "n/a",
      accessEnds: "next request (this route only)", steadyCalls: String(steady.coreCalls), demoteCalls,
      newTokenEachRequest: steady.newAccessToken ? "yes" : "no", userSees: "403 on this route",
    });
  }

  // Fix C: update the role claim in every stored session after the demotion.
  {
    const fix = "C. Update sessions by handle";
    const steady = await steadyCost(fix, "/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "update-sessions");
    const next = await hit(fix, "teammate, next request (token already issued)", "DELETE", "/projects/42", teammate);
    await doRefresh(fix, teammate);
    const after = await hit(fix, "teammate, after refresh", "DELETE", "/projects/42", teammate);
    summaries.push({
      fix, nextRequest: next.status, afterRefresh: String(after.status),
      accessEnds: "next refresh (every route)", steadyCalls: String(steady.coreCalls), demoteCalls,
      newTokenEachRequest: steady.newAccessToken ? "yes" : "no", userSees: "403 everywhere after the next refresh",
    });
  }

  // Fix D: revoke all sessions, and check the database on sensitive routes.
  {
    const fix = "D. Revoke + checkDatabase";
    const steady = await steadyCost(fix, "/fix-d/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "revoke");
    const next = await hit(fix, "teammate, next request (checkDatabase route)", "DELETE", "/fix-d/projects/42", teammate);
    const plain = await hit(fix, "teammate, same token on a route without checkDatabase", "DELETE", "/projects/42", teammate);
    const r = await doRefresh(fix, teammate);
    summaries.push({
      fix, nextRequest: next.status, afterRefresh: `refresh -> ${r}`,
      accessEnds: "next request on checkDatabase routes; token expiry elsewhere", steadyCalls: String(steady.coreCalls), demoteCalls,
      newTokenEachRequest: steady.newAccessToken ? "yes" : "no",
      userSees: `401 and signs in again; routes without checkDatabase still return ${plain.status}`,
    });
  }

  // Leave the teammate as an admin so every script can run again.
  await call("POST", "/admin/reset", admin, { email: env.teammateEmail });

  const summary = [
    "| Fix | Next request after demotion | After a refresh | When access ends | Core calls per request (still admin) | Core calls at demotion | New access token on each request | What the demoted user sees |",
    "|---|---|---|---|---|---|---|---|",
    ...summaries.map((s) => `| ${s.fix} | ${s.nextRequest} | ${s.afterRefresh} | ${s.accessEnds} | ${s.steadyCalls} | ${s.demoteCalls} | ${s.newTokenEachRequest} | ${s.userSees} |`),
  ].join("\n");
  const log = [
    "| Fix | Step | Route | Status | Core calls | New access token |",
    "|---|---|---|---|---|---|",
    ...steps.map((s) => `| ${s.fix} | ${s.step} | ${s.route} | ${s.status} | ${s.coreCalls} | ${s.newToken} |`),
  ].join("\n");

  console.log(summary + "\n\n" + log);
  mkdirSync("results", { recursive: true });
  writeFileSync(
    "results/results.md",
    `# Four fixes, one demoted session\n\nRun: ${new Date().toISOString()}\n\n## Summary\n\n${summary}\n\n## Every request\n\n${log}\n`,
  );
  console.log("\nSaved to results/results.md");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
