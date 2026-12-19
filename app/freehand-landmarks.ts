export const landmarkNames = ["head", "neck", "pelvis", "leftShoulder", "leftHand", "rightShoulder", "rightHand", "leftHip", "leftFoot", "rightHip", "rightFoot"] as const;
export type Landmark = { x: number; y: number };
type BipedLandmarks = Record<(typeof landmarkNames)[number], Landmark>;
const limbKinds = ["leg", "arm", "wing", "tail", "fin"] as const;
export type FreehandLimb = { kind: (typeof limbKinds)[number]; root: Landmark; tip: Landmark };
type ShapeLandmarks = { body: Landmark[]; limbs: FreehandLimb[] };
export type FreehandLandmarks = BipedLandmarks | ShapeLandmarks;

function pointAt(value: unknown): Landmark | undefined {
  if (!value || typeof value !== "object") return;
  const { x, y } = value as Partial<Landmark>;
  if (typeof x === "number" && typeof y === "number" && x >= 0 && x <= 1 && y >= 0 && y <= 1) return { x, y };
}

export function parseFreehandLandmarks(value: unknown): FreehandLandmarks | undefined {
  if (!value || typeof value !== "object") return;
  const input = value as Record<string, unknown>;
  if ("body" in input || "limbs" in input) {
    if (!Array.isArray(input.body) || input.body.length < 2 || input.body.length > 4 ||
      !Array.isArray(input.limbs) || input.limbs.length < 1 || input.limbs.length > 8) return;
    const body: Landmark[] = [];
    for (const candidate of input.body) {
      const point = pointAt(candidate);
      if (!point) return;
      body.push(point);
    }
    const limbs: FreehandLimb[] = [];
    for (const candidate of input.limbs) {
      if (!candidate || typeof candidate !== "object") return;
      const { kind, root, tip } = candidate as Partial<FreehandLimb>;
      const start = pointAt(root), end = pointAt(tip);
      if (!kind || !limbKinds.includes(kind) || !start || !end || Math.hypot(start.x - end.x, start.y - end.y) < 0.04) return;
      limbs.push({ kind, root: start, tip: end });
    }
    return { body, limbs };
  }

  const points = {} as BipedLandmarks;
  for (const name of landmarkNames) {
    const point = pointAt(input[name]);
    if (!point) return;
    points[name] = point;
  }
  if (points.pelvis.y - points.neck.y < 0.12 || points.neck.y - points.head.y < 0.04
    || points.leftFoot.y - points.leftHip.y < 0.09 || points.rightFoot.y - points.rightHip.y < 0.09
    || points.leftShoulder.x >= points.rightShoulder.x || points.leftHip.x > points.rightHip.x
    || Math.abs(points.leftFoot.x - points.rightFoot.x) < 0.06) return;
  return points;
}
