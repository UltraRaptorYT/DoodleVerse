import { drawingHeight, maxImageSide } from "./events";

import { restPose, type RestMotion } from "./town-behavior";
import { legAngles, puppetScale, walkPose, type WalkMotion } from "./walk-cycle";

const paper = "#fff1d5";
const ink = "#41334d";

type Part = {
  pivot: [number, number];
  bounds: [number, number, number, number];
  outline: string;
};

const parts = {
  head: { pivot: [320, 117], bounds: [276, 29, 88, 107], outline: "M320 34 C345 34 358 54 358 80 C358 104 343 129 320 130 C296 130 282 105 282 80 C282 54 296 34 320 34 Z" },
  body: { pivot: [320, 137], bounds: [274, 117, 92, 149], outline: "M306 122 L335 122 Q355 124 360 154 L352 230 Q352 258 333 260 L306 260 Q291 260 288 240 L280 155 Q280 130 306 122 Z" },
  armLeft: { pivot: [290, 147], bounds: [241, 128, 65, 91], outline: "M276 137 Q289 128 300 143 Q304 154 293 174 L274 204 Q260 220 248 205 Q241 195 253 177 L276 137 Z" },
  armRight: { pivot: [350, 147], bounds: [334, 128, 65, 91], outline: "M364 137 L387 177 Q399 195 392 205 Q380 220 366 204 L347 174 Q336 154 340 143 Q351 128 364 137 Z" },
  handLeft: { pivot: [259, 200], bounds: [208, 183, 68, 85], outline: "M249 191 Q261 185 270 196 Q276 207 263 222 L242 247 Q237 262 225 261 Q213 259 213 248 Q211 239 221 227 L249 191 Z" },
  handRight: { pivot: [381, 200], bounds: [364, 183, 68, 85], outline: "M391 191 L419 227 Q429 239 427 248 Q427 259 415 261 Q403 262 398 247 L377 222 Q364 207 370 196 Q379 185 391 191 Z" },
  legLeft: { pivot: [302, 248], bounds: [257, 224, 64, 102], outline: "M290 231 Q304 224 314 240 Q321 250 312 270 L289 311 Q281 325 269 320 Q255 315 261 297 L276 252 Q279 239 290 231 Z" },
  legRight: { pivot: [338, 248], bounds: [319, 224, 64, 102], outline: "M350 231 Q361 239 364 252 L379 297 Q385 315 371 320 Q359 325 351 311 L328 270 Q319 250 326 240 Q336 224 350 231 Z" },
  footLeft: { pivot: [274, 308], bounds: [226, 290, 67, 102], outline: "M265 299 Q279 291 287 304 Q293 315 283 332 L263 366 Q267 382 253 385 L236 385 Q226 382 230 372 Q233 365 239 363 L255 316 Q258 306 265 299 Z" },
  footRight: { pivot: [366, 308], bounds: [347, 290, 67, 102], outline: "M375 299 Q382 306 385 316 L401 363 Q407 365 410 372 Q414 382 404 385 L387 385 Q373 382 377 366 L357 332 Q347 315 353 304 Q361 291 375 299 Z" },
} satisfies Record<string, Part>;

type PartName = keyof typeof parts;
export type Humanoid = Record<PartName, { image: HTMLCanvasElement; edge: HTMLCanvasElement; x: number; y: number }>;
const names = Object.keys(parts) as PartName[];
const coloringParts = [
  ["legLeft", "footLeft"], ["legRight", "footRight"], ["armLeft", "handLeft"], ["armRight", "handRight"], ["body"], ["head"],
] satisfies PartName[][];
export const coloringSections = coloringParts.map((section) => section.map((name) => parts[name].outline));

export function drawHumanoidGuide(context: CanvasRenderingContext2D) {
  context.clearRect(0, 0, maxImageSide, drawingHeight);
  context.fillStyle = "#f1eaf7";
  context.strokeStyle = "#9982b1";
  context.lineWidth = 4;
  for (const section of coloringSections) {
    const paths = section.map((outline) => new Path2D(outline));
    for (const path of paths) context.stroke(path);
    for (const path of paths) context.fill(path);
  }
}

export function exportHumanoid(source: HTMLCanvasElement) {
  const artwork = document.createElement("canvas");
  artwork.width = maxImageSide;
  artwork.height = drawingHeight;
  const context = artwork.getContext("2d");
  if (!context) return null;
  context.drawImage(source, 0, 0);
  const pixels = context.getImageData(0, 0, artwork.width, artwork.height).data;
  let drawn = false;
  for (let offset = 3; offset < pixels.length && !drawn; offset += 4) drawn = pixels[offset] > 0;
  if (!drawn) return null;
  context.globalCompositeOperation = "destination-over";
  context.fillStyle = paper;
  for (const { outline } of Object.values(parts)) context.fill(new Path2D(outline));
  return artwork.toDataURL("image/png");
}

