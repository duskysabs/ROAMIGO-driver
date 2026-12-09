import { backendRequest } from "@/lib/api/backend";
import { driverSession } from "@/lib/auth/session";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await driverSession();
  if (session.status !== "ready") {
    return new Response(null, { status: session.status === "unavailable" ? 503 : session.status === "anonymous" ? 401 : 403, headers });
  }
  try {
    return Response.json(await backendRequest("driver/updates", { headers: { Authorization: `Bearer ${session.token}` } }), { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
