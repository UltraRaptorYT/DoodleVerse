import { parseFreehandLandmarks, type FreehandLandmarks, type FreehandLimb, type Landmark } from "./freehand-landmarks";
import { restPose, type RestMotion } from "./town-behavior";
import { walkPose, type WalkMotion } from "./walk-cycle";

type Piece = { canvas: HTMLCanvasElement; pivot: Landmark; kind: FreehandLimb["kind"]; phase: number };
export type FreehandRig = { body: HTMLCanvasElement; limbs: Piece[]; greetingLimb?: Piece; width: number; height: number };

export function prepareFreehandRig(sprite: HTMLImageElement, candidate: FreehandLandmarks): FreehandRig | undefined {
  const points = parseFreehandLandmarks(candidate);
  if (!points) return;
  const body = "body" in points ? points.body : [points.pelvis, points.neck, points.head];
  const limbs: FreehandLimb[] = "limbs" in points ? points.limbs : [
    { kind: "leg", root: points.leftHip, tip: points.leftFoot },
    { kind: "leg", root: points.rightHip, tip: points.rightFoot },
    { kind: "arm", root: points.leftShoulder, tip: points.leftHand },
    { kind: "arm", root: points.rightShoulder, tip: points.rightHand },
  ];
  const scale = Math.min(1, 240 / Math.max(sprite.naturalWidth, sprite.naturalHeight));
  const width = Math.round(sprite.naturalWidth * scale);
  const height = Math.round(sprite.naturalHeight * scale);
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const context = source.getContext("2d");
  if (!context) return;
  context.drawImage(sprite, 0, 0, width, height);
  const original = context.getImageData(0, 0, width, height).data;
  const bodyBoneCount = body.length - 1;
  const bonePairs = [...body.slice(1).map((point, index) => [body[index], point]), ...limbs.map(({ root, tip }) => [root, tip])];
  const bones = bonePairs.map(([from, to]) => {
    const x = from.x * width, y = from.y * height;
    const dx = to.x * width - x, dy = to.y * height - y;
    return { x, y, dx, dy, length: dx * dx + dy * dy };
  });
  const radius = Math.max(2, height * 0.045);
  if (bones.some((bone) => bone.length < radius * radius)) return;
  const tipRadius = Math.ceil(radius * 2);
  const visibleTips = bones.slice(bodyBoneCount).filter(({ x, y, dx, dy }) => {
    const centerX = Math.round(x + dx), centerY = Math.round(y + dy);
    for (let row = Math.max(0, centerY - tipRadius); row <= Math.min(height - 1, centerY + tipRadius); row++) {
      for (let col = Math.max(0, centerX - tipRadius); col <= Math.min(width - 1, centerX + tipRadius); col++) {
        if (original[(row * width + col) * 4 + 3] >= 96) return true;
      }
    }
    return false;
  });
  if (visibleTips.length < Math.ceil(limbs.length * 0.75)) return;
  const images = Array.from({ length: limbs.length + 1 }, () => context.createImageData(width, height));
  const coverage = new Uint32Array(images.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      if (!original[index + 3]) continue;
      let owner = 0;
      let closest = Infinity;
      for (let i = 0; i < bones.length; i++) {
        const bone = bones[i];
        const dx = x - bone.x, dy = y - bone.y;
        const along = Math.min(1, Math.max(0, (dx * bone.dx + dy * bone.dy) / bone.length));
        const distance = ((dx - along * bone.dx) ** 2 + (dy - along * bone.dy) ** 2) * (i < bodyBoneCount ? 0.8 : 1);
        if (distance < closest) {
          owner = i;
          closest = distance;
        }
      }
      const pixels = original.subarray(index, index + 4);
      const part = Math.max(0, owner - bodyBoneCount + 1);
      images[part].data.set(pixels, index);
      coverage[part]++;
      // Shared pixels around each pivot keep the cutout from separating at the joint.
      for (let i = bodyBoneCount; i < bones.length; i++) {
        const bone = bones[i];
        if ((x - bone.x) ** 2 + (y - bone.y) ** 2 > radius * radius) continue;
        if (part === 0) images[i - bodyBoneCount + 1].data.set(pixels, index);
        else if (owner === i) images[0].data.set(pixels, index);
      }
    }
  }
  const total = coverage.reduce((sum, count) => sum + count, 0);
  if (!total || coverage[0] < total * 0.1 || coverage.some((count) => count < Math.max(3, total * 0.004))) return;
  const canvases = images.map((image) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.putImageData(image, 0, 0);
    return canvas;
  });
  const quadruped = limbs.filter(({ kind }) => kind === "leg").length === 4;
  const counts = { leg: 0, arm: 0, wing: 0, tail: 0, fin: 0 };
  const pieces = limbs.map(({ kind }, index) => {
    const { x, y } = bones[bodyBoneCount + index];
    const order = counts[kind]++;
    const phase = quadruped && kind === "leg" ? [1, -1, -1, 1][order] : order % 2 === 0 ? 1 : -1;
    return { kind, canvas: canvases[index + 1], pivot: { x, y }, phase };
  });
  const greetingLimb = pieces.findLast(({ kind }) => kind === "arm")
    ?? pieces.find(({ kind }) => kind === "tail" || kind === "wing" || kind === "fin");
  return { body: canvases[0], limbs: pieces, greetingLimb, width, height };
}

export function drawFreehandRig(context: CanvasRenderingContext2D, rig: FreehandRig, width: number, height: number,
  motion: WalkMotion | null, greeting?: number, rest?: RestMotion) {
  const stride = motion ? walkPose(motion).armSwing * motion.amount : 0;
  const rhythm = rest ? restPose(rest) : undefined;
  const wave = greeting === undefined ? 0 : Math.max(0, Math.min(1, greeting * 5, (1 - greeting) * 5));
  const wiggle = Math.sin((greeting ?? 0) * Math.PI * 6);
  function drawLimb(piece: Piece) {
    const { canvas, pivot: { x, y }, kind, phase } = piece;
    const greet = piece === rig.greetingLimb ? wave * (kind === "arm" ? -1.18 + wiggle * 0.28 : wiggle * 0.35) : 0;
    const angle = kind === "leg" ? phase * (stride * 0.94 + (rhythm?.spread ?? 0))
      : kind === "arm" ? phase * (-stride + (rhythm?.armLift ?? 0)) + (rhythm?.armSwing ?? 0) + greet
      : phase * (stride * 0.65 + (rhythm?.armSwing ?? 0)) + greet;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.drawImage(canvas, -x, -y);
    context.restore();
  }
  context.save();
  context.translate(0, -(rhythm?.bounce ?? 0));
  context.rotate((rhythm?.lean ?? 0) * 0.55);
  context.scale(width / rig.width, height / rig.height * (1 + (rhythm?.stretch ?? 0)));
  context.translate(-rig.width / 2, -rig.height);
  rig.limbs.filter(({ kind }) => kind !== "arm").forEach(drawLimb);
  context.drawImage(rig.body, 0, 0);
  rig.limbs.filter(({ kind }) => kind === "arm").forEach(drawLimb);
  context.restore();
}
