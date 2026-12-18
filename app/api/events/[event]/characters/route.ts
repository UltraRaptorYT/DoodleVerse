import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isEventSlug, maxImageBytes, maxImageSide, maxNameLength, type Character } from "../../../../events";

const maxBodyBytes = Math.ceil(maxImageBytes / 3) * 4 + 1024;
const imagePrefix = "data:image/png;base64,";
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

async function readSubmission(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBodyBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const result: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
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
  return { name, image: result.image };
}

function directoryFor(event: string) {
  return join(process.cwd(), ".doodleverse", event);
}

export async function GET(request: Request, context: RouteContext<"/api/events/[event]/characters">) {
  const { event } = await context.params;
  if (!isEventSlug(event)) return Response.json({ error: "Event not found." }, { status: 404 });

  const directory = directoryFor(event);
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const latest = files.filter((file) => /^\d+-[\da-f-]+\.json$/.test(file)).sort().slice(-30);
  const etag = '"' + createHash("sha256").update(latest.join(",")).digest("hex") + '"';
  const headers = { ETag: etag, "Cache-Control": "private, no-cache" };
  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });

  const characters = await Promise.all(latest.map(async (file) => (
    JSON.parse(await readFile(join(directory, file), "utf8")) as Character
  )));
  return Response.json(characters, { headers });
}

export async function POST(request: Request, context: RouteContext<"/api/events/[event]/characters">) {
  const { event } = await context.params;
  if (!isEventSlug(event)) return Response.json({ error: "Event not found." }, { status: 404 });

  const submission = await readSubmission(request).catch(() => null);
  if (!submission) return Response.json({ error: "Send a character name and a smaller drawing." }, { status: 400 });

  const character: Character = { id: randomUUID(), ...submission };
  const directory = directoryFor(event);
  await mkdir(directory, { recursive: true });
  const filename = join(directory, Date.now() + "-" + character.id + ".json");
  const pendingFile = filename + ".tmp";
  try {
    await writeFile(pendingFile, JSON.stringify(character), { flag: "wx" });
    await rename(pendingFile, filename);
  } catch (error) {
    await unlink(pendingFile).catch(() => {});
    throw error;
  }
  return Response.json({ id: character.id, name: character.name }, { status: 201 });
}
