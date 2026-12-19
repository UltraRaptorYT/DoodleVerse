import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { Character } from "../events";
import type { FreehandLandmarks } from "../freehand-landmarks";
import type { ReviewItem, TownUpdate } from "../town-live";
import { database } from "./admin-store";
import { dataDirectory } from "./data-directory";
import { publishTownUpdate } from "./town-channel";

type Publication = Extract<TownUpdate, { type: "character" }>;
type Decision = { status: "approved" | "review" | "rejected"; reason?: string };

export function saveSubmission(event: string, character: Character, controlToken: string) {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("INSERT INTO doodle_submissions (id, event, character, status) VALUES (?, ?, ?, 'pending')")
      .run(character.id, event, JSON.stringify(character));
    db.prepare("INSERT INTO town_player_owners VALUES (?, ?, ?)")
      .run(event, character.id, createHash("sha256").update(controlToken).digest("hex"));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function submissionStatus(event: string, id: string) {
  return database().prepare("SELECT status FROM doodle_submissions WHERE event = ? AND id = ?").get(event, id)?.status;
}

export function decideSubmission(event: string, id: string, decision: Decision, automatic: boolean, landmarks?: FreehandLandmarks) {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  let character: Character;
  let sequence = 0;
  try {
    const encoded = landmarks ? JSON.stringify(landmarks) : null;
    const row = db.prepare(`
      UPDATE doodle_submissions SET status = ?, reason = ?,
        character = CASE WHEN ? IS NULL THEN character ELSE json_set(character, '$.landmarks', json(?)) END
      WHERE event = ? AND id = ? AND (status = 'pending' OR (status = 'review' AND ? = 0))
      RETURNING character
    `).get(decision.status, decision.reason ?? "", encoded, encoded, event, id, automatic ? 1 : 0);
    if (!row) {
      db.exec("COMMIT");
      return false;
    }
    character = JSON.parse(String(row.character));
    if (decision.status === "approved") {
      sequence = Number(db.prepare("INSERT INTO town_publications (event, submission_id) VALUES (?, ?)").run(event, id).lastInsertRowid);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  if (sequence) publishTownUpdate(event, { type: "character", character, sequence });
  const item = decision.status === "review" ? { character, status: "review" as const, reason: decision.reason ?? "" } : null;
  publishTownUpdate(event, { type: "review", id, item });
  return true;
}

export function reviewQueue(event: string): ReviewItem[] {
  return database().prepare(`
    SELECT character, status, reason FROM doodle_submissions
    WHERE event = ? AND status IN ('pending', 'review') ORDER BY rowid
  `).all(event).map((row) => ({
    character: JSON.parse(String(row.character)),
    status: row.status === "pending" ? "pending" : "review",
    reason: String(row.reason),
  }));
}

export function latestSequence(event: string) {
  return Number(database().prepare("SELECT COALESCE(MAX(sequence), 0) AS sequence FROM town_publications WHERE event = ?")
    .get(event)?.sequence ?? 0);
}

export function publicationsAfter(event: string, after: number, limit: number): Publication[] {
  return database().prepare(`
    SELECT p.sequence, s.character FROM town_publications p
    JOIN doodle_submissions s ON s.id = p.submission_id
    WHERE p.event = ? AND p.sequence > ? ORDER BY p.sequence LIMIT ?
  `).all(event, after, limit).map((row) => ({
    type: "character", character: JSON.parse(String(row.character)), sequence: Number(row.sequence),
  }));
}

export async function legacyCharacters(event: string) {
  const directory = join(dataDirectory, event);
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const latest = files.filter((file) => /^\d+-[\da-f-]+\.json$/.test(file)).sort().slice(-30);
  return Promise.all(latest.map(async (file) => JSON.parse(await readFile(join(directory, file), "utf8")) as Character));
}

export function latestCharacters(event: string, legacy: Character[]) {
  const latest = database().prepare(`
    SELECT s.character FROM town_publications p
    JOIN doodle_submissions s ON s.id = p.submission_id
    WHERE p.event = ? ORDER BY p.sequence DESC LIMIT 30
  `).all(event).reverse().map((row) => JSON.parse(String(row.character)) as Character);
  return [...legacy, ...latest].slice(-30);
}
