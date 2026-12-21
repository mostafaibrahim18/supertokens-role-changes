import { readFileSync } from "node:fs";

// Describes the environment a run was made in, so every results file says what produced it.
const CORE = process.env.CORE_URI ?? "http://localhost:3567";

function sdkVersion(): string {
  // The package's exports map hides package.json, so read the installed copy directly.
  const pkg = JSON.parse(readFileSync("node_modules/supertokens-node/package.json", "utf8")) as { version: string };
  return pkg.version;
}

function coreImage(): string {
  const compose = readFileSync("docker-compose.yml", "utf8");
  const tag = compose.match(/supertokens-postgresql:([\w.]+)/)?.[1];
  return tag ? `supertokens-postgresql:${tag}` : "unknown";
}

async function coreApiVersions(): Promise<string> {
  try {
    const res = await fetch(`${CORE}/apiversion`);
    const { versions } = (await res.json()) as { versions: string[] };
    const newest = versions.sort((a, b) => Number(a.split(".")[0]) - Number(b.split(".")[0]) || Number(a.split(".")[1]) - Number(b.split(".")[1])).at(-1);
    return `up to ${newest}`;
  } catch {
    return "unavailable";
  }
}

export async function runHeader() {
  const fields = {
    run: new Date().toISOString(),
    core: `${coreImage()} (Core API ${await coreApiVersions()})`,
    sdk: `supertokens-node ${sdkVersion()}`,
    node: `Node.js ${process.version}`,
  };
  return {
    line: `Run ${fields.run} · ${fields.core} · ${fields.sdk} · ${fields.node}`,
    markdown: `- Run: ${fields.run}\n- Core image: ${fields.core}\n- SDK: ${fields.sdk}\n- Runtime: ${fields.node}`,
  };
}
