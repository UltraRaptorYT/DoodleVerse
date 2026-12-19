import { backendTokenHeader } from "../app/cloud-protocol";
import { isEventSlug } from "../app/events";
import { TownRoom } from "./town-room";
import { hash, hostSession, isHost, matchesSecret, privateHeaders, sessionToken } from "./host-auth";
import { latestCharacters, readCamera } from "./town-store";

export { TownRoom };

async function getArtwork(request: Request, env: Env, event: string, id: string) {
  const item = await env.DB.prepare("SELECT image_key, status FROM doodle_submissions WHERE event = ? AND id = ?")
    .bind(event, id).first<{ image_key: string; status: string }>();
  if (!item || (item.status !== "approved" && !await isHost(env.DB, sessionToken(request)))) {
    return new Response(null, { status: 404, headers: privateHeaders });
  }
  const object = await env.ARTWORK.get(item.image_key);
  if (!object) return new Response(null, { status: 404, headers: privateHeaders });
  return new Response(object.body, { headers: {
    ...privateHeaders, "Content-Type": "image/png", "X-Content-Type-Options": "nosniff",
  } });
}

export default {
  async fetch(request, env, ctx) {
    if (!matchesSecret(env.BACKEND_TOKEN, request.headers.get(backendTokenHeader))) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/admin/session") return await hostSession(request, env);
      const [, api, events, event, action, asset, rest] = url.pathname.split("/");
      if (api !== "api" || events !== "events" || !event || !isEventSlug(event) || !action || rest !== undefined) {
        return new Response(null, { status: 404 });
      }
      if (asset !== undefined) {
        return action === "artwork" && /^[\da-f-]{36}$/.test(asset) && request.method === "GET"
          ? await getArtwork(request, env, event, asset) : new Response(null, { status: 404 });
      }
      if (action === "characters" && request.method === "GET") {
        const characters = await latestCharacters(env.DB, event);
        const etag = '"' + hash(characters.map(({ id }) => id).join(",")) + '"';
        const headers = { ETag: etag, "Cache-Control": "private, no-cache" };
        if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });
        return Response.json(characters, { headers });
      }
      if (action === "screen-settings" && request.method === "GET") {
        return Response.json(await readCamera(env.DB, event), { headers: privateHeaders });
      }

      const room = ctx.exports.TownRoom.getByName(event);
      if (action === "characters" && request.method === "POST") return await room.submit(event, request);
      if (action === "screen-settings" && request.method === "PUT") return await room.setCamera(event, request);
      if (action === "moderation" && request.method === "PUT") return await room.moderate(event, request);
      if (action === "live" && request.method === "GET") {
        return await room.streamTown(event, url.searchParams.get("host") === "1", sessionToken(request), request.headers.get("Last-Event-ID"));
      }
      return new Response(null, { status: 404 });
    } catch (error) {
      console.error("DoodleVerse request failed", { method: request.method, path: url.pathname, error: String(error) });
      return Response.json({ error: "The town server could not complete this request." }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
