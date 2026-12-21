import "dotenv/config";

// A tiny HTTP client that plays the part of a signed-in browser tab, using header-based tokens.
export const API = process.env.API_DOMAIN ?? "http://localhost:3001";

export type Tokens = { accessToken: string; refreshToken: string };
export type CallResult = { status: number; coreCalls: number; corePaths: string; newAccessToken?: string; body: unknown };

const AUTH_MODE = { "st-auth-mode": "header" };

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function signIn(email: string, password: string): Promise<Tokens> {
  const res = await fetch(`${API}/auth/signin`, {
    method: "POST",
    headers: { "content-type": "application/json", rid: "emailpassword", ...AUTH_MODE },
    body: JSON.stringify({ formFields: [{ id: "email", value: email }, { id: "password", value: password }] }),
  });
  const body = (await readBody(res)) as { status?: string };
  const accessToken = res.headers.get("st-access-token");
  const refreshToken = res.headers.get("st-refresh-token");
  if (!res.ok || body?.status !== "OK" || !accessToken || !refreshToken) {
    throw new Error(`sign in failed for ${email}: HTTP ${res.status} ${JSON.stringify(body)}`);
  }
  return { accessToken, refreshToken };
}

export async function call(method: string, path: string, tokens: Tokens, json?: unknown): Promise<CallResult> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${tokens.accessToken}`,
      ...AUTH_MODE,
      ...(json === undefined ? {} : { "content-type": "application/json" }),
    },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const newAccessToken = res.headers.get("st-access-token") ?? undefined;
  if (newAccessToken) tokens.accessToken = newAccessToken; // a real frontend SDK would do the same
  return {
    status: res.status,
    coreCalls: Number(res.headers.get("x-core-calls") ?? NaN),
    corePaths: res.headers.get("x-core-paths") ?? "",
    newAccessToken,
    body: await readBody(res),
  };
}

export async function refresh(tokens: Tokens): Promise<{ status: number; coreCalls: number }> {
  const res = await fetch(`${API}/auth/session/refresh`, {
    method: "POST",
    headers: { authorization: `Bearer ${tokens.refreshToken}`, ...AUTH_MODE },
  });
  const access = res.headers.get("st-access-token");
  const refreshToken = res.headers.get("st-refresh-token");
  if (access) tokens.accessToken = access;
  if (refreshToken) tokens.refreshToken = refreshToken;
  await res.text();
  return { status: res.status, coreCalls: Number(res.headers.get("x-core-calls") ?? NaN) };
}

// Reads the access token payload without verifying it, to show which roles it carries.
export function decodePayload(accessToken: string): Record<string, unknown> {
  const part = accessToken.split(".")[1];
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

export function rolesInToken(accessToken: string): unknown {
  const p = decodePayload(accessToken) as { "st-role"?: { v?: unknown; t?: number } };
  return p["st-role"];
}
