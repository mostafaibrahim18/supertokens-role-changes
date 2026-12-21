import "dotenv/config";

// Confirms the local Core is up (waiting up to 60 s for it to start),
// and optionally that the public demo Core refuses role creation.
const CORE = process.env.CORE_URI ?? "http://localhost:3567";

async function waitForCore(): Promise<Response> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      const res = await fetch(`${CORE}/hello`);
      if (res.ok) return res;
    } catch {
      // Core is still starting
    }
    if (Date.now() > deadline) throw new Error(`Core at ${CORE} did not answer within 60 s`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function main() {
  const hello = await waitForCore();
  console.log(`local Core ${CORE}/hello -> ${hello.status} ${(await hello.text()).trim()}`);
  const api = await fetch(`${CORE}/apiversion`);
  console.log(`local Core /apiversion -> ${api.status} ${(await api.text()).trim()}`);

  if (process.argv.includes("--try-demo")) {
    const res = await fetch("https://try.supertokens.com/recipe/role", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: `probe-${Date.now()}`, permissions: [] }),
    });
    console.log(`try.supertokens.com PUT /recipe/role -> ${res.status} ${(await res.text()).trim().slice(0, 200)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
