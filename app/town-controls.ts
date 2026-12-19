export const townWidth = 1440;
export const townHeight = 864;
export const maxDialogueLength = 80;
export const bubbleSeconds = 5;

export const presets = {
  hello: "Hello!", nice: "Nice doodle!", together: "Let’s dance!", thanks: "Thank you!",
  wave: "👋", celebrate: "🎉", heart: "💛", laugh: "😄",
} as const;

export type TownPoint = { x: number; y: number };
export type TownMotion = { from: TownPoint; to: TownPoint; at: number };
export type TownBubble = { text: string; until: number };
export type TownActivityState = { id: string; motion?: TownMotion; bubble?: TownBubble };

export function spawnPoint(id: string): TownPoint {
  let slot = 0;
  for (let i = 0; i < id.length; i++) slot = (slot * 31 + id.charCodeAt(i)) >>> 0;
  return { x: 310 + (slot % 820), y: slot % 2 ? 384 : 596 };
}

export function motionPoint(motion: TownMotion, time: number) {
  const dx = motion.to.x - motion.from.x, dy = motion.to.y - motion.from.y;
  const distance = Math.hypot(dx, dy);
  const progress = distance ? Math.min(1, Math.max(0, (time - motion.at) * 0.145 / distance)) : 1;
  return { x: motion.from.x + dx * progress, y: motion.from.y + dy * progress,
    headingX: distance ? dx / distance : 1, headingY: distance ? dy / distance : 0, moving: progress < 1 };
}

type Ownership = { id: string; token: string };
export type TownCommand = Ownership & ({ action: "move"; to: TownPoint } | { action: "speak"; text: string; preset: boolean });

export function parseTownCommand(input: unknown): TownCommand | null {
  if (!input || typeof input !== "object") return null;
  const { id, token, action, x, y, text, preset } = input as Record<string, unknown>;
  if (typeof id !== "string" || !/^[\da-f-]{36}$/.test(id) || typeof token !== "string" || !/^[\da-f]{64}$/.test(token)) return null;
  if (action === "move" && typeof x === "number" && Number.isFinite(x) && typeof y === "number" && Number.isFinite(y)) {
    return { id, token, action, to: { x: Math.round(Math.max(40, Math.min(townWidth - 40, x))), y: Math.round(Math.max(125, Math.min(townHeight - 30, y))) } };
  }
  if (action !== "speak") return null;
  if (typeof preset === "string" && Object.hasOwn(presets, preset)) return { id, token, action, text: presets[preset as keyof typeof presets], preset: true };
  if (typeof text !== "string" || /[\p{Cc}\p{Cf}]/u.test(text)) return null;
  const line = text.trim().replace(/\s+/g, " ");
  return line.length > 0 && line.length <= maxDialogueLength ? { id, token, action, text: line, preset: false } : null;
}
