import { cloudBackend } from "../../../server/cloud-backend";
import { NextResponse, type NextRequest } from "next/server";
import {
  adminConfigured, adminCookie, createPassword, createSession, deleteSession,
  isAdmin, permitLoginAttempt, prepareSetupKey, sessionSeconds, verifyPassword,
} from "../../../server/admin-store";
import { privateHeaders, sameOrigin } from "../../../server/admin-request";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: privateHeaders });
}

export async function GET(request: NextRequest) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  const token = request.cookies.get(adminCookie)?.value;
  const configured = adminConfigured();
  if (!configured) prepareSetupKey();
  return reply({ configured, authenticated: isAdmin(token) });
}

export async function POST(request: NextRequest) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  if (!sameOrigin(request)) return reply({ error: "Open the admin page on this server." }, 403);

  const { password, setupKey } = await request.json().catch(() => null) ?? {};
  if (typeof password !== "string" || password.length < 10 || password.length > 128) {
    return reply({ error: "Enter a password between 10 and 128 characters." }, 400);
  }

  const configured = adminConfigured();
  if (configured && !permitLoginAttempt()) return reply({ error: "Too many attempts. Try again in a minute." }, 429);

  const valid = configured ? await verifyPassword(password)
    : typeof setupKey === "string" && setupKey.length === 48 && await createPassword(setupKey.trim(), password);
  if (!valid) return reply({ error: configured ? "Incorrect password." : "The setup key did not match." }, 401);

  const response = reply({ configured: true, authenticated: true });
  response.cookies.set(adminCookie, createSession(), {
    httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "strict", path: "/", maxAge: sessionSeconds,
  });
  return response;
}

export async function DELETE(request: NextRequest) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  if (!sameOrigin(request)) return reply({ error: "Open the admin page on this server." }, 403);
  deleteSession(request.cookies.get(adminCookie)?.value);
  const response = reply({ configured: adminConfigured(), authenticated: false });
  response.cookies.delete(adminCookie);
  return response;
}
