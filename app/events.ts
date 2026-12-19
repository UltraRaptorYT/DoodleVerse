export const defaultEvent = "doodle-town";
import type { FreehandLandmarks } from "./freehand-landmarks";

export const maxNameLength = 32;
export const maxImageBytes = 384 * 1024;
export const maxImageSide = 640;
export const drawingHeight = 420;

export function isEventSlug(value: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 48;
}

export function eventTitle(slug: string) {
  return slug.split("-").map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}

export type TownEvent = { id: string; name: string };

const reservedIds = new Set(["admin", "api", "coloring", "events", "town", "doodle", "screen", "play"]);

export function parseTownEvent(input: unknown): TownEvent | null {
  if (!input || typeof input !== "object" || !("name" in input) || typeof input.name !== "string") return null;
  const name = input.name.trim();
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) return null;
  const proposed = "id" in input && typeof input.id === "string" ? input.id.trim() : "";
  const id = proposed || name.normalize("NFKD").toLowerCase().replace(/\p{Mark}/gu, "").replace(/[^a-z0-9]+/g, "-").slice(0, 48).replace(/^-|-$/g, "");
  return isEventSlug(id) && !reservedIds.has(id) ? { id, name } : null;
}

export type Character = {
  id: string;
  name: string;
  image: string;
  rig?: "humanoid";
  landmarks?: FreehandLandmarks;
  controllable?: boolean;
};

export const townFriends: Character[] = [
  { id: "poppy", name: "Poppy", image: "/town/poppy.png" },
  { id: "bean", name: "Jellybean", image: "/town/bean.png" },
  { id: "sprout", name: "Sprout", image: "/town/sprout.png" },
];