function assignAccessories(sprite: HTMLImageElement) {
  const width = maxImageSide;
  const height = drawingHeight;
  const board = document.createElement("canvas");
  board.width = width;
  board.height = height;
  const context = board.getContext("2d");
  if (!context) return null;

  context.drawImage(sprite, 0, 0, width, height);
  const artwork = context.getImageData(0, 0, width, height).data;
  context.clearRect(0, 0, width, height);
  names.forEach((name, index) => {
    context.fillStyle = "rgb(" + (25 + index * 24) + " 0 0)";
    context.fill(new Path2D(parts[name].outline));
  });
  const mask = context.getImageData(0, 0, width, height).data;
  const owners = new Uint8Array(width * height);
  const queue = new Int32Array(owners.length);
  const bounds = names.map((name) => [...parts[name].bounds]);

  for (let start = 0; start < owners.length; start++) {
    if (owners[start] || mask[start * 4 + 3] || !artwork[start * 4 + 3]) continue;
    const contact = new Uint32Array(names.length);
    let end = 1;
    let sumX = 0;
    let sumY = 0;
    queue[0] = start;
    owners[start] = 255;
    for (let cursor = 0; cursor < end; cursor++) {
      const position = queue[cursor];
      const x = position % width;
      const y = Math.floor(position / width);
      sumX += x;
      sumY += y;
      const neighbors = [
        ...(x > 0 ? [position - 1] : []), ...(x < width - 1 ? [position + 1] : []),
        ...(y > 0 ? [position - width] : []), ...(y < height - 1 ? [position + width] : []),
      ];
      for (const adjacent of neighbors) {
        if (mask[adjacent * 4 + 3]) {
          const owner = Math.max(0, Math.min(names.length - 1, Math.round((mask[adjacent * 4] - 25) / 24)));
          contact[owner]++;
        } else if (!owners[adjacent] && artwork[adjacent * 4 + 3]) {
          owners[adjacent] = 255;
          queue[end++] = adjacent;
        }
      }
    }

    let owner = 0;
    let best = Infinity;
    names.forEach((name, index) => {
      const [x, y, w, h] = parts[name].bounds;
      const distance = Math.hypot(sumX / end - (x + w / 2), sumY / end - (y + h / 2));
      if (contact[index] > contact[owner] || (contact[index] === contact[owner] && distance < best)) {
        owner = index;
        best = distance;
      }
    });
    const box = bounds[owner];
    let right = box[0] + box[2];
    let bottom = box[1] + box[3];
    for (let cursor = 0; cursor < end; cursor++) {
      const position = queue[cursor];
      const x = position % width;
      const y = Math.floor(position / width);
      owners[position] = owner + 1;
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
    box[2] = right - box[0];
    box[3] = bottom - box[1];
  }
  return { artwork, owners, bounds };
}

export function prepareHumanoid(sprite: HTMLImageElement) {
  const rig = {} as Humanoid;
  const accessories = assignAccessories(sprite);
  for (const [index, name] of names.entries()) {
    const [x, y, width, height] = accessories?.bounds[index] ?? parts[name].bounds;
    const { outline } = parts[name];
    const piece = document.createElement("canvas");
    piece.width = width;
    piece.height = height;
    const edge = document.createElement("canvas");
    edge.width = width;
    edge.height = height;
    const context = piece.getContext("2d");
    const edgeContext = edge.getContext("2d");
    if (!context || !edgeContext) return null;
    context.translate(-x, -y);
    const path = new Path2D(outline);
    context.save();
    context.clip(path);
    context.fillStyle = paper;
    context.fillRect(x, y, width, height);
    context.drawImage(sprite, 0, 0, maxImageSide, drawingHeight);
    context.restore();
    edgeContext.translate(-x, -y);
    edgeContext.strokeStyle = ink;
    edgeContext.lineWidth = 6;
    edgeContext.stroke(path);
    if (accessories) {
      const pixels = context.getImageData(0, 0, width, height);
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          const position = (y + row) * maxImageSide + x + col;
          if (accessories.owners[position] !== index + 1) continue;
          const from = position * 4;
          pixels.data.set(accessories.artwork.subarray(from, from + 4), (row * width + col) * 4);
        }
      }
      context.putImageData(pixels, 0, 0);
    }
    rig[name] = { image: piece, edge, x, y };
  }
  return rig;
}

function pose(progress: number) {
  const lift = Math.max(0, Math.min(1, progress / 0.23, (1 - progress) / 0.18));
  const wave = Math.sin(progress * Math.PI * 6);
  return { lift: lift * lift * (3 - 2 * lift), wave };
}

