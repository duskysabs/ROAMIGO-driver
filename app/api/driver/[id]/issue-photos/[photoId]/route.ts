import { backendResponse, BackendRequestError } from "@/lib/api/backend";
import { driverSession } from "@/lib/auth/session";
import { uuid } from "@/lib/driver";
import { ISSUE_PHOTO_TYPES } from "@/lib/issue-photos";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const headers = {
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "X-Content-Type-Options": "nosniff",
  };
  const { id, photoId } = await params;
  if (!uuid(id) || !uuid(photoId)) return new Response(null, { status: 404, headers });
  const session = await driverSession();
  if (session.status !== "ready") {
    return new Response(null, { status: session.status === "unavailable" ? 503 : session.status === "anonymous" ? 401 : 403, headers });
  }

  try {
    const response = await backendResponse(`driver/turnarounds/${id}/issue-photos/${photoId}`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    const contentType = response.headers.get("content-type") ?? "";
    if (!ISSUE_PHOTO_TYPES.includes(contentType)) return new Response(null, { status: 502, headers });
    return new Response(response.body, { headers: { ...headers, "Content-Type": contentType } });
  } catch (error) {
    const status = error instanceof BackendRequestError && [401, 403, 404].includes(error.status) ? error.status : 503;
    return new Response(null, { status, headers });
  }
}
