import { DurableObject } from "cloudflare:workers";
import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";
import type { TownMotion } from "../app/town-controls";
import { activityFor, activityQuery, bubbleQuery, handleTownCommand, motionQuery, speechQuery, type ActivityRow } from "../app/server/town-command";
import { parseScreenSettings } from "../app/screen-settings";
import { imagePrefix, readJsonBody, readSubmission } from "../app/server/read-submission";
import { screenDoodle } from "../app/server/screen-doodle";
import type { FreehandLandmarks } from "../app/freehand-landmarks";
import type { TownMessage, TownUpdate } from "../app/town-live";
import { hash, isHost, privateHeaders, sameOrigin, sessionToken } from "./host-auth";
import { catchUp, characterFor, latestCharacters, latestSequence, readCamera, reviewItems, type CharacterRow, type Publication } from "./town-store";

type Decision = { status: "approved" | "review" | "rejected"; reason?: string };
type Subscriber = { send: (message: TownUpdate) => void };
export class TownRoom extends DurableObject<Env> {
  private readonly subscribers = new Set<Subscriber>();
  private writes = Promise.resolve();

  private serialize<T>(operation: () => Promise<T>) {
    const next = this.writes.then(operation);
    this.writes = next.then(() => undefined, () => undefined);
    return next;
  }

  private publish(update: TownUpdate) {
    for (const subscriber of this.subscribers) subscriber.send(update);
  }

  private async decide(event: string, id: string, decision: Decision, automatic: boolean, landmarks?: FreehandLandmarks) {
    return this.serialize(async () => {
      const change = this.env.DB.prepare(`
        UPDATE doodle_submissions SET status = ?, reason = ?, landmarks = COALESCE(?, landmarks)
        WHERE event = ? AND id = ? AND (status = 'pending' OR (status = 'review' AND ? = 0))
        RETURNING id, event, name, rig, landmarks, control_hash IS NOT NULL AS controllable
      `).bind(decision.status, decision.reason ?? "", landmarks ? JSON.stringify(landmarks) : null, event, id, automatic ? 1 : 0);
      const query = [change];
      if (decision.status === "approved") {
        query.push(this.env.DB.prepare(`
          INSERT INTO town_publications(event, submission_id)
          SELECT event, id FROM doodle_submissions WHERE event = ? AND id = ? AND status = 'approved'
          ON CONFLICT(submission_id) DO NOTHING RETURNING sequence
        `).bind(event, id));
      }
      const [result, publication] = await this.env.DB.batch<CharacterRow | { sequence: number }>(query);
      const row = result.results[0];
      if (!row || !("id" in row)) return false;
      const character = characterFor(row);
      const entry = publication?.results[0];
      if (entry && "sequence" in entry) this.publish({ type: "character", character, sequence: entry.sequence });
      this.publish({
        type: "review", id,
        item: decision.status === "review" ? { character, status: "review", reason: decision.reason ?? "" } : null,
      });
      return true;
    });
  }

  async submit(event: string, request: Request) {
    const submission = await readSubmission(request).catch(() => null);
    if (!submission) return Response.json({ error: "Send a character name and a smaller drawing." }, { status: 400 });
    const id = crypto.randomUUID();
    const controlToken = randomBytes(32).toString("hex");
    const key = "events/" + event + "/characters/" + id + ".png";
    const artwork = Buffer.from(submission.image.slice(imagePrefix.length), "base64");

    await this.env.ARTWORK.put(key, artwork, { httpMetadata: { contentType: "image/png" } });
    try {
      await this.env.DB.prepare(`
        INSERT INTO doodle_submissions(id,event,name,image_key,rig,created_at,control_hash) VALUES (?,?,?,?,?,?,?)
      `).bind(id, event, submission.name, key, submission.rig ?? null, Date.now(), hash(controlToken)).run();
    } catch (error) {
      await this.env.ARTWORK.delete(key).catch(() => {});
      throw error;
    }

    const { decision, landmarks } = await screenDoodle({ id, ...submission }, {
      apiKey: this.env.SOCLAAS_API_KEY, baseUrl: this.env.SOCLAAS_BASE_URL, model: this.env.SOCLAAS_VISION_MODEL,
    });
    const accepted = await this.decide(event, id, decision, true, landmarks);
    const status = accepted ? decision.status : await this.env.DB.prepare("SELECT status FROM doodle_submissions WHERE id = ?")
      .bind(id).first<string>("status");
    return Response.json({ id, name: submission.name, status, landmarks: accepted ? landmarks : undefined, controlToken }, { status: 201, headers: privateHeaders });
  }

  async moderate(event: string, request: Request) {
    if (!sameOrigin(request) || !await isHost(this.env, sessionToken(request))) {
      return Response.json({ error: "Sign in to review drawings." }, { status: 401 });
    }
    const body = await readJsonBody(request, 4096).catch(() => null);
    const { id, action } = (body ?? {}) as { id?: unknown; action?: unknown };
    if (typeof id !== "string" || !/^[\da-f-]{36}$/.test(id) || (action !== "approve" && action !== "reject")) {
      return Response.json({ error: "Choose a drawing and a review decision." }, { status: 400 });
    }
    const decided = await this.decide(event, id, { status: action === "approve" ? "approved" : "rejected" }, false);
    if (!decided) return Response.json({ error: "This drawing has already been reviewed." }, { status: 409 });
    return Response.json({ ok: true }, { headers: privateHeaders });
  }

