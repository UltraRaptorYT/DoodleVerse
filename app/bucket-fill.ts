type Span = { x: number; y: number; width: number };
export type Fill = { spans: Span[]; color: string };

export function collectFill(canvas: HTMLCanvasElement, x: number, y: number, color: string, guide?: HTMLCanvasElement | null): Fill | null {
  const { width, height } = canvas;
  const col = Math.floor(x), row = Math.floor(y);
  if (col < 0 || row < 0 || col >= width || row >= height) return null;

  // Sample the visible guide and drawing, then apply paint to the artwork alone.
  const sample = document.createElement("canvas");
  sample.width = width;
  sample.height = height;
  const context = sample.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  if (guide) context.drawImage(guide, 0, 0);
  context.drawImage(canvas, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;
  const start = row * width + col;
  const rgba = pixels.subarray(start * 4, start * 4 + 4);
  const rgb = Number.parseInt(color.slice(1), 16);
  if (rgba[3] === 255 && rgba[0] === (rgb >> 16) && rgba[1] === ((rgb >> 8) & 255) && rgba[2] === (rgb & 255)) return null;

  const seen = new Uint8Array(width * height);
  const queue = new Uint32Array(seen.length);
  const tolerance = 24;
  let end = 0;
  function enqueue(index: number) {
    if (seen[index]) return;
    const offset = index * 4;
    if (Math.abs(pixels[offset + 3] - rgba[3]) > tolerance) return;
    if (rgba[3] > tolerance && (
      Math.abs(pixels[offset] - rgba[0]) > tolerance ||
      Math.abs(pixels[offset + 1] - rgba[1]) > tolerance ||
      Math.abs(pixels[offset + 2] - rgba[2]) > tolerance
    )) return;
    seen[index] = 1;
    queue[end++] = index;
  }
  enqueue(start);
  for (let i = 0; i < end; i++) {
    const index = queue[i];
    const column = index % width;
    if (column > 0) enqueue(index - 1);
    if (column < width - 1) enqueue(index + 1);
    if (index >= width) enqueue(index - width);
    if (index < seen.length - width) enqueue(index + width);
  }

  const spans: Span[] = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      if (!seen[y * width + x]) {
        x++;
        continue;
      }
      const left = x;
      while (x < width && seen[y * width + x]) x++;
      spans.push({ x: left, y, width: x - left });
    }
  }
  return { spans, color };
}

export function applyFill(context: CanvasRenderingContext2D, { spans, color }: Fill) {
  context.globalCompositeOperation = "source-over";
  context.fillStyle = color;
  for (const span of spans) context.fillRect(span.x, span.y, span.width, 1);
}
