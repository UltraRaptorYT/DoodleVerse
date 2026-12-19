export type CameraMode = "auto" | "wide" | "follow";

export type ScreenSettings = {
  mode: CameraMode;
  selected: string;
  paused: boolean;
  autoInterval: number;
};

export const minAutoInterval = 4;
export const maxAutoInterval = 60;
export const defaultScreenSettings: ScreenSettings = { mode: "auto", selected: "", paused: false, autoInterval: 8 };

export function parseScreenSettings(input: unknown): ScreenSettings | null {
  if (!input || typeof input !== "object") return null;
  if (!("mode" in input) || !("selected" in input) || !("paused" in input) || !("autoInterval" in input)) return null;
  const { mode, selected, paused, autoInterval } = input;
  if (mode !== "auto" && mode !== "wide" && mode !== "follow") return null;
  if (typeof selected !== "string" || (mode === "follow" && !/^[a-z0-9-]{1,40}$/.test(selected))) return null;
  if (typeof paused !== "boolean" || typeof autoInterval !== "number" || !Number.isInteger(autoInterval)
    || autoInterval < minAutoInterval || autoInterval > maxAutoInterval) return null;
  return { mode, selected: mode === "follow" ? selected : "", paused, autoInterval };
}
