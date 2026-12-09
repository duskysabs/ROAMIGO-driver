import type { Trip, Turnaround } from "@/lib/driver";

export const turnaroundChecks = [
  { action: "CLEANING", label: "Cleaning", field: "cleaningCompletedAt" },
  { action: "INSPECTION", label: "Inspection", field: "inspectionCompletedAt" },
  { action: "REFUELING", label: "Refueling", field: "refuelingCompletedAt" },
] as const;

export function turnaroundStatus(record: Turnaround) {
  const completed = turnaroundChecks.filter(({ field }) => record[field]).length;
  const issuePending = Boolean(record.issueReportedAt && !record.issueResolvedAt);
  const title = issuePending
    ? "Awaiting Staff review"
    : record.status === "READY" ? "Awaiting Staff release" : "Post-trip checks due";
  return { completed, issuePending, title };
}

const tripStates: Record<string, string> = {
  DISPATCHED: "Awaiting acceptance",
  ACKNOWLEDGED: "Assignment accepted",
  EN_ROUTE: "En route to pickup",
  ARRIVED: "Arrived at pickup",
  STARTED: "Trip in progress",
  ENDED: "Trip complete",
  DECLINED: "Assignment declined",
};

export function tripStatus(state: string) {
  return Object.hasOwn(tripStates, state)
    ? tripStates[state]
    : state.toLowerCase().replaceAll("_", " ");
}

export function tripStatusTone(state: string) {
  if (state === "DISPATCHED") return "warning";
  if (state === "ENDED") return "success";
  return Object.hasOwn(tripStates, state) && state !== "DECLINED" ? "active" : "muted";
}

export function stopLabel(stop: Trip["stops"][number]) {
  if (stop.stopType === "PICKUP") return "Pickup";
  if (stop.stopType === "DROPOFF") return "Drop-off";
  return "Scheduled stop";
}

export function stopNavigationHref(tripId: string, sequenceNumber: number) {
  return `/api/navigation/${tripId}?stopSequence=${sequenceNumber}`;
}

export function routeEndpoints(stops: Trip["stops"]) {
  return {
    pickup: stops.find((stop) => stop.stopType === "PICKUP"),
    dropoff: stops.findLast((stop) => stop.stopType === "DROPOFF"),
  };
}

const day = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  weekday: "long",
  month: "long",
  day: "numeric",
});

export const driverDay = (value: Date) => day.format(value);

const scheduleDate = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", weekday: "short" });
const scheduleTime = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });

export function tripSchedule(value: string) {
  const date = new Date(value);
  return { date: scheduleDate.format(date), time: scheduleTime.format(date) };
}
