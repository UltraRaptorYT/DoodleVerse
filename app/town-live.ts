import type { Character } from "./events";
import type { ScreenSettings } from "./screen-settings";

export type ReviewItem = { character: Character; status: "pending" | "review"; reason: string };

export type TownUpdate =
  | { type: "character"; character: Character; sequence: number }
  | { type: "settings"; settings: ScreenSettings }
  | { type: "review"; id: string; item: ReviewItem | null };

export type TownMessage = TownUpdate | {
  type: "snapshot";
  characters: Character[];
  settings: ScreenSettings;
  review?: ReviewItem[];
};
