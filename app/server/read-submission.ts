import { Buffer } from "node:buffer";
import { drawingHeight, maxImageBytes, maxImageSide, maxNameLength, type Character } from "../events";

const maxBodyBytes = Math.ceil(maxImageBytes / 3) * 4 + 1024;
export const imagePrefix = "data:image/png;base64,";
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export async function readJsonBody(request: Request, limit: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function readSubmission(request: Request): Promise<Omit<Character, "id"> | null> {
  const result = await readJsonBody(request, maxBodyBytes);
  if (!result || typeof result !== "object" || !("name" in result) || !("image" in result)) return null;
  const name = typeof result.name === "string" ? result.name.trim() : "";
  if (!name || name.length > maxNameLength || /[\u0000-\u001f\u007f]/.test(name)) return null;
  if (typeof result.image !== "string" || !result.image.startsWith(imagePrefix)) return null;

  const encoded = result.image.slice(imagePrefix.length);
  const png = Buffer.from(encoded, "base64");
  if (png.length < 33 || png.length > maxImageBytes || png.toString("base64") !== encoded) return null;
  if (!png.subarray(0, 8).equals(pngSignature) || png.toString("ascii", 12, 16) !== "IHDR") return null;
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width < 1 || height < 1 || width > maxImageSide || height > maxImageSide) return null;
  const rig = "rig" in result ? result.rig : undefined;
  if (rig !== undefined && (rig !== "humanoid" || width !== maxImageSide || height !== drawingHeight)) return null;
  return { name, image: result.image, rig };
}

