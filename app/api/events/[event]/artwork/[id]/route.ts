import { cloudBackend } from "../../../../../server/cloud-backend";

export async function GET(request: Request) {
  return await cloudBackend(request) ?? new Response(null, { status: 404 });
}
