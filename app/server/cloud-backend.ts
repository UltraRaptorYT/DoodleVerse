import { backendTokenHeader, frontendOriginHeader } from "../cloud-protocol";

export async function cloudBackend(request: Request) {
  const origin = process.env.DOODLEVERSE_CLOUD_ORIGIN;
  const token = process.env.DOODLEVERSE_BACKEND_TOKEN;
  if (!origin && !token) return null;
  if (!origin || !token) return Response.json({ error: "The Cloudflare backend is not configured." }, { status: 503 });

  const incoming = new URL(request.url);
  const headers = new Headers();
  for (const name of ["accept", "content-type", "cookie", "origin", "last-event-id", "if-none-match"]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set(backendTokenHeader, token);
  headers.set(frontendOriginHeader, incoming.origin);

  const options: RequestInit & { duplex?: "half" } = {
    method: request.method, headers, signal: request.signal, cache: "no-store", redirect: "manual",
  };
  if (request.body) {
    options.body = request.body;
    options.duplex = "half";
  }
  try {
    const response = await fetch(new URL(incoming.pathname + incoming.search, origin), options);
    const outgoing = new Headers();
    for (const name of ["cache-control", "content-type", "etag", "x-accel-buffering", "x-content-type-options", "retry-after"]) {
      const value = response.headers.get(name);
      if (value !== null) outgoing.set(name, value);
    }
    for (const cookie of response.headers.getSetCookie()) outgoing.append("set-cookie", cookie);
    return new Response(response.body, { status: response.status, headers: outgoing });
  } catch {
    return Response.json({ error: "The Cloudflare backend is unavailable." }, { status: 502 });
  }
}
