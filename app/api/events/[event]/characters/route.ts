import { cloudBackend } from "../../../../server/cloud-backend";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Character } from "../../../../events";
import { findLocalEvent } from "../../../../server/town-events";
import { screenDoodle } from "../../../../server/screen-doodle";
import { decideSubmission, latestCharacters, legacyCharacters, saveSubmission, submissionStatus } from "../../../../server/submissions";

import { readSubmission } from "../../../../server/read-submission";

export async function GET(request: Request, context: RouteContext<"/api/events/[event]/characters">) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  const { event } = await context.params;
  if (!await findLocalEvent(event)) return Response.json({ error: "Event not found." }, { status: 404 });

  const characters = latestCharacters(event, await legacyCharacters(event));
  const etag = '"' + createHash("sha256").update(characters.map(({ id }) => id).join(",")).digest("hex") + '"';
  const headers = { ETag: etag, "Cache-Control": "private, no-cache" };
  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });

  return Response.json(characters, { headers });
}

export async function POST(request: Request, context: RouteContext<"/api/events/[event]/characters">) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  const { event } = await context.params;
  if (!await findLocalEvent(event)) return Response.json({ error: "Event not found." }, { status: 404 });

  const submission = await readSubmission(request).catch(() => null);
  if (!submission) return Response.json({ error: "Send a character name and a smaller drawing." }, { status: 400 });

  const controlToken = randomBytes(32).toString("hex");
  const character: Character = { id: randomUUID(), ...submission, controllable: true };
  saveSubmission(event, character, controlToken);
  const { decision, landmarks } = await screenDoodle(character, {
    apiKey: process.env.SOCLAAS_API_KEY, baseUrl: process.env.SOCLAAS_BASE_URL, model: process.env.SOCLAAS_VISION_MODEL,
  });
  const accepted = decideSubmission(event, character.id, decision, true, landmarks);
  const status = accepted ? decision.status : submissionStatus(event, character.id);
  return Response.json({ id: character.id, name: character.name, status, landmarks: accepted ? landmarks : undefined, controlToken },
    { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
