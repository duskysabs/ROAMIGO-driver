import { uuid } from "@/lib/driver";

export type TripVersions = { departureVersion: string; vehicleVersion: string; routeVersion: string };
type UpdatedTrip = TripVersions & { id: string; bookingId: string; departure: string; vehicle: string; stops: string[] };
type Handoff = { id: string; title: string; message: string; actionUrl: string };

function row(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const versions = ({ departureVersion, vehicleVersion, routeVersion }: TripVersions): TripVersions => ({ departureVersion, vehicleVersion, routeVersion });

export function changedTripFields(before: TripVersions, after: TripVersions) {
  return {
    departure: before.departureVersion !== after.departureVersion,
    vehicle: before.vehicleVersion !== after.vehicleVersion,
    stops: before.routeVersion !== after.routeVersion,
  };
}

export type TripChange = { trip: UpdatedTrip; fields: ReturnType<typeof changedTripFields> };

function isTrip(value: unknown): value is UpdatedTrip {
  return row(value) && uuid(value.id) && uuid(value.bookingId) && typeof value.departure === "string" && Number.isFinite(Date.parse(value.departure)) &&
    typeof value.vehicle === "string" && Array.isArray(value.stops) && value.stops.every((stop) => typeof stop === "string") &&
    [value.departureVersion, value.vehicleVersion, value.routeVersion].every((version) => typeof version === "string" && /^[a-f0-9]{64}$/.test(version));
}

function isHandoff(value: unknown): value is Handoff {
  return row(value) && uuid(value.id) && typeof value.title === "string" && typeof value.message === "string" &&
    typeof value.actionUrl === "string" && value.actionUrl.startsWith("/turnaround?assignmentId=") && uuid(value.actionUrl.slice("/turnaround?assignmentId=".length));
}

export function parseDriverUpdates(value: unknown) {
  if (!row(value) || !Array.isArray(value.trips) || !Array.isArray(value.handoffs)) return null;
  return { trips: value.trips.filter(isTrip), handoffs: value.handoffs.filter(isHandoff) };
}
