import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { defaultEvent, eventTitle, isEventSlug, type TownEvent } from "../events";
import { database } from "./admin-store";
import { cloudBackend } from "./cloud-backend";
import { dataDirectory } from "./data-directory";

type EventRow = { id: string; name: string | null };

async function legacyEvent(id: string) {
  const files = await readdir(join(dataDirectory, id)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return [];
    throw error;
  });
  if (!files.some((file) => /^\d+-[\da-f-]+\.json$/.test(file))) return null;
  return { id, name: eventTitle(id) };
}

export async function findLocalEvent(id: string): Promise<TownEvent | null> {
  if (!isEventSlug(id)) return null;
  const row = database().prepare("SELECT id, name FROM town_events WHERE id = ?").get(id) as EventRow | undefined;
  return row ? { id, name: row.name ?? eventTitle(id) } : legacyEvent(id);
}

export async function listLocalEvents(): Promise<TownEvent[]> {
  const rows = database().prepare("SELECT id, name FROM town_events ORDER BY created_at DESC, id").all() as EventRow[];
  const seen = new Set(rows.map(({ id }) => id));
  const directories = await readdir(dataDirectory, { withFileTypes: true });
  const legacy = await Promise.all(directories.filter((entry) => entry.isDirectory() && isEventSlug(entry.name) && !seen.has(entry.name))
    .map((entry) => legacyEvent(entry.name)));
  return [...rows.map(({ id, name }) => ({ id, name: name ?? eventTitle(id) })), ...legacy.filter((entry) => entry !== null)];
}

export async function createLocalEvent(event: TownEvent) {
  if (await legacyEvent(event.id)) return false;
  return database().prepare("INSERT OR IGNORE INTO town_events VALUES (?, ?, ?)").run(event.id, event.name, Date.now()).changes === 1;
}

export const readTownEvent = cache(async (id: string): Promise<TownEvent | null> => {
  if (!isEventSlug(id)) return null;
  if (id === defaultEvent) return { id, name: "Doodle Town" };
  const remote = await cloudBackend(new Request(`http://localhost/api/events/${id}/info`));
  if (!remote) return findLocalEvent(id);
  if (remote.status === 404) return null;
  if (!remote.ok) throw new Error("Couldn’t load the event from Cloudflare.");
  return remote.json() as Promise<TownEvent>;
});
