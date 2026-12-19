import type { NextRequest } from "next/server";
import type { TownMotion } from "../../../../town-controls";
import { sameOrigin } from "../../../../server/admin-request";
import { database } from "../../../../server/admin-store";
import { cloudBackend } from "../../../../server/cloud-backend";
import { publishTownUpdate } from "../../../../server/town-channel";
import { bubbleQuery, handleTownCommand, motionQuery, speechQuery } from "../../../../server/town-command";
import { findLocalEvent } from "../../../../server/town-events";

export async function POST(request: NextRequest, context: RouteContext<"/api/events/[event]/activity">) {
  const remote = await cloudBackend(request);
  if (remote) return remote;
  const { event } = await context.params;
  if (!await findLocalEvent(event)) return new Response(null, { status: 404 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const db = database();
  return handleTownCommand(request, {
    async owner(id, digest) {
      const row = db.prepare(`SELECT json_extract(s.character, '$.name') AS name, s.status
        FROM doodle_submissions s JOIN town_player_owners o ON s.id = o.id AND s.event = o.event
        WHERE s.event = ? AND s.id = ? AND o.control_hash = ?`).get(event, id, digest);
      return row ? { name: String(row.name), status: String(row.status) } : null;
    },
    async move(id, next) {
      const row = db.prepare("SELECT motion FROM town_player_states WHERE event = ? AND id = ?").get(event, id);
      const motion = next(row?.motion ? JSON.parse(String(row.motion)) as TownMotion : undefined);
      if (!motion) return null;
      db.prepare(motionQuery).run(event, id, JSON.stringify(motion));
      publishTownUpdate(event, { type: "activity", activity: { id, motion } });
      return motion;
    },
    async reserveSpeech(id, until, now) {
      return !!db.prepare(speechQuery).get(event, id, until, now);
    },
    async speak(id, bubble, reservation) {
      if (!db.prepare(bubbleQuery).get(JSON.stringify(bubble), event, id, reservation)) return false;
      publishTownUpdate(event, { type: "activity", activity: { id, bubble } });
      return true;
    },
  }, { apiKey: process.env.SOCLAAS_API_KEY, baseUrl: process.env.SOCLAAS_BASE_URL, model: process.env.SOCLAAS_VISION_MODEL });
}
