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

const path = [
  [207, 432], [300, 383], [535, 382], [820, 382], [1080, 383],
  [1235, 421], [1250, 527], [1140, 590], [890, 598], [605, 598],
  [365, 591], [198, 557], [163, 503],
];
const segments = path.map(([x, y], index) => {
  const [nextX, nextY] = path[(index + 1) % path.length];
  return { x, y, dx: nextX - x, dy: nextY - y, length: Math.hypot(nextX - x, nextY - y) };
});
export const pathLength = segments.reduce((sum, segment) => sum + segment.length, 0);

export function pathPoint(distance: number) {
  let remaining = ((distance % pathLength) + pathLength) % pathLength;
  for (const segment of segments) {
    if (remaining <= segment.length) {
      const fraction = remaining / segment.length;
      return {
        x: segment.x + segment.dx * fraction,
        y: segment.y + segment.dy * fraction,
        headingX: segment.dx / segment.length,
        headingY: segment.dy / segment.length,
      };
    }
    remaining -= segment.length;
  }
  return { x: path[0][0], y: path[0][1], headingX: 1, headingY: 0 };
}

function nearestPathDistance(point: TownPoint) {
  let bestDistance = 0;
  let bestGap = Infinity;
  let offset = 0;
  for (const { x, y, dx, dy, length } of segments) {
    const progress = Math.min(1, Math.max(0, ((point.x - x) * dx + (point.y - y) * dy) / length ** 2));
    const gap = (point.x - x - dx * progress) ** 2 + (point.y - y - dy * progress) ** 2;
    if (gap < bestGap) {
      bestGap = gap;
      bestDistance = offset + progress * length;
    }
    offset += length;
  }
  return bestDistance;
}

export function spawnPoint(id: string): TownPoint {
  let slot = 0;
  for (let i = 0; i < id.length; i++) slot = (slot * 31 + id.charCodeAt(i)) >>> 0;
  return { x: 310 + (slot % 820), y: slot % 2 ? 384 : 596 };
}

const manualSpeed = 0.145;
const roamSpeed = 0.062;

function motionPoint(motion: TownMotion, time: number, speed: number) {
  const dx = motion.to.x - motion.from.x, dy = motion.to.y - motion.from.y;
  const distance = Math.hypot(dx, dy);
  const progress = distance ? Math.min(1, Math.max(0, (time - motion.at) * speed / distance)) : 1;
  return { x: motion.from.x + dx * progress, y: motion.from.y + dy * progress,
    headingX: distance ? dx / distance : 1, headingY: distance ? dy / distance : 0, moving: progress < 1,
    travel: distance * progress };
}

export function playerPosition(id: string, motion: TownMotion | undefined, time: number, reducedMotion = false) {
  const spawn = spawnPoint(id);
  if (motion) {
    const point = motionPoint(motion, reducedMotion ? Infinity : time, manualSpeed);
    const roamAt = motion.at + Math.hypot(motion.to.x - motion.from.x, motion.to.y - motion.from.y) / manualSpeed + 2000;
    if (reducedMotion || time <= roamAt) return { ...point, manual: point.moving };

    // Walk from the clicked destination back to the path before following the loop.
    const entryDistance = nearestPathDistance(motion.to);
    const entry = pathPoint(entryDistance);
    const walk = motionPoint({ from: motion.to, to: entry, at: roamAt }, time, roamSpeed);
    if (walk.moving) return { ...walk, manual: false };
    return roamOnPath(entryDistance, (time - roamAt) * roamSpeed - walk.travel, spawn.y === 384 ? 1 : -1);
  }
  if (reducedMotion) return { ...spawn, headingX: 1, headingY: 0, travel: 0, moving: false, manual: false };
  return roamOnPath(nearestPathDistance(spawn), (time * roamSpeed) % pathLength, spawn.y === 384 ? 1 : -1);
}

function roamOnPath(start: number, travel: number, direction: number) {
  const { x, y, headingX, headingY } = pathPoint(start + travel * direction);
  return { x, y, headingX: headingX * direction, headingY: headingY * direction, travel, moving: true, manual: false };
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
