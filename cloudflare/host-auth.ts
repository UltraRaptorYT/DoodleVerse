import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { frontendOriginHeader } from "../app/cloud-protocol";
import { readJsonBody } from "../app/server/read-submission";
import { adminSessionHash, equalAdminPassword, validAdminPassword } from "../app/server/host-password";

const cookieName = "doodleverse_admin";
const sessionSeconds = 12 * 60 * 60;
const deriveKey = promisify(scrypt);
export const privateHeaders = { "Cache-Control": "private, no-store" };

export function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function matchesSecret(expected: string | undefined, value: string | null) {
  return !!expected && !!value && timingSafeEqual(Buffer.from(hash(expected), "hex"), Buffer.from(hash(value), "hex"));
}

export function sameOrigin(request: Request) {
  const frontend = request.headers.get(frontendOriginHeader);
  return !!frontend && request.headers.get("Origin") === frontend;
}

export function sessionToken(request: Request) {
  const match = request.headers.get("Cookie")?.match(new RegExp("(?:^|;\\s*)" + cookieName + "=([0-9a-f]{64})(?:;|$)"));
  return match?.[1];
}

export async function isHost(env: Pick<Env, "DB" | "ADMIN_PASSWORD">, token: string | undefined) {
  if (!token) return false;
  return !!await env.DB.prepare("SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(adminSessionHash(token, env.ADMIN_PASSWORD), Date.now()).first();
}

export async function hostSession(request: Request, env: Env) {
  const db = env.DB;
  const token = sessionToken(request);
  const json = (body: object, status = 200, cookie?: string) => Response.json(body, {
    status, headers: { ...privateHeaders, ...(cookie ? { "Set-Cookie": cookie } : {}) },
  });
  const cookie = (value: string, maxAge: number) => (
    cookieName + "=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + maxAge
    + (request.headers.get(frontendOriginHeader)?.startsWith("https://") ? "; Secure" : "")
  );
  const passwordSecret = env.ADMIN_PASSWORD;
  const credentials = passwordSecret ? null : await db.prepare("SELECT salt, password_hash FROM admin_credentials WHERE id = 1")
    .first<{ salt: string; password_hash: string }>();
  const configured = validAdminPassword(passwordSecret) || !!credentials;
  if (request.method === "GET") {
    return json({ configured, authenticated: await isHost(env, token), cloud: true });
  }
  if (!sameOrigin(request)) return json({ error: "Open the admin page on this server." }, 403);
  if (request.method === "DELETE") {
    if (token) await db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(adminSessionHash(token, passwordSecret)).run();
    return json({ configured, authenticated: false, cloud: true }, 200, cookie("", 0));
  }
  if (request.method !== "POST") return new Response(null, { status: 405 });

  if (!configured) return json({ error: "Set ADMIN_PASSWORD on the Worker to enable host sign-in." }, 503);
  const body = await readJsonBody(request, 4096).catch(() => null);
  const { password } = (body ?? {}) as { password?: unknown };
  if (!validAdminPassword(password)) {
    return json({ error: "Enter your host password (up to 128 characters)." }, 400);
  }
  const now = Date.now();
  const cutoff = now - 60_000;
  const attempt = await db.prepare(`
    INSERT INTO login_window VALUES (1, ?, 1)
    ON CONFLICT(id) DO UPDATE SET attempts = CASE WHEN started_at <= ? THEN 1 ELSE attempts + 1 END,
      started_at = CASE WHEN started_at <= ? THEN excluded.started_at ELSE started_at END
    WHERE started_at <= ? OR attempts < 8
    RETURNING attempts
  `).bind(now, cutoff, cutoff, cutoff).first();
  if (!attempt) return json({ error: "Too many attempts. Try again in a minute." }, 429);

  let valid = passwordSecret ? equalAdminPassword(passwordSecret, password) : false;
  if (credentials) {
    const candidate = await deriveKey(password, credentials.salt, 64) as Buffer;
    valid = timingSafeEqual(candidate, Buffer.from(credentials.password_hash, "hex"));
  }
  if (!valid) return json({ error: "Incorrect password." }, 401);

  const next = randomBytes(32).toString("hex");
  await db.batch([
    db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").bind(now),
    db.prepare("DELETE FROM login_window WHERE id = 1"),
    db.prepare("INSERT INTO admin_sessions VALUES (?, ?)").bind(adminSessionHash(next, passwordSecret), now + sessionSeconds * 1000),
  ]);
  return json({ configured: true, authenticated: true }, 200, cookie(next, sessionSeconds));
}
