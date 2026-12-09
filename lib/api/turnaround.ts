import "server-only";
import { backendRequest, BackendRequestError } from "@/lib/api/backend";
import { parseTurnaround, type Turnaround } from "@/lib/driver";

export async function loadCurrentTurnaround(token: string): Promise<{
  record: Turnaround | null;
  loadFailed: boolean;
}> {
  try {
    const response = await backendRequest<unknown>("driver/turnarounds/current", {
      headers: { Authorization: `Bearer ${token}` },
    });
    return { record: parseTurnaround(response), loadFailed: false };
  } catch (error) {
    return { record: null, loadFailed: !(error instanceof BackendRequestError && error.status === 404) };
  }
}
