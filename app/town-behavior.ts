export type TownActivity = { kind: "walk" | "idle" | "dance"; start: number; end: number };
export type RestMotion = { kind: "idle" | "dance"; elapsed: number; amount: number };

export function nextActivity(current: TownActivity, time: number, dancesNext: boolean): TownActivity {
  if (current.kind !== "walk") return { kind: "walk", start: time, end: time + 5.5 + Math.random() * 5 };
  return dancesNext
    ? { kind: "dance", start: time, end: time + 3.2 }
    : { kind: "idle", start: time, end: time + 1.7 + Math.random() * 1.2 };
}

export function restPose({ kind, elapsed, amount }: RestMotion) {
  const dancing = kind === "dance";
  const beat = elapsed * Math.PI * (dancing ? 2.5 : 0.85);
  const sway = Math.sin(beat) * amount;
  const pulse = Math.sin(beat * 2) * amount;
  return {
    lean: sway * (dancing ? 0.17 : 0.022),
    stretch: pulse * (dancing ? 0.045 : 0.012),
    bounce: dancing ? 9 * Math.abs(sway) : 0,
    armLift: dancing ? 0.64 * amount : 0,
    armSwing: sway * (dancing ? 0.51 : 0.038),
    spread: dancing ? 0.09 * amount : 0,
  };
}
