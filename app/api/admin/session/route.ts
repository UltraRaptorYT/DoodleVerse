import { cloudBackend } from "../../../server/cloud-backend";
import { NextResponse, type NextRequest } from "next/server";
import {
  adminConfigured, adminCookie, createSession, deleteSession,
  isAdmin, permitLoginAttempt, sessionSeconds, verifyPassword,
} from "../../../server/admin-store";
import { validAdminPassword } from "../../../server/host-password";
import { privateHeaders, sameOrigin } from "../../../server/admin-request";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: privateHeaders });
}

export async function GET(request: NextRequest) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  const token = request.cookies.get(adminCookie)?.value;
  const configured = adminConfigured();
  return reply({ configured, authenticated: isAdmin(token) });
}

export async function POST(request: NextRequest) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  if (!sameOrigin(request)) return reply({ error: "Open the admin page on this server." }, 403);

  if (!adminConfigured()) return reply({ error: "Set ADMIN_PASSWORD on the backend to enable host sign-in." }, 503);
  const { password } = await request.json().catch(() => null) ?? {};
  if (!validAdminPassword(password)) {
    return reply({ error: "Enter your host password (up to 128 characters)." }, 400);
  }

  if (!permitLoginAttempt()) return reply({ error: "Too many attempts. Try again in a minute." }, 429);
  if (!await verifyPassword(password)) return reply({ error: "Incorrect password." }, 401);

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
