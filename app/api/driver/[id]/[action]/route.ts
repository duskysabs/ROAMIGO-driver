import { NextResponse } from "next/server";
import { backendRequest, BackendRequestError } from "@/lib/api/backend";
import { driverSession } from "@/lib/auth/session";
import { command } from "@/lib/driver";
import { ISSUE_PHOTO_TYPES, MAX_ISSUE_PHOTOS, MAX_ISSUE_PHOTO_BYTES, MAX_ISSUE_UPLOAD_BYTES } from "@/lib/issue-photos";

const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: { "Cache-Control": "no-store" } });
const photoLimitMessage = "Attach up to three JPEG, PNG or WebP photos, up to 1 MB each.";

class UploadTooLarge extends Error {}

async function readIssueUpload(request: Request, contentType: string) {
  if (Number(request.headers.get("content-length")) > MAX_ISSUE_UPLOAD_BYTES) throw new UploadTooLarge();
  let bytes = 0;
  const stream = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > MAX_ISSUE_UPLOAD_BYTES) throw new UploadTooLarge();
      controller.enqueue(chunk);
    },
  }));
  return new Response(stream, { headers: { "Content-Type": contentType } }).formData();
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string; action: string }> }) {
  if (request.headers.get("origin") !== new URL(process.env.APP_ORIGIN || request.url).origin) return json({ message: "Origin denied" }, 403);
  const session = await driverSession();
  if (session.status !== "ready") {
    return json({ message: "Driver session unavailable" }, session.status === "unavailable" ? 503 : session.status === "anonymous" ? 401 : 403);
  }

  const { id, action } = await params;
  const contentType = request.headers.get("content-type") ?? "";
  const multipart = /^multipart\/form-data(?:;|$)/i.test(contentType);
  const headers = new Headers({ Authorization: `Bearer ${session.token}` });
  let path: string;
  let body: string | FormData;
  try {
    if (multipart) {
      if (action !== "report-issue") return json({ message: "Invalid action or note" }, 400);
      const upload = await readIssueUpload(request, contentType);
      const photos = upload.getAll("photos");
      const input = command(id, action, { reason: upload.get("reason") });
      if (!input || typeof input.body.description !== "string" || upload.getAll("reason").length !== 1 || [...upload.keys()].some((key) => key !== "reason" && key !== "photos")) {
        return json({ message: "Invalid issue description or attachments." }, 400);
      }
      if (photos.length > MAX_ISSUE_PHOTOS || photos.some((photo) => typeof photo === "string" || !ISSUE_PHOTO_TYPES.includes(photo.type) || photo.size < 1 || photo.size > MAX_ISSUE_PHOTO_BYTES)) {
        return json({ message: photoLimitMessage }, 400);
      }
      path = input.path;
      body = new FormData();
      body.set("description", input.body.description);
      for (const photo of photos) body.append("photos", photo);
    } else {
      const input = command(id, action, await request.json());
      if (!input) return json({ message: "Invalid action or note" }, 400);
      path = input.path;
      body = JSON.stringify(input.body);
      headers.set("Content-Type", "application/json");
    }
  } catch (error) {
    return error instanceof UploadTooLarge
      ? json({ message: photoLimitMessage }, 413)
      : json({ message: "Invalid command" }, 400);
  }

  try {
    return json(await backendRequest(path, { method: "POST", headers, body, signal: AbortSignal.timeout(30000) }));
  } catch (error) {
    const status = error instanceof BackendRequestError && [400, 401, 403, 404, 409, 413, 429].includes(error.status) ? error.status : 503;
    const message = status === 409
      ? "The current state or schedule does not allow this action. Refresh and contact Staff if necessary."
      : multipart && (status === 400 || status === 413) ? photoLimitMessage : "The result could not be confirmed.";
    return json({ message }, status);
  }
}