  async activity(event: string, request: Request) {
    if (!sameOrigin(request)) return new Response(null, { status: 403 });
    const db = this.env.DB;
    return handleTownCommand(request, {
      owner: (id, digest) => db.prepare("SELECT name, status FROM doodle_submissions WHERE event = ? AND id = ? AND control_hash = ?")
        .bind(event, id, digest).first<{ name: string; status: string }>(),
      move: (id, next) => this.serialize(async () => {
        const row = await db.prepare("SELECT motion FROM town_player_states WHERE event = ? AND id = ?")
          .bind(event, id).first<{ motion: string | null }>();
        const motion = next(row?.motion ? JSON.parse(row.motion) as TownMotion : undefined);
        if (!motion) return null;
        await db.prepare(motionQuery).bind(event, id, JSON.stringify(motion)).run();
        this.publish({ type: "activity", activity: { id, motion } });
        return motion;
      }),
      reserveSpeech: async (id, until, now) => !!await db.prepare(speechQuery).bind(event, id, until, now).first(),
      speak: (id, bubble, reservation) => this.serialize(async () => {
        const saved = await db.prepare(bubbleQuery).bind(JSON.stringify(bubble), event, id, reservation).first();
        if (!saved) return false;
        this.publish({ type: "activity", activity: { id, bubble } });
        return true;
      }),
    }, { apiKey: this.env.SOCLAAS_API_KEY, baseUrl: this.env.SOCLAAS_BASE_URL, model: this.env.SOCLAAS_VISION_MODEL });
  }

  async setCamera(event: string, request: Request) {
    if (!sameOrigin(request) || !await isHost(this.env, sessionToken(request))) {
      return Response.json({ error: "Sign in to change screen settings." }, { status: 401 });
    }
    const settings = parseScreenSettings(await readJsonBody(request, 4096).catch(() => null));
    if (!settings) return Response.json({ error: "Choose a camera mode and enter a valid interval." }, { status: 400 });
    return this.serialize(async () => {
      await this.env.DB.prepare(`
        INSERT INTO event_screen_settings VALUES (?, ?)
        ON CONFLICT(event) DO UPDATE SET settings = excluded.settings
      `).bind(event, JSON.stringify(settings)).run();
      this.publish({ type: "settings", settings });
      return Response.json(settings, { headers: privateHeaders });
    });
  }

  async streamTown(event: string, host: boolean, token: string | undefined, lastId: string | null) {
    if (host && !await isHost(this.env, token)) return new Response(null, { status: 401 });
    return this.serialize(async () => {
      const current = await latestSequence(this.env.DB, event);
      const snapshot: TownMessage = {
        type: "snapshot",
        characters: await latestCharacters(this.env.DB, event),
        settings: await readCamera(this.env.DB, event),
        activities: (await this.env.DB.prepare(activityQuery).bind(event, event).all<ActivityRow>()).results.map(activityFor),
        ...(host ? { review: await reviewItems(this.env.DB, event) } : {}),
      };
      const resume = lastId !== null && /^\d+$/.test(lastId) ? Number(lastId) : NaN;
      const replay: Publication[] = [];
      if (Number.isSafeInteger(resume) && resume >= 0 && resume < current) {
        let cursor = resume;
        while (cursor < current) {
          const batch = await catchUp(this.env.DB, event, cursor, current);
          if (!batch.length) break;
          replay.push(...batch);
          cursor = batch[batch.length - 1].sequence;
        }
      }

      let stop: () => void = () => {};
      const stream = new ReadableStream({
        type: "bytes",
        start: (controller) => {
          const encoder = new TextEncoder();
          let stopped = false;
          let privateDelivery = Promise.resolve();
          const send = (message: TownMessage, sequence?: number) => {
            if (stopped) return;
            const id = sequence === undefined ? "" : "id: " + sequence + "\n";
            const payload = message.type === "snapshot" || message.type === "activity" ? { ...message, serverTime: Date.now() } : message;
            controller.enqueue(encoder.encode(id + "data: " + JSON.stringify(payload) + "\n\n"));
          };
          const subscriber: Subscriber = {
            send: (update) => {
              if (update.type === "review" && !host) return;
              if ((controller.desiredSize ?? 0) < -262_144) return stop();
              if (update.type !== "review") {
                send(update, update.type === "character" ? update.sequence : undefined);
                return;
              }
              privateDelivery = privateDelivery
                .then(async () => { if (await isHost(this.env, token)) send(update); else stop(); })
                .catch(stop);
              this.ctx.waitUntil(privateDelivery);
            },
          };
          const heartbeat = setInterval(() => {
            if (stopped) return;
            if ((controller.desiredSize ?? 0) < -262_144) return stop();
            controller.enqueue(encoder.encode(": heartbeat\n\n"));
          }, 15_000);
          stop = () => {
            if (stopped) return;
            stopped = true;
            this.subscribers.delete(subscriber);
            clearInterval(heartbeat);
            try { controller.close(); } catch { /* A cancelled stream has already closed. */ }
          };
          for (const update of replay) send(update, update.sequence);
          send(snapshot, current);
          this.subscribers.add(subscriber);
        },
        cancel: () => stop(),
      });

      return new Response(stream, { headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "private, no-cache, no-transform",
        "X-Accel-Buffering": "no",
      } });
    });
  }
}
