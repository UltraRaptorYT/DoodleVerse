export const puppetScale = 112 / 351;

const cycleDistance = 59;
const stance = 0.58;

type Point = readonly [number, number];
export type WalkMotion = { travel: number; across: number; depth: number; amount: number };

function footAt(phase: number, across: number, depth: number, bodyDrop: number, side: number): Point {
  const travel = cycleDistance / puppetScale;
  const front = travel * stance / 2;
  let offset = front - phase * travel;
  let lift = 0;
  if (phase > stance) {
    const swing = (phase - stance) / (1 - stance);
    // The foot matches the ground speed at lift-off and at the next heel strike.
    const forward = swing ** 3 * (10 + swing * (-15 + 6 * swing));
    offset += travel * forward;
    lift = 34 * Math.sin(Math.PI * swing) ** 2 * (1.15 - 0.3 * swing);
  }
  return [offset * across + side * (1 - across) * 11, 382 + offset * depth - lift - bodyDrop];
}

export function walkPose({ travel, across, depth }: WalkMotion) {
  const phase = (travel % cycleDistance) / cycleDistance;
  const stride = Math.PI * 2 * phase;
  const bodyDrop = 6 + 5 * Math.cos(2 * stride - 0.68);
  return {
    bodyDrop,
    left: footAt(phase, across, depth, bodyDrop, -1),
    right: footAt((phase + 0.5) % 1, across, depth, bodyDrop, 1),
    armSwing: Math.cos(stride - 0.18) * (0.25 + across * 0.13),
    torsoLean: -0.055 * across + 0.025 * Math.sin(2 * stride - 0.35),
  };
}

export function legAngles(hip: Point, knee: Point, sole: Point, foot: Point) {
  const upper = Math.hypot(knee[0] - hip[0], knee[1] - hip[1]);
  const lower = Math.hypot(sole[0] - knee[0], sole[1] - knee[1]);
  const x = foot[0];
  const y = foot[1] - hip[1];
  const reach = Math.min(upper + lower - 0.1, Math.max(Math.abs(upper - lower) + 0.1, Math.hypot(x, y)));
  const bend = Math.acos((reach * reach - upper * upper - lower * lower) / (2 * upper * lower));
  const swing = Math.atan2(y, x) - Math.atan2(lower * Math.sin(bend), upper + lower * Math.cos(bend));
  const restUpper = Math.atan2(knee[1] - hip[1], knee[0] - hip[0]);
  const restLower = Math.atan2(sole[1] - knee[1], sole[0] - knee[0]);
  return [swing - restUpper, bend - (restLower - restUpper)] as const;
}
