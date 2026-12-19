import { cloudBackend } from "../../../../server/cloud-backend";
import { type NextRequest } from "next/server";
import { findLocalEvent } from "../../../../server/town-events";
import { parseScreenSettings } from "../../../../screen-settings";
import { adminCookie, isAdmin, readScreenSettings, writeScreenSettings } from "../../../../server/admin-store";
import { privateHeaders, sameOrigin } from "../../../../server/admin-request";
import { publishTownUpdate } from "../../../../server/town-channel";

type Context = RouteContext<"/api/events/[event]/screen-settings">;

export async function GET(request: NextRequest, context: Context) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  const { event } = await context.params;
  if (!await findLocalEvent(event)) return Response.json({ error: "Event not found." }, { status: 404 });
  return Response.json(readScreenSettings(event), { headers: privateHeaders });
}

export async function PUT(request: NextRequest, context: Context) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  const { event } = await context.params;
  if (!await findLocalEvent(event)) return Response.json({ error: "Event not found." }, { status: 404 });
  if (!sameOrigin(request) || !isAdmin(request.cookies.get(adminCookie)?.value)) {
    return Response.json({ error: "Sign in to change screen settings." }, { status: 401 });
  }
  const settings = parseScreenSettings(await request.json().catch(() => null));
  if (!settings) return Response.json({ error: "Choose a camera mode and enter a valid interval." }, { status: 400 });

  writeScreenSettings(event, settings);
  publishTownUpdate(event, { type: "settings", settings });
  return Response.json(settings, { headers: privateHeaders });
}
