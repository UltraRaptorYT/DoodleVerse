export const landmarkNames = ["head", "neck", "pelvis", "leftShoulder", "leftHand", "rightShoulder", "rightHand", "leftHip", "leftFoot", "rightHip", "rightFoot"] as const;
export type Landmark = { x: number; y: number };
export type FreehandLandmarks = Record<(typeof landmarkNames)[number], Landmark>;

export function parseFreehandLandmarks(value: unknown): FreehandLandmarks | undefined {
  if (!value || typeof value !== "object") return;
  const input = value as Record<string, Partial<Landmark> | null>;
  const points = {} as FreehandLandmarks;
  for (const name of landmarkNames) {
    const point = input[name];
    if (!point || typeof point.x !== "number" || typeof point.y !== "number"
      || !Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return;
    points[name] = { x: point.x, y: point.y };
  }
  if (points.pelvis.y - points.neck.y < 0.12 || points.neck.y - points.head.y < 0.04
    || points.leftFoot.y - points.leftHip.y < 0.09 || points.rightFoot.y - points.rightHip.y < 0.09
    || points.leftShoulder.x >= points.rightShoulder.x || points.leftHip.x > points.rightHip.x
    || Math.abs(points.leftFoot.x - points.rightFoot.x) < 0.06) return;
  return points;
}
