import type { Character } from "./events";

export const townWidth = 1440;
export const townHeight = 864;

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
      return { x: segment.x + segment.dx * fraction, y: segment.y + segment.dy * fraction, dx: segment.dx };
    }
    remaining -= segment.length;
  }
  return { ...segments[0] };
}

type Walker = {
  character: Character;
  sprite: HTMLImageElement;
  distance: number;
  direction: number;
  speed: number;
  until: number;
  readyAt: number;
  faces: number;
};

export type CameraMode = "auto" | "wide" | "follow";
export type TownControls = { mode: CameraMode; selected: string; paused: boolean };

export function playTown(canvas: HTMLCanvasElement, getCharacters: () => Character[], getControls: () => TownControls) {
  const context = canvas.getContext("2d");
  if (!context) return () => {};

  const map = new window.Image();
  map.src = "/town/map.webp";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const walkers = new Map<string, Walker>();
  let currentCharacters: Character[] | null = null;
  let nextIndex = 0;
  let frame = 0;
  let lastTime = 0;
  let townTime = 0;
  let spotlight: string[] = [];
  let spotlightUntil = 0;
  let nextSpotlight = 2.4;
  let nextWalker = 0;
  let newArrival: string | undefined;
  let encounter: string[] = [];
  const camera = { x: townWidth / 2, y: townHeight / 2, zoom: 1 };

  function sync(characters: Character[]) {
    const ids = new Set(characters.map(({ id }) => id));
    for (const id of walkers.keys()) {
      if (!ids.has(id)) walkers.delete(id);
    }
    for (const character of characters) {
      if (walkers.has(character.id)) continue;
      const sprite = new window.Image();
      sprite.src = character.image;
      const index = nextIndex++;
      walkers.set(character.id, {
        character,
        sprite,
        distance: pathLength * ((0.11 + 0.29 * index) % 1),
        direction: index % 2 === 0 ? 1 : -1,
        speed: 52 + (index % 5) * 5,
        until: 0,
        readyAt: townTime + 1,
        faces: 1,
      });
      if (currentCharacters && index >= 3) newArrival = character.id;
    }
    currentCharacters = characters;
  }

  function tick(now: number) {
    const delta = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
    lastTime = now;
    const characters = getCharacters();
    if (characters !== currentCharacters) sync(characters);
    const controls = getControls();
    const moving = !controls.paused && !reducedMotion.matches;
    if (moving) townTime += delta;

    const positions = Array.from(walkers.values(), (walker) => {
      if (moving && walker.until <= townTime) walker.distance += walker.direction * walker.speed * delta;
      return { walker, ...pathPoint(walker.distance) };
    });

    if (moving) {
      for (let i = 0; i < positions.length; i++) {
        const a = positions[i];
        if (a.walker.readyAt > townTime) continue;
        for (let j = i + 1; j < positions.length; j++) {
          const b = positions[j];
          if (b.walker.readyAt > townTime || Math.hypot(a.x - b.x, a.y - b.y) > 76) continue;
          a.walker.until = b.walker.until = townTime + 1.35;
          a.walker.readyAt = b.walker.readyAt = townTime + 10;
          a.walker.faces = a.x < b.x ? 1 : -1;
          b.walker.faces = -a.walker.faces;
          encounter = [a.walker.character.id, b.walker.character.id];
          break;
        }
      }
    }

    if (moving && controls.mode === "auto" && townTime >= nextSpotlight && positions.length) {
      const fallback = positions[nextWalker++ % positions.length].walker.character.id;
      spotlight = newArrival ? [newArrival] : encounter.length ? encounter : [fallback];
      newArrival = undefined;
      encounter = [];
      spotlightUntil = townTime + 4.3;
      nextSpotlight = townTime + 8.5;
    }

    const targetIds = controls.mode === "follow" ? [controls.selected]
      : controls.mode === "auto" && townTime < spotlightUntil ? spotlight : [];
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
      const viewX = Math.min(townWidth - viewHalfWidth, Math.max(viewHalfWidth, camera.x));
      const viewY = Math.min(townHeight - viewHalfHeight, Math.max(viewHalfHeight, camera.y));
      context.translate(townWidth / 2, townHeight / 2);
      context.scale(camera.zoom, camera.zoom);
      context.translate(-viewX, -viewY);
      if (map.complete && map.naturalWidth) context.drawImage(map, 0, 0, townWidth, townHeight);

      positions.sort((a, b) => a.y - b.y);
      for (const { walker, x, y, dx } of positions) {
        const { sprite, character } = walker;
        if (!sprite.complete || !sprite.naturalWidth) continue;
        const interacting = townTime < walker.until;
        const phase = townTime * 10 + walker.speed;
        const hop = interacting ? Math.sin((walker.until - townTime) / 1.35 * Math.PI) * 16 : Math.abs(Math.sin(phase)) * 6;
        const width = Math.min(116, 112 * sprite.naturalWidth / sprite.naturalHeight);
        const height = Math.min(112, 116 * sprite.naturalHeight / sprite.naturalWidth);

        context.fillStyle = "#3d41334d";
        context.beginPath();
        context.ellipse(x, y + 1, Math.max(12, width * 0.38), 7, 0, 0, Math.PI * 2);
        context.fill();
        context.save();
        context.translate(x, y - (reducedMotion.matches ? 0 : hop));
        context.rotate(reducedMotion.matches ? 0 : Math.sin(phase * 0.5) * (interacting ? 0.13 : 0.075));
        context.scale(interacting ? walker.faces : Math.sign(dx * walker.direction) || 1, 1);
        context.shadowColor = "#fff8e7";
        context.shadowBlur = 5;
        context.drawImage(sprite, -width / 2, -height, width, height);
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
      }
      context.restore();
    }

    frame = window.requestAnimationFrame(tick);
  }

  frame = window.requestAnimationFrame(tick);
  return () => window.cancelAnimationFrame(frame);
}
