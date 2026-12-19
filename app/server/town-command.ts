import { createHash } from "node:crypto";
import { bubbleSeconds, motionPoint, parseTownCommand, spawnPoint, type TownActivityState, type TownBubble, type TownMotion } from "../town-controls";
import { readJsonBody } from "./read-submission";
import { screenDialogue } from "./screen-doodle";

export type ActivityRow = { id: string; motion: string | null; bubble: string | null };
export const activityQuery = `SELECT id, motion, bubble FROM town_player_states WHERE event = ? AND id IN (
  SELECT submission_id FROM town_publications WHERE event = ? ORDER BY sequence DESC LIMIT 30)`;
export const motionQuery = `INSERT INTO town_player_states (event, id, motion) VALUES (?, ?, ?)
  ON CONFLICT(event, id) DO UPDATE SET motion = excluded.motion`;
export const bubbleQuery = "UPDATE town_player_states SET bubble = ? WHERE event = ? AND id = ? AND next_speech_at = ? RETURNING id";
export const speechQuery = `INSERT INTO town_player_states (event, id, next_speech_at) VALUES (?, ?, ?)
  ON CONFLICT(event, id) DO UPDATE SET next_speech_at = excluded.next_speech_at
  WHERE town_player_states.next_speech_at <= ? RETURNING id`;

export function activityFor(row: ActivityRow): TownActivityState {
  const bubble = row.bubble ? JSON.parse(row.bubble) as TownBubble : undefined;
  return { id: row.id, motion: row.motion ? JSON.parse(row.motion) as TownMotion : undefined,
    bubble: bubble && bubble.until > Date.now() ? bubble : undefined };
}

type Effects = {
  owner: (id: string, digest: string) => Promise<{ name: string; status: string } | null>;
  move: (id: string, next: (current?: TownMotion) => TownMotion | undefined) => Promise<TownMotion | null>;
  reserveSpeech: (id: string, until: number, now: number) => Promise<boolean>;
  speak: (id: string, bubble: TownBubble, reservation: number) => Promise<boolean>;
};

export async function handleTownCommand(request: Request, effects: Effects, provider: Parameters<typeof screenDialogue>[2]) {
  const headers = { "Cache-Control": "private, no-store" };
  const failure = (error: string, status: number) => Response.json({ error }, { status, headers });
  const command = parseTownCommand(await readJsonBody(request, 2048).catch(() => null));
  if (!command) return failure("Choose a character and enter a valid move or message.", 400);
  const owner = await effects.owner(command.id, createHash("sha256").update(command.token).digest("hex"));
  if (!owner) return failure("This device can’t control that character.", 403);
  if (owner.status !== "approved") return failure("Your character needs approval before it can move or speak.", 409);

  if (command.action === "move") {
    const now = Date.now();
    const motion = await effects.move(command.id, (previous) => {
      if (previous && now - previous.at < 200) return;
      const { x, y } = previous ? motionPoint(previous, now) : spawnPoint(command.id);
      return { from: { x, y }, to: command.to, at: now };
    });
    return motion ? Response.json({ ok: true }, { headers }) : failure("Wait a moment before moving again.", 429);
  }
  const now = Date.now();
  const reservation = now + (command.preset ? 1800 : 14_000);
  if (!await effects.reserveSpeech(command.id, reservation, now)) {
    return failure("Wait a moment before sending another bubble.", 429);
  }
  if (!command.preset) {
    const result = await screenDialogue(owner.name, command.text, provider);
    if (result === "unavailable") return failure("Custom dialogue is temporarily unavailable. Try a preset or emote.", 503);
    if (result !== "approved") return failure("This message didn’t pass the town’s content check.", 422);
  }
  if (!await effects.speak(command.id, { text: command.text, until: Date.now() + bubbleSeconds * 1000 }, reservation)) {
    return failure("A newer bubble has already been sent.", 409);
  }
  return Response.json({ ok: true }, { headers });
}