export function drawHumanoid(context: CanvasRenderingContext2D, rig: Humanoid, motion: WalkMotion | null, greeting?: number, rest?: RestMotion) {
  function atJoint(part: PartName, angle: number) {
    const [x, y] = parts[part].pivot;
    context.translate(x, y);
    context.rotate(angle);
    context.translate(-x, -y);
  }
  const walking = motion ? walkPose(motion) : null;
  const rhythm = rest ? restPose(rest) : undefined;
  const amount = motion?.amount ?? 0;
  const wave = greeting === undefined ? { lift: 0, wave: 0 } : pose(greeting);
  const spread = 0.15 * wave.lift + (rhythm?.spread ?? 0);
  const left = walking ? legAngles(parts.legLeft.pivot, parts.footLeft.pivot, [249, 383], walking.left) : [0, 0];
  const right = walking ? legAngles(parts.legRight.pivot, parts.footRight.pivot, [391, 383], walking.right) : [0, 0];
  const armSwing = (walking?.armSwing ?? 0) * amount;
  const restSwing = rhythm?.armSwing ?? 0;
  const armLift = rhythm?.armLift ?? 0;
  const loweredArms = 0.33 * amount;
  const torsoLean = (walking?.torsoLean ?? 0) * amount + (rhythm?.lean ?? 0);

  function render(layer: "image" | "edge") {
    function draw(part: PartName) {
      const { x, y } = rig[part];
      context.drawImage(rig[part][layer], x, y);
    }
    function limb(upper: PartName, lower: PartName, swing: number, bend: number) {
      context.save();
      atJoint(upper, swing);
      draw(upper);
      atJoint(lower, bend);
      draw(lower);
      context.restore();
    }
    context.save();
    limb("legLeft", "footLeft", left[0] * amount + spread, left[1] * amount - spread);
    limb("legRight", "footRight", right[0] * amount - spread, right[1] * amount + spread);
    context.translate(320, 244);
    context.rotate(torsoLean);
    context.translate(-320, -244);
    limb("armLeft", "handLeft", armSwing - loweredArms + armLift + restSwing, Math.max(0, -armSwing) * -0.35 + armLift * 0.55);
    draw("body");
    limb("armRight", "handRight", loweredArms - armSwing - armLift + restSwing - 1.12 * wave.lift,
      Math.max(0, armSwing) * -0.35 - armLift * 0.55 + (-1.18 + wave.wave * 0.44) * wave.lift);
    atJoint("head", -torsoLean * 0.65 + wave.wave * wave.lift * 0.045);
    draw("head");
    context.restore();
  }

  context.save();
  context.scale(puppetScale, puppetScale);
  if (rhythm) {
    context.translate(0, -rhythm.bounce);
    context.scale(1, 1 + rhythm.stretch);
  }
  context.translate(-320, -385 + (walking?.bodyDrop ?? 0) * amount + 9 * wave.lift);
  // The filled pieces hide the shared edges inside the silhouette.
  render("edge");
  context.shadowBlur = 0;
  render("image");
  context.restore();
}

export type CutoutAnchor = { x: number; y: number };

export function findCutoutAnchor(sprite: HTMLImageElement): CutoutAnchor {
  const size = 48;
  const preview = document.createElement("canvas");
  preview.width = preview.height = size;
  const context = preview.getContext("2d");
  if (context) {
    context.drawImage(sprite, 0, 0, size, size);
    const pixels = context.getImageData(0, 0, size, size).data;
    for (let offset = 0; offset < 22; offset++) {
      const row = 22 + (offset % 2 ? -(offset + 1) / 2 : offset / 2);
      for (let column = size - 1; column >= 0; column--) {
        if (pixels[(row * size + column) * 4 + 3] > 120) {
          return { x: Math.max(0, column - 2) / size, y: (row + 0.5) / size };
        }
      }
    }
  }
  return { x: 0.85, y: 0.47 };
}

export function drawCutoutWave(
  context: CanvasRenderingContext2D, width: number, height: number, progress: number, anchor: CutoutAnchor,
) {
  const { lift, wave } = pose(progress);
  const shoulderX = width * (anchor.x - 0.5);
  const shoulderY = height * (anchor.y - 1);
  const arm = Math.max(9, Math.min(23, Math.max(height, width) * 0.21));
  const upper = 0.55 - lift * 0.94;
  const lower = upper + (-0.96 + 0.43 * wave) * lift;
  const elbowX = shoulderX + Math.cos(upper) * arm;
  const elbowY = shoulderY + Math.sin(upper) * arm;
  const handX = elbowX + Math.cos(lower) * arm * 0.9;
  const handY = elbowY + Math.sin(lower) * arm * 0.9;

  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(shoulderX, shoulderY);
  context.lineTo(elbowX, elbowY);
  context.lineTo(handX, handY);
  context.strokeStyle = ink;
  context.lineWidth = 8;
  context.stroke();
  context.strokeStyle = paper;
  context.lineWidth = 4.5;
  context.stroke();
  context.save();
  context.translate(handX, handY);
  context.rotate(lower + 0.5);
  context.beginPath();
  context.ellipse(3, 0, 7, 5, 0, 0, Math.PI * 2);
  context.fillStyle = paper;
  context.fill();
  context.strokeStyle = ink;
  context.lineWidth = 1.8;
  context.stroke();
  context.restore();
}
