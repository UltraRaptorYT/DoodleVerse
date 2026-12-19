import { cloudBackend } from "../../../../server/cloud-backend";
import type { NextRequest } from "next/server";
import { findLocalEvent } from "../../../../server/town-events";
import { adminCookie, isAdmin } from "../../../../server/admin-store";
import { privateHeaders, sameOrigin } from "../../../../server/admin-request";
import { decideSubmission } from "../../../../server/submissions";

export async function PUT(request: NextRequest, context: RouteContext<"/api/events/[event]/moderation">) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  const { event } = await context.params;
  if (!await findLocalEvent(event)) return Response.json({ error: "Event not found." }, { status: 404 });
  if (!sameOrigin(request) || !isAdmin(request.cookies.get(adminCookie)?.value)) {
    return Response.json({ error: "Sign in to review drawings." }, { status: 401 });
  }
  const { id, action } = await request.json().catch(() => null) ?? {};
  if (typeof id !== "string" || !/^[\da-f-]{36}$/.test(id) || (action !== "approve" && action !== "reject")) {
    return Response.json({ error: "Choose a drawing and a review decision." }, { status: 400 });
  }
  const decided = decideSubmission(event, id, { status: action === "approve" ? "approved" : "rejected" }, false);
  if (!decided) return Response.json({ error: "This drawing has already been reviewed." }, { status: 409 });
  return Response.json({ ok: true }, { headers: privateHeaders });
}
