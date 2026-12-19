import type { Character } from "./events";

import { drawCutoutWave, drawHumanoid, findCutoutAnchor, prepareHumanoid, type CutoutAnchor, type Humanoid } from "./humanoid-rig";
import type { ScreenSettings } from "./screen-settings";
import { drawFreehandRig, prepareFreehandRig, type FreehandRig } from "./freehand-rig";
import { nextActivity, restPose, type RestMotion, type TownActivity } from "./town-behavior";

export const townWidth = 1440;
export const townHeight = 864;
const welcomeDuration = 3.7;
const encounterDuration = 1.8;

const path = [
  [207, 432], [300, 383], [535, 382], [820, 382], [1080, 383],
  [1235, 421], [1250, 527], [1140, 590], [890, 598], [605, 598],
  [365, 591], [198, 557], [163, 503],
];
const segments = path.map(([x, y], index) => {
  const [nextX, nextY] = path[(index + 1) % path.length];
  return { x, y, dx: nextX - x, dy: nextY - y, length: Math.hypot(nextX - x, nextY - y) };
});
const pathLength = segments.reduce((sum, segment) => sum + segment.length, 0);

function pathPoint(distance: number) {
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

type Walker = {
  character: Character;
  sprite: HTMLImageElement;
  distance: number;
  travel: number;
  direction: number;
  speed: number;
  gaitAmount: number;
  activity: TownActivity;
  dancesNext: boolean;
  until: number;
  readyAt: number;
  faces: number;
  rig?: Humanoid | null;
  freehandRig?: FreehandRig | null;
  waveAnchor?: CutoutAnchor;
  playerPosition?: { x: number; y: number; headingX: number; headingY: number };
};

export function playTown(
  canvas: HTMLCanvasElement,
  getControls: () => ScreenSettings,
  onWelcome: (character: Character | null) => void,
  getPlayer?: () => { id: string; dialogue: string },
) {
  const context = canvas.getContext("2d");
  if (!context) return null;

  const map = new window.Image();
  map.src = "/town/map.webp";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const walkers = new Map<string, Walker>();
  let visibleIds = new Set<string>();
  let nextIndex = 0;
  let frame = 0;
  let lastTime = 0;
  let townTime = 0;
  let spotlight: string[] = [];
  let spotlightUntil = 0;
  let lastSpotlight: number | null = null;
  let nextWalker = 0;
  const pendingArrivals: string[] = [];
  let greeting: { id: string; startedAt: number } | null = null;
  let welcomeReadyAt = 0;
  let recentEncounter: { ids: string[]; until: number } | undefined;
  let displayedArrival: Character | null = null;
  const camera = { x: townWidth / 2, y: townHeight / 2, zoom: 1 };
  let viewX = camera.x;
  let viewY = camera.y;
  let destination: { id: string; x: number; y: number } | undefined;

  function setDestination(id: string, x: number, y: number) {
    destination = {
      id,
      x: Math.min(townWidth - 40, Math.max(40, x)),
      y: Math.min(townHeight - 30, Math.max(125, y)),
    };
  }

  function pruneWalkers() {
    const reserved = new Set(pendingArrivals);
    for (const id of walkers.keys()) {
      if (!visibleIds.has(id) && !reserved.has(id) && greeting?.id !== id) walkers.delete(id);
    }
  }

  function update(characters: Character[], welcomeNew: boolean) {
    const ids = new Set(characters.map(({ id }) => id));
    for (const character of characters) {
      if (walkers.has(character.id)) continue;
      const sprite = new window.Image();
      sprite.src = character.image;
      const index = nextIndex++;
      walkers.set(character.id, {
        character,
        sprite,
        distance: pathLength * ((0.11 + 0.29 * index) % 1),
        travel: index * 19,
        direction: index % 2 === 0 ? 1 : -1,
        speed: 52 + (index % 5) * 5,
        gaitAmount: 0,
        activity: { kind: "walk", start: townTime, end: townTime + 2.6 + (index * 1.6) % 5.8 },
        dancesNext: index % 3 === 1,
        until: 0,
        readyAt: townTime + 1,
        faces: 1,
      });
      if (welcomeNew && !visibleIds.has(character.id)) pendingArrivals.push(character.id);
    }
    visibleIds = ids;
    pruneWalkers();
  }

  function tick(now: number) {
    const delta = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
    lastTime = now;
    const controls = getControls();
    const player = getPlayer?.();
    const moving = !controls.paused && !reducedMotion.matches;
    if (!controls.paused) townTime += delta;

    if (controls.mode !== "auto") {
      if (greeting) pendingArrivals.unshift(greeting.id);
      greeting = null;
      spotlightUntil = 0;
    } else if (!controls.paused) {
      if (greeting && townTime >= greeting.startedAt + welcomeDuration) {
        greeting = null;
        welcomeReadyAt = townTime + 0.4;
        lastSpotlight = townTime;
        pruneWalkers();
      }
      if (!greeting && townTime >= welcomeReadyAt) {
        while (pendingArrivals.length) {
          const id = pendingArrivals[0];
          const walker = walkers.get(id);
          if (walker && !walker.sprite.complete) break;
          pendingArrivals.shift();
          if (!walker?.sprite.naturalWidth) continue;
          greeting = { id, startedAt: townTime };
          walker.until = 0;
          walker.readyAt = townTime + welcomeDuration + 1;
          walker.activity = { kind: "walk", start: townTime, end: townTime + welcomeDuration + 2.6 };
          spotlightUntil = 0;
          break;
        }
      }
    }

    const positions = Array.from(walkers.values(), (walker) => {
      const controlled = player?.id === walker.character.id;
      if (controlled) {
        walker.until = 0;
        walker.playerPosition ??= pathPoint(walker.distance);
        const position = walker.playerPosition;
        if (destination?.id === player.id) {
          const dx = destination.x - position.x;
          const dy = destination.y - position.y;
          const distance = Math.hypot(dx, dy);
          if (distance > 0) {
            const step = reducedMotion.matches ? distance : Math.min(distance, delta * 145);
            position.headingX = dx / distance;
            position.headingY = dy / distance;
            position.x += step * position.headingX;
            position.y += step * position.headingY;
            walker.travel += step;
            if (Math.abs(dx) > 1) walker.faces = Math.sign(dx);
            if (step >= distance) destination = undefined;
          } else destination = undefined;
        }
      } else if (!walker.playerPosition && moving && greeting?.id !== walker.character.id && walker.until <= townTime && walker.sprite.naturalWidth) {
        if (townTime >= walker.activity.end) {
          walker.activity = nextActivity(walker.activity, townTime, walker.dancesNext);
          if (walker.activity.kind !== "walk") walker.dancesNext = !walker.dancesNext;
        }
        if (walker.activity.kind === "walk") {
          const step = walker.speed * delta;
          walker.distance += walker.direction * step;
          walker.travel += step;
        }
      }
      return { walker, ...(walker.playerPosition ?? pathPoint(walker.distance)) };
    });

    if (moving) {
      for (let i = 0; i < positions.length; i++) {
        const a = positions[i];
        if (a.walker.character.id === player?.id || a.walker.readyAt > townTime || !a.walker.sprite.naturalWidth) continue;
        for (let j = i + 1; j < positions.length; j++) {
          const b = positions[j];
          if (b.walker.character.id === player?.id || b.walker.readyAt > townTime || !b.walker.sprite.naturalWidth || Math.hypot(a.x - b.x, a.y - b.y) > 76) continue;
          a.walker.until = b.walker.until = townTime + encounterDuration;
          a.walker.readyAt = b.walker.readyAt = townTime + 10;
          a.walker.faces = a.x < b.x ? 1 : -1;
          b.walker.faces = -a.walker.faces;
          for (const { walker } of [a, b]) {
            walker.activity = { kind: "walk", start: walker.until, end: Math.max(walker.activity.end, walker.until + 0.9) };
          }
          recentEncounter = { ids: [a.walker.character.id, b.walker.character.id], until: a.walker.until };
          break;
        }
      }
    }

    const nextSpotlight = lastSpotlight === null ? 2.4 : Math.max(lastSpotlight + controls.autoInterval, spotlightUntil + 0.65);
    if (moving && controls.mode === "auto" && !greeting && !pendingArrivals.length && positions.length && townTime >= nextSpotlight) {
      if (recentEncounter && recentEncounter.until > townTime && recentEncounter.ids.every((id) => walkers.has(id))) {
        spotlight = recentEncounter.ids;
      } else {
        const dancer = positions.find(({ walker }) => !walker.playerPosition && walker.activity.kind === "dance" && walker.activity.end > townTime + 0.9);
        spotlight = [dancer?.walker.character.id ?? positions[nextWalker++ % positions.length].walker.character.id];
      }
      lastSpotlight = townTime;
      spotlightUntil = townTime + Math.min(4.3, controls.autoInterval - 1);
    }

    const targetIds = controls.mode === "follow" ? [controls.selected]
      : greeting ? [greeting.id] : controls.mode === "auto" && townTime < spotlightUntil ? spotlight : [];
    const welcome = greeting && !controls.paused ? walkers.get(greeting.id)?.character ?? null : null;
    if (welcome !== displayedArrival) {
      displayedArrival = welcome;
      onWelcome(welcome);
    }
    const focused = positions.filter(({ walker }) => targetIds.includes(walker.character.id));
    const targetZoom = focused.length > 1 ? 1.9 : focused.length === 1 ? 2.25 : 1;
    const meanX = focused.reduce((sum, { x }) => sum + x, 0) / focused.length;
    const meanY = focused.reduce((sum, { y }) => sum + y - 56, 0) / focused.length;
    const halfW = townWidth / (2 * targetZoom);
    const halfH = townHeight / (2 * targetZoom);
    const targetX = focused.length ? Math.min(townWidth - halfW, Math.max(halfW, meanX)) : townWidth / 2;
    const targetY = focused.length ? Math.min(townHeight - halfH, Math.max(halfH, meanY)) : townHeight / 2;
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-3.7 * delta);
    camera.x += (targetX - camera.x) * ease;
    camera.y += (targetY - camera.y) * ease;
    camera.zoom += (targetZoom - camera.zoom) * ease;

    if (context) {
      context.clearRect(0, 0, townWidth, townHeight);
      context.save();
      const viewHalfWidth = townWidth / (2 * camera.zoom);
      const viewHalfHeight = townHeight / (2 * camera.zoom);
      viewX = Math.min(townWidth - viewHalfWidth, Math.max(viewHalfWidth, camera.x));
      viewY = Math.min(townHeight - viewHalfHeight, Math.max(viewHalfHeight, camera.y));
      context.translate(townWidth / 2, townHeight / 2);
      context.scale(camera.zoom, camera.zoom);
      context.translate(-viewX, -viewY);
      if (map.complete && map.naturalWidth) context.drawImage(map, 0, 0, townWidth, townHeight);

      const drawOrder = positions.map((position) => {
        const { walker } = position;
        const arriving = greeting?.id === walker.character.id;
        const interacting = townTime < walker.until;
        const foreground = interacting || player?.id === walker.character.id;
        return { ...position, arriving, interacting, layer: arriving ? 2 : foreground ? 1 : 0 };
      }).sort((a, b) => a.layer - b.layer || a.y - b.y);
      for (const { walker, x, y, headingX, headingY, arriving, interacting } of drawOrder) {
        const { sprite, character } = walker;
        if (!sprite.complete || !sprite.naturalWidth) continue;
        const controlled = player?.id === character.id;
        const parked = walker.playerPosition && destination?.id !== character.id;
        if (character.rig === "humanoid" && walker.rig === undefined) walker.rig = prepareHumanoid(sprite);
        if (!character.rig && character.landmarks && walker.freehandRig === undefined) {
          walker.freehandRig = prepareFreehandRig(sprite, character.landmarks) ?? null;
        }
        const articulated = walker.rig || walker.freehandRig;
        const greetingProgress = arriving && greeting
          ? reducedMotion.matches ? 0.43 : (townTime - greeting.startedAt) / welcomeDuration : undefined;
        const encounterProgress = interacting ? 1 - (walker.until - townTime) / encounterDuration : undefined;
        const stride = !arriving && !interacting && (walker.playerPosition ? !parked : walker.activity.kind === "walk");
        let rest: RestMotion | undefined;
        if (!reducedMotion.matches && !arriving && !interacting) {
          if (parked) rest = { kind: "idle", elapsed: townTime + walker.speed, amount: 1 };
          else if (!walker.playerPosition && walker.activity.kind !== "walk") {
            const elapsed = townTime - walker.activity.start;
            const fade = Math.max(0, Math.min(1, elapsed / 0.3, (walker.activity.end - townTime) / 0.35));
            rest = { kind: walker.activity.kind, elapsed, amount: fade * fade * (3 - 2 * fade) };
          }
        }
        const phase = walker.travel * Math.PI / 34;
        const cutoutRest = !articulated && rest ? restPose(rest) : undefined;
        const hop = articulated ? 0 : encounterProgress !== undefined ? Math.sin(encounterProgress * Math.PI) * 16
          : cutoutRest ? cutoutRest.bounce : stride ? Math.abs(Math.sin(phase)) * 4 : 0;
        const width = walker.rig ? 72 : Math.min(116, 112 * sprite.naturalWidth / sprite.naturalHeight);
        const height = walker.rig ? 112 : Math.min(112, 116 * sprite.naturalHeight / sprite.naturalWidth);

        context.fillStyle = "#3d41334d";
        context.beginPath();
        context.ellipse(x, y + 1, Math.max(12, width * 0.38), 7, 0, 0, Math.PI * 2);
        context.fill();
        context.save();
        context.translate(x, y - (reducedMotion.matches ? 0 : hop));
        if (cutoutRest) {
          context.rotate(cutoutRest.lean);
          context.scale(1 - cutoutRest.stretch * 0.5, 1 + cutoutRest.stretch);
        } else if (!reducedMotion.matches && !articulated && (stride || interacting)) {
          context.rotate(Math.sin(interacting ? townTime * 8 : phase) * (interacting ? 0.13 : 0.075));
        }
        context.scale(arriving ? 1 : interacting || walker.playerPosition ? walker.faces : Math.sign(headingX * walker.direction) || 1, 1);
        context.shadowColor = "#fff8e7";
        context.shadowBlur = 5;
        if (articulated) {
          if (reducedMotion.matches) walker.gaitAmount = 0;
          else if (moving) walker.gaitAmount += ((stride ? 1 : 0) - walker.gaitAmount) * (1 - Math.exp(-14 * delta));
          const gait = walker.gaitAmount < 0.005 ? null : {
            travel: walker.travel, across: Math.abs(headingX), depth: headingY * (controlled ? 1 : walker.direction) * 0.3,
            amount: walker.gaitAmount,
          };
          if (walker.rig) drawHumanoid(context, walker.rig, gait, greetingProgress ?? encounterProgress, rest);
          else if (walker.freehandRig) drawFreehandRig(context, walker.freehandRig, width, height, gait, greetingProgress ?? encounterProgress, rest);
        } else {
          if (greetingProgress !== undefined) {
            walker.waveAnchor ??= findCutoutAnchor(sprite);
            drawCutoutWave(context, width, height, greetingProgress, walker.waveAnchor);
          }
          context.drawImage(sprite, -width / 2, -height, width, height);
        }
        context.restore();

        if (targetIds.includes(character.id) && camera.zoom > 1.12) {
          context.font = "600 14px system-ui";
          context.textAlign = "center";
          context.textBaseline = "middle";
          const labelWidth = Math.min(context.measureText(character.name).width + 22, 190);
          const labelY = y - height - 29;
          context.fillStyle = "#fffaf0";
          context.beginPath();
          context.roundRect(x - labelWidth / 2, labelY, labelWidth, 23, 10);
          context.fill();
          context.fillStyle = "#312a44";
          context.fillText(character.name, x, labelY + 11.5, labelWidth - 12);
        }

        if (interacting) {
          context.fillStyle = "#fff4bd";
          context.font = "24px Georgia";
          context.textAlign = "center";
          context.fillText("✦", x + width / 2, y - height / 2, 30);
        }

        if (controlled && player.dialogue) {
          context.font = "600 13px system-ui";
          const lines = [""];
          for (const word of player.dialogue.match(/\S{1,24}/gu) ?? []) {
            const index = lines.length - 1;
            const candidate = lines[index] ? lines[index] + " " + word : word;
            if (context.measureText(candidate).width > 190 && lines[index]) lines.push(word);
            else lines[index] = candidate;
          }
          const bubbleWidth = Math.min(210, 20 + Math.max(...lines.map((line) => context.measureText(line).width)));
          const bubbleHeight = 10 + 17 * lines.length;
          const left = Math.min(viewX + viewHalfWidth - bubbleWidth - 8, Math.max(viewX - viewHalfWidth + 8, x - bubbleWidth / 2));
          const top = Math.max(viewY - viewHalfHeight + 8, y - height - 34 - bubbleHeight);
          context.fillStyle = "#fffdf7";
          context.beginPath();
          context.roundRect(left, top, bubbleWidth, bubbleHeight, 8);
          context.fill();
          context.fillStyle = "#312a44";
          context.textAlign = "center";
          context.textBaseline = "middle";
          lines.forEach((line, index) => context.fillText(line, left + bubbleWidth / 2, top + 13 + index * 17, bubbleWidth - 16));
        }
      }
      context.restore();
    }

    frame = window.requestAnimationFrame(tick);
  }

  frame = window.requestAnimationFrame(tick);
  return {
    update,
    moveTo(id: string, fractionX: number, fractionY: number) {
      setDestination(id, viewX + (fractionX - 0.5) * townWidth / camera.zoom, viewY + (fractionY - 0.5) * townHeight / camera.zoom);
    },
    moveBy(id: string, dx: number, dy: number) {
      const walker = walkers.get(id);
      if (!walker) return;
      const point = destination?.id === id ? destination : walker.playerPosition ?? pathPoint(walker.distance);
      setDestination(id, point.x + dx, point.y + dy);
    },
    stopMoving() { destination = undefined; },
    dispose: () => window.cancelAnimationFrame(frame),
  };
}
