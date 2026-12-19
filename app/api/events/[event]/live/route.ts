import { cloudBackend } from "../../../../server/cloud-backend";
import type { NextRequest } from "next/server";
import { findLocalEvent } from "../../../../server/town-events";
import type { TownMessage } from "../../../../town-live";
import { adminCookie, database, isAdmin, readScreenSettings } from "../../../../server/admin-store";
import { latestCharacters, latestSequence, legacyCharacters, publicationsAfter, reviewQueue } from "../../../../server/submissions";
import { subscribeToTown } from "../../../../server/town-channel";
import { activityFor, activityQuery, type ActivityRow } from "../../../../server/town-command";

export async function GET(request: NextRequest, context: RouteContext<"/api/events/[event]/live">) {
  const remote = await cloudBackend(request);
  if (remote) return remote;

  const { event } = await context.params;
  if (!await findLocalEvent(event)) return new Response(null, { status: 404 });

  const host = request.nextUrl.searchParams.get("host") === "1";
  const token = request.cookies.get(adminCookie)?.value;
  if (host && !isAdmin(token)) return new Response(null, { status: 401 });
  const legacy = await legacyCharacters(event);
  const lastId = request.headers.get("Last-Event-ID");
  const resumeFrom = lastId !== null && /^\d+$/.test(lastId) ? Number(lastId) : NaN;
  const encoder = new TextEncoder();
  let close: () => void = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (request.signal.aborted) {
        controller.close();
        return;
      }
      let stopped = false;

      function send(message: TownMessage, sequence?: number) {
        if (stopped) return;
        const id = sequence === undefined ? "" : "id: " + sequence + "\n";
        const payload = message.type === "snapshot" || message.type === "activity" ? { ...message, serverTime: Date.now() } : message;
        controller.enqueue(encoder.encode(id + "data: " + JSON.stringify(payload) + "\n\n"));
      }

      const current = latestSequence(event);
      if (Number.isSafeInteger(resumeFrom) && resumeFrom >= 0 && resumeFrom < current) {
        let sequence = resumeFrom;
        while (sequence < current) {
          const batch = publicationsAfter(event, sequence, 50);
          if (!batch.length) break;
          for (const publication of batch) send(publication, publication.sequence);
          sequence = batch[batch.length - 1].sequence;
        }
      }
      send({
        type: "snapshot",
        characters: latestCharacters(event, legacy),
        settings: readScreenSettings(event),
        activities: (database().prepare(activityQuery).all(event, event) as ActivityRow[]).map(activityFor),
        ...(host ? { review: reviewQueue(event) } : {}),
      }, current);

      const unsubscribe = subscribeToTown(event, (update) => {
        if (host && !isAdmin(token)) return close();
        if (update.type === "review" && !host) return;
        send(update, update.type === "character" ? update.sequence : undefined);
      });

      const heartbeat = setInterval(() => {
        if (host && !isAdmin(token)) return close();
        if (!stopped) controller.enqueue(encoder.encode(": heartbeat\n\n"));
      }, 15_000);

      close = () => {
        if (stopped) return;
        stopped = true;
        clearInterval(heartbeat);
        unsubscribe();
        request.signal.removeEventListener("abort", close);
        controller.close();
      };
      request.signal.addEventListener("abort", close, { once: true });
    },
    cancel() {
      try { close(); } catch { /* The stream has already been cancelled. */ }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
