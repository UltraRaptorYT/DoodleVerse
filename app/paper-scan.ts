import { drawingHeight, maxImageSide } from "./events";

export type ScanPoint = { x: number; y: number };

export function straightenScan(photo: HTMLCanvasElement, corners: ScanPoint[], target: HTMLCanvasElement) {
  const [a, b, c, d] = corners;
  // All four turns must have the same orientation, in the order shown on screen.
  if (!corners.every((point, index) => {
    const next = corners[(index + 1) % 4];
    const last = corners[(index + 2) % 4];
    return (next.x - point.x) * (last.y - next.y) - (next.y - point.y) * (last.x - next.x) > 100;
  })) return false;

  const source = photo.getContext("2d");
  const output = target.getContext("2d");
  if (!source || !output) return false;
  const { width, height } = photo;
  const pixels = source.getImageData(0, 0, width, height).data;
  const result = output.createImageData(maxImageSide, drawingHeight);

  // Project from the rectangular rig canvas into the quadrilateral in the photo.
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / determinant;
  const h = (dx1 * dy3 - dx3 * dy1) / determinant;
  const ax = b.x * (1 + g) - a.x, ay = b.y * (1 + g) - a.y;
  const bx = d.x * (1 + h) - a.x, by = d.y * (1 + h) - a.y;
  for (let y = 0; y < drawingHeight; y++) {
    for (let x = 0; x < maxImageSide; x++) {
      // Clear the registration marks at the four edges.
      if ((x < 18 || x >= maxImageSide - 18) && (y < 18 || y >= drawingHeight - 18)) continue;
      const u = x / maxImageSide, v = y / drawingHeight;
      const scale = 1 + g * u + h * v;
      const col = Math.min(width - 1, Math.max(0, Math.round((ax * u + bx * v + a.x) / scale)));
      const row = Math.min(height - 1, Math.max(0, Math.round((ay * u + by * v + a.y) / scale)));
      const from = (row * width + col) * 4;
      const to = (y * maxImageSide + x) * 4;
      const r = pixels[from], green = pixels[from + 1], blue = pixels[from + 2];
      const chroma = Math.max(r, green, blue) - Math.min(r, green, blue);
      const light = (r + green + blue) / 3;
      if (!pixels[from + 3] || (light > 137 && chroma < 16) || light > 244) continue;
      result.data[to] = Math.round(r / 17) * 17;
      result.data[to + 1] = Math.round(green / 17) * 17;
      result.data[to + 2] = Math.round(blue / 17) * 17;
      result.data[to + 3] = 255;
    }
  }
  output.putImageData(result, 0, 0);
  return true;
}
