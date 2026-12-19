import type { Character } from "../app/events";
import { defaultScreenSettings, parseScreenSettings } from "../app/screen-settings";
import { parseFreehandLandmarks } from "../app/freehand-landmarks";
import { eventTitle, type TownEvent } from "../app/events";
import type { ReviewItem, TownUpdate } from "../app/town-live";

export type CharacterRow = { id: string; name: string; event: string; rig: "humanoid" | null; landmarks: string | null; controllable: number };
type ReviewRow = CharacterRow & { status: "review" | "pending"; reason: string };
export type Publication = Extract<TownUpdate, { type: "character" }>;
type EventRow = { id: string; name: string | null };

export async function getTownEvent(db: D1Database, id: string): Promise<TownEvent | null> {
  const row = await db.prepare("SELECT id, name FROM town_events WHERE id = ?").bind(id).first<EventRow>();
  return row ? { id: row.id, name: row.name ?? eventTitle(row.id) } : null;
}

export async function getTownEvents(db: D1Database): Promise<TownEvent[]> {
  const { results } = await db.prepare("SELECT id, name FROM town_events ORDER BY created_at DESC, id").all<EventRow>();
  return results.map(({ id, name }) => ({ id, name: name ?? eventTitle(id) }));
}

export function characterFor(row: CharacterRow): Character {
  const landmarks = row.landmarks ? parseFreehandLandmarks(JSON.parse(row.landmarks)) : undefined;
  return { id: row.id, name: row.name, image: "/api/events/" + row.event + "/artwork/" + row.id, rig: row.rig ?? undefined, landmarks, controllable: row.controllable === 1 };
}

export async function latestCharacters(db: D1Database, event: string) {
  const { results } = await db.prepare(`
    SELECT s.id, s.name, s.event, s.rig, s.landmarks, s.control_hash IS NOT NULL AS controllable FROM town_publications p
    JOIN doodle_submissions s ON s.id = p.submission_id
    WHERE p.event = ? ORDER BY p.sequence DESC LIMIT 30
  `).bind(event).all<CharacterRow>();
  return results.reverse().map(characterFor);
}

export async function readCamera(db: D1Database, event: string) {
  const row = await db.prepare("SELECT settings FROM event_screen_settings WHERE event = ?")
    .bind(event).first<{ settings: string }>();
  return row ? parseScreenSettings(JSON.parse(row.settings)) ?? defaultScreenSettings : defaultScreenSettings;
}

export async function latestSequence(db: D1Database, event: string) {
  return await db.prepare("SELECT COALESCE(MAX(sequence), 0) AS sequence FROM town_publications WHERE event = ?")
    .bind(event).first<number>("sequence") ?? 0;
}

export async function catchUp(db: D1Database, event: string, after: number, through: number) {
  const { results } = await db.prepare(`
    SELECT p.sequence, s.id, s.event, s.name, s.rig, s.landmarks, s.control_hash IS NOT NULL AS controllable FROM town_publications p
    JOIN doodle_submissions s ON s.id = p.submission_id
    WHERE p.event = ? AND p.sequence > ? AND p.sequence <= ? ORDER BY p.sequence LIMIT 100
  `).bind(event, after, through).all<CharacterRow & { sequence: number }>();
  return results.map((row): Publication => ({ type: "character", character: characterFor(row), sequence: row.sequence }));
}

export async function reviewItems(db: D1Database, event: string): Promise<ReviewItem[]> {
  const { results } = await db.prepare(`
    SELECT id, event, name, rig, landmarks, status, reason, control_hash IS NOT NULL AS controllable FROM doodle_submissions
    WHERE event = ? AND status IN ('pending', 'review') ORDER BY created_at, id LIMIT 100
  `).bind(event).all<ReviewRow>();
  return results.map((row) => ({ character: characterFor(row), status: row.status, reason: row.reason }));
}
