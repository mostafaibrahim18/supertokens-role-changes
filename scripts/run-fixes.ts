import { mkdirSync, writeFileSync } from "node:fs";
import { call, refresh, signIn, type Tokens } from "./lib/client.js";
import { c, markdownTable, printTable, statusColor } from "./lib/table.js";
import { runHeader } from "./lib/versions.js";
import { env } from "../src/supertokens.js";

// Runs the same demoted session through each fix, checks every result against what we
// expect, and writes results/results.md. Each fix starts from a teammate who is an admin
// with exactly one fresh session, then gets demoted. Use --verbose to print every request.

type Then = "none" | "update-sessions" | "revoke";
type Step = { fix: string; step: string; route: string; status: number; coreCalls: number; newToken: string };
type Summary = {
  fix: string;
  nextRequest: string;
  afterRefresh: string;
  accessEnds: string;
  steadyCalls: string;
  demoteCalls: number;
  newToken: string;
  userSees: string;
};
type Check = { fix: string; what: string; expected: string | number; actual: string | number };

const steps: Step[] = [];
const summaries: Summary[] = [];
const checks: Check[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const expect = (fix: string, what: string, expected: string | number, actual: string | number) =>
  checks.push({ fix, what, expected, actual });
// The claim id in a 403 body, if it uses the SDK's invalid-claim format.
const claimId = (body: unknown) =>
  (body as { claimValidationErrors?: { id?: string }[] })?.claimValidationErrors?.[0]?.id ?? "none";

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
  return hit(fix, "admin (still admin), steady request", "DELETE", path, admin);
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

  {
    const fix = "No fix (plain role check)";
    const steady = await steadyCost(fix, "/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "none");
    const next = await hit(fix, "teammate, next request", "DELETE", "/projects/42", teammate);
    await doRefresh(fix, teammate);
    const after = await hit(fix, "teammate, after refresh", "DELETE", "/projects/42", teammate);
    expect(fix, "next request", 200, next.status);
    expect(fix, "after refresh", 200, after.status);
    expect(fix, "Core calls per request", 0, steady.coreCalls);
    summaries.push({ fix, nextRequest: String(next.status), afterRefresh: String(after.status), accessEnds: "sign-out or session expiry", steadyCalls: String(steady.coreCalls), demoteCalls, newToken: "no", userSees: "nothing changes" });
  }

  {
    const fix = "A. Claim max age 0";
    const steady = await steadyCost(fix, "/fix-a/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "none");
    const next = await hit(fix, "teammate, next request", "DELETE", "/fix-a/projects/42", teammate);
    const plain = await hit(fix, "teammate, same token on a route without max age", "DELETE", "/projects/42", teammate);
    expect(fix, "next request", 403, next.status);
    expect(fix, "403 body: SDK invalid-claim format", "st-role", claimId(next.body));
    expect(fix, "same token, route without max age", 200, plain.status);
    expect(fix, "Core calls per request", 2, steady.coreCalls);
    expect(fix, "new access token per request", "yes", steady.newAccessToken ? "yes" : "no");
    summaries.push({ fix, nextRequest: String(next.status), afterRefresh: "-", accessEnds: "next request, this route only", steadyCalls: String(steady.coreCalls), demoteCalls, newToken: "yes", userSees: `403 here; routes without a max age still return ${plain.status}` });
  }

  {
    const fix = "A. Claim max age 5 s";
    const steady = await steadyCost(fix, "/fix-a5/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "none");
    const next = await hit(fix, "teammate, next request (claim < 5 s old)", "DELETE", "/fix-a5/projects/42", teammate);
    await sleep(6000);
    const later = await hit(fix, "teammate, after waiting 6 s", "DELETE", "/fix-a5/projects/42", teammate);
    expect(fix, "next request (claim < 5 s old)", 200, next.status);
    expect(fix, "after waiting 6 s", 403, later.status);
    summaries.push({ fix, nextRequest: String(next.status), afterRefresh: "-", accessEnds: `within 5 s (${later.status} after 6 s)`, steadyCalls: `${steady.coreCalls}, 2 once per 5 s`, demoteCalls, newToken: "on refetch", userSees: "403 once the claim is older than 5 s" });
  }

  {
    const fix = "B. Read roles from Core";
    const steady = await steadyCost(fix, "/fix-b/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "none");
    const next = await hit(fix, "teammate, next request", "DELETE", "/fix-b/projects/42", teammate);
    expect(fix, "next request", 403, next.status);
    expect(fix, "403 body: SDK invalid-claim format", "st-role", claimId(next.body));
    expect(fix, "Core calls per request", 1, steady.coreCalls);
    summaries.push({ fix, nextRequest: String(next.status), afterRefresh: "-", accessEnds: "next request, this route only", steadyCalls: String(steady.coreCalls), demoteCalls, newToken: "no", userSees: "403 on this route" });
  }

  {
    const fix = "C. Update sessions by handle";
    const steady = await steadyCost(fix, "/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "update-sessions");
    const next = await hit(fix, "teammate, next request (token already issued)", "DELETE", "/projects/42", teammate);
    await doRefresh(fix, teammate);
    const after = await hit(fix, "teammate, after refresh", "DELETE", "/projects/42", teammate);
    expect(fix, "next request (token already issued)", 200, next.status);
    expect(fix, "after refresh", 403, after.status);
    expect(fix, "Core calls at demotion (1 session)", 7, demoteCalls);
    summaries.push({ fix, nextRequest: String(next.status), afterRefresh: String(after.status), accessEnds: "next refresh, every route", steadyCalls: String(steady.coreCalls), demoteCalls, newToken: "no", userSees: "403 everywhere after the next refresh" });
  }

  {
    const fix = "D. Revoke + checkDatabase";
    const steady = await steadyCost(fix, "/fix-d/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "revoke");
    const next = await hit(fix, "teammate, next request (checkDatabase route)", "DELETE", "/fix-d/projects/42", teammate);
    const plain = await hit(fix, "teammate, same token on a route without checkDatabase", "DELETE", "/projects/42", teammate);
    const r = await doRefresh(fix, teammate);
    expect(fix, "next request (checkDatabase route)", 401, next.status);
    expect(fix, "same token, route without checkDatabase", 200, plain.status);
    expect(fix, "refresh", 401, r);
    summaries.push({ fix, nextRequest: String(next.status), afterRefresh: String(r), accessEnds: "next request on checkDatabase routes", steadyCalls: String(steady.coreCalls), demoteCalls, newToken: "no", userSees: `401, signs in again; other routes still return ${plain.status}` });
  }

  {
    // The combination the decision rule recommends: C on every demotion, B on the delete route.
    const fix = "C + B combined";
    const steady = await steadyCost(fix, "/fix-b/projects/42");
    const { teammate, demoteCalls } = await demotedTeammate(fix, "update-sessions");
    const next = await hit(fix, "teammate, next request (route with B)", "DELETE", "/fix-b/projects/42", teammate);
    const other = await hit(fix, "teammate, same token on a route without B", "DELETE", "/projects/42", teammate);
    await doRefresh(fix, teammate);
    const after = await hit(fix, "teammate, route without B, after refresh", "DELETE", "/projects/42", teammate);
    expect(fix, "next request (route with B)", 403, next.status);
    expect(fix, "route without B, before refresh", 200, other.status);
    expect(fix, "route without B, after refresh", 403, after.status);
    summaries.push({ fix, nextRequest: String(next.status), afterRefresh: String(after.status), accessEnds: "next request on B routes; next refresh elsewhere", steadyCalls: `${steady.coreCalls} on B routes, 0 elsewhere`, demoteCalls, newToken: "no", userSees: "403 on B routes now, everywhere after refresh" });
  }

  // Leave the teammate as an admin so every script can run again.
  await call("POST", "/admin/reset", admin, { email: env.teammateEmail });

  const header = await runHeader();
  const passed = checks.filter((k) => String(k.expected) === String(k.actual)).length;

  // Terminal output
  console.log(c.dim(header.line));
  printTable(
    "Four fixes, one demoted session",
    ["Fix", "Next request", "After refresh", "Access ends", "Core calls/request", "Calls at demotion", "New token"],
    summaries.map((s) => [s.fix, s.nextRequest, s.afterRefresh, s.accessEnds, s.steadyCalls, s.demoteCalls, s.newToken]),
    (v, row, col) => (col === 1 || col === 2 ? statusColor(v, true) : col === 0 ? c.bold(v) : v),
  );
  printTable(
    `Checks: ${passed} of ${checks.length} passed`,
    ["Fix", "Check", "Expected", "Actual", "Result"],
    checks.map((k) => [k.fix, k.what, k.expected, k.actual, String(k.expected) === String(k.actual) ? "PASS" : "FAIL"]),
    (v, _row, col) => (col === 4 ? (v === "PASS" ? c.green(v) : c.red(v)) : v),
  );
  if (process.argv.includes("--verbose")) {
    printTable("Every request", ["Fix", "Step", "Route", "Status", "Core calls", "New token"],
      steps.map((s) => [s.fix, s.step, s.route, s.status, s.coreCalls, s.newToken]));
  }

  // Results file
  const summaryMd = markdownTable(
    ["Fix", "Next request after demotion", "After a refresh", "When access ends", "Core calls per request (still admin)", "Core calls at demotion", "New access token on each request", "What the demoted user sees"],
    summaries.map((s) => [s.fix, s.nextRequest, s.afterRefresh, s.accessEnds, s.steadyCalls, s.demoteCalls, s.newToken, s.userSees]),
  );
  const checksMd = markdownTable(["Fix", "Check", "Expected", "Actual", "Result"],
    checks.map((k) => [k.fix, k.what, k.expected, k.actual, String(k.expected) === String(k.actual) ? "PASS" : "FAIL"]));
  const logMd = markdownTable(["Fix", "Step", "Route", "Status", "Core calls", "New access token"],
    steps.map((s) => [s.fix, s.step, s.route, s.status, s.coreCalls, s.newToken]));
  mkdirSync("results", { recursive: true });
  writeFileSync(
    "results/results.md",
    `# Four fixes, one demoted session\n\n${header.markdown}\n\n## Summary\n\n${summaryMd}\n\n## Checks (${passed} of ${checks.length} passed)\n\n${checksMd}\n\n## Every request\n\n${logMd}\n`,
  );
  console.log(`\nSaved to results/results.md`);
  if (passed !== checks.length) {
    console.error(c.red(`\n${checks.length - passed} check(s) failed: behaviour differs from the recorded results.`));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
