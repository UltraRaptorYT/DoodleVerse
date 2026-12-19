import type { Character } from "./events";
import type { ScreenSettings } from "./screen-settings";
import type { TownActivityState } from "./town-controls";

export type ReviewItem = { character: Character; status: "pending" | "review"; reason: string };

export type TownUpdate =
  | { type: "character"; character: Character; sequence: number }
  | { type: "settings"; settings: ScreenSettings }
  | { type: "activity"; activity: TownActivityState; serverTime?: number }
  | { type: "review"; id: string; item: ReviewItem | null };

export type TownMessage = TownUpdate | {
  type: "snapshot";
  characters: Character[];
  settings: ScreenSettings;
  activities?: TownActivityState[];
  serverTime?: number;
  review?: ReviewItem[];
};
