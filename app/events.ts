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

export type Character = {
  id: string;
  name: string;
  image: string;
  rig?: "humanoid";
  landmarks?: FreehandLandmarks;
};

export const townFriends: Character[] = [
  { id: "poppy", name: "Poppy", image: "/town/poppy.png" },
  { id: "bean", name: "Jellybean", image: "/town/bean.png" },
  { id: "sprout", name: "Sprout", image: "/town/sprout.png" },
];
