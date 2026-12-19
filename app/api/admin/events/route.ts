import type { NextRequest } from "next/server";
import { parseTownEvent } from "../../../events";
import { privateHeaders, sameOrigin } from "../../../server/admin-request";
import { adminCookie, isAdmin } from "../../../server/admin-store";
import { cloudBackend } from "../../../server/cloud-backend";
import { readJsonBody } from "../../../server/read-submission";
import { createLocalEvent, listLocalEvents } from "../../../server/town-events";

export async function GET(request: NextRequest) {
  const remote = await cloudBackend(request);
  if (remote) return remote;
  if (!isAdmin(request.cookies.get(adminCookie)?.value)) return new Response(null, { status: 401, headers: privateHeaders });
  return Response.json(await listLocalEvents(), { headers: privateHeaders });
}

export async function POST(request: NextRequest) {
  const remote = await cloudBackend(request);
  if (remote) return remote;
  if (!sameOrigin(request) || !isAdmin(request.cookies.get(adminCookie)?.value)) {
    return Response.json({ error: "Sign in to create an event." }, { status: 401, headers: privateHeaders });
  }
  const event = parseTownEvent(await readJsonBody(request, 2048).catch(() => null));
  if (!event) return Response.json({ error: "Enter an event name and an available ID using lowercase letters, numbers, or hyphens." }, { status: 400, headers: privateHeaders });
  if (!await createLocalEvent(event)) return Response.json({ error: "That event ID is already in use." }, { status: 409, headers: privateHeaders });
  return Response.json(event, { status: 201, headers: privateHeaders });
}
