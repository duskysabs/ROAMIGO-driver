import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import StatusBadge from "@/components/ui/status-badge";
import DriverPageHeader from "@/components/DriverPageHeader";
import DriverShell from "@/components/DriverShell";
import LogoutButton from "@/components/LogoutButton";
import RefreshButton from "@/components/RefreshButton";
import { backendRequest } from "@/lib/api/backend";
import { loadCurrentTurnaround } from "@/lib/api/turnaround";
import { driverSession } from "@/lib/auth/session";
import { displayDate, parseTrip, uuid, type Trip } from "@/lib/driver";
import { driverDay, routeEndpoints, stopLabel, tripSchedule, tripStatus, tripStatusTone, turnaroundChecks, turnaroundStatus } from "@/lib/driver-display";

const tripPriority = ["STARTED", "ARRIVED", "EN_ROUTE", "ACKNOWLEDGED", "DISPATCHED"];

type ActiveTurnaround = NonNullable<Awaited<ReturnType<typeof loadCurrentTurnaround>>["record"]>;

function TurnaroundCard({ record, trip }: { record: ActiveTurnaround; trip?: Trip }) {
  const { title, completed, issuePending } = turnaroundStatus(record);
  const ready = record.status === "READY" && !issuePending;
  return (
    <Card padding="sm" className="space-y-3">
      <div>
        <StatusBadge tone={issuePending ? "warning" : ready ? "success" : "active"}>
          {issuePending ? "Vehicle issue reported" : ready ? "Checks complete" : "Trip complete"}
        </StatusBadge>
        <h2 className="mt-1.5 text-xl font-extrabold tracking-tight">{title}</h2>
        {trip ? <p className="wrap-anywhere text-sm text-muted-foreground">{trip.vehicle.vehicleModel} · {trip.vehicle.plateNumber}</p> : null}
      </div>
      <p className="text-sm text-muted-foreground">
        {issuePending ? "Resolve the vehicle issue before release." : `${completed} of ${turnaroundChecks.length} checks complete`}
      </p>
      <Button href="/turnaround" size="lg" variant={ready || issuePending ? "soft" : "primary"} className="w-full">
        {ready || issuePending ? "View post-trip checks" : "Open post-trip checks"} <span aria-hidden="true">→</span>
      </Button>
    </Card>
  );
}

async function HighlightedRoute({ trip, token }: { trip: Trip; token: string }) {
  let stops = trip.stops;
  try {
    const details = await backendRequest<unknown>(`driver/assignments/${trip.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    stops = parseTrip(details).stops;
  } catch {
    // The trip summary and action remain available if its stop details time out.
  }

  const { pickup, dropoff } = routeEndpoints(stops);
  const endpoints = [pickup, dropoff].filter((stop) => stop !== undefined);
  if (!endpoints.length) return null;
  const intermediateCount = stops.length - endpoints.length;

  return (
    <div className="rounded-xl bg-surface-warm px-3 py-2.5">
      <ol aria-label="Trip route summary" className="space-y-1.5">
        {endpoints.map((stop) => (
          <li key={stop.sequenceNumber} className="relative grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-2 before:absolute before:top-4 before:bottom-[-0.9rem] before:left-[0.4375rem] before:w-px before:bg-primary/25 last:before:hidden">
            <span aria-hidden="true" className={`z-0 mx-auto mt-1.5 size-2.5 rounded-full border-2 border-primary ${stop === dropoff ? "bg-primary" : "bg-surface-warm"}`} />
            <div>
              <p className="text-xs leading-tight font-semibold text-muted-foreground">{stopLabel(stop)}</p>
              <p className="wrap-anywhere text-base leading-tight font-bold">{stop.locationName}</p>
            </div>
          </li>
        ))}
      </ol>
      {intermediateCount > 0 ? (
        <p className="mt-1.5 pl-6 text-xs font-medium text-muted-foreground">{intermediateCount} {intermediateCount === 1 ? "stop" : "stops"} in between</p>
      ) : null}
    </div>
  );
}

function FeaturedTrip({ trip, token }: { trip: Trip; token: string }) {
  const offered = trip.tripState === "DISPATCHED";
  const departure = tripSchedule(trip.startDatetime);

  return (
    <section aria-labelledby="featured-trip" className="overflow-hidden rounded-2xl border border-border bg-background shadow-xs">
      <div className="space-y-2.5 px-3.5 pt-3.5 sm:px-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2">
          <div>
            <h2 id="featured-trip" className="mb-1 text-lg leading-tight font-extrabold tracking-tight">{offered ? "New assignment" : "Current trip"}</h2>
            <StatusBadge tone={tripStatusTone(trip.tripState)}>{tripStatus(trip.tripState)}</StatusBadge>
          </div>
          <div className="border-l border-border pl-2.5 text-right">
            <p className="text-xs font-semibold text-muted-foreground">Departure</p>
            <time dateTime={trip.startDatetime} className="block tabular-nums">
              <span className="block text-base leading-tight font-bold">{departure.time}</span>
              <span className="block text-xs text-muted-foreground">{departure.date}</span>
            </time>
          </div>
        </div>
        <Suspense fallback={null}>
          <HighlightedRoute trip={trip} token={token} />
        </Suspense>
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-sm">
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-muted-foreground">Vehicle</dt>
            <dd className="wrap-anywhere font-bold">{trip.vehicle.vehicleModel} <span className="font-medium text-muted-foreground">· {trip.vehicle.plateNumber}</span></dd>
          </div>
          <div className="border-l border-border pl-2.5 text-right">
            <dt className="text-xs font-semibold text-muted-foreground">Passengers</dt>
            <dd className="font-bold">{trip.passengerCount}</dd>
          </div>
        </dl>
      </div>
      <div className="mt-3 space-y-2 border-t border-border bg-surface-warm/40 p-3.5 sm:px-4">
        {offered && trip.responseDeadline ? (
          <p className="px-0.5 text-xs font-semibold text-warning">
            Respond by <time dateTime={trip.responseDeadline}>{displayDate(trip.responseDeadline)}</time>
          </p>
        ) : null}
        <Button size="lg" className="w-full" href={`/trips/${trip.id}`}>
          {offered ? "Review assignment" : "Continue trip"} <span aria-hidden="true">→</span>
        </Button>
      </div>
    </section>
  );
}

function TripRows({ trips }: { trips: Trip[] }) {
  return (
    <ul className="space-y-2">
      {trips.map((trip) => (
        <li key={trip.id}>
          <Link href={`/trips/${trip.id}`} className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5 hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            <div className="min-w-0 flex-1">
              <StatusBadge tone={tripStatusTone(trip.tripState)}>{tripStatus(trip.tripState)}</StatusBadge>
              {trip.declineReason ? (
                <p className="mt-1 wrap-anywhere text-sm text-muted-foreground">
                  <span className="font-semibold">Decline reason</span> · {trip.declineReason}
                </p>
              ) : null}
              <p className="mt-1 wrap-anywhere font-bold">{trip.vehicle.vehicleModel} · {trip.vehicle.plateNumber}</p>
              <p className="text-sm text-muted-foreground">
                {displayDate(trip.startDatetime)} · {trip.passengerCount} {trip.passengerCount === 1 ? "passenger" : "passengers"}
              </p>
            </div>
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-warm font-bold text-primary">→</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function CurrentAssignments({ trips, turnaround, token }: {
  trips: Trip[] | null;
  turnaround: ReturnType<typeof loadCurrentTurnaround>;
  token: string;
}) {
  const { record, loadFailed } = await turnaround;
  const activeChecks = record && record.status !== "RELEASED" ? record : null;
  const active = trips?.filter((trip) => tripPriority.includes(trip.tripState)) ?? [];
  const nextTrip = tripPriority.map((state) => active.find((trip) => trip.tripState === state)).find(Boolean);
  const featured = activeChecks && nextTrip?.tripState === "DISPATCHED" ? undefined : nextTrip;
  const remaining = active.filter((trip) => trip.id !== featured?.id);

  return (
    <>
      {activeChecks ? <TurnaroundCard record={activeChecks} trip={trips?.find((trip) => trip.id === activeChecks.assignmentId)} /> : null}
      {featured ? <FeaturedTrip trip={featured} token={token} /> : null}
      {!activeChecks && !featured && trips ? (
        <Card padding="sm" className="space-y-1.5">
          <h2 className="text-xl font-extrabold tracking-tight">No upcoming trips</h2>
          <p className="text-sm text-muted-foreground">New assignments from your dispatcher will appear here.</p>
        </Card>
      ) : null}
      {loadFailed ? <Alert variant="warning">Post-trip checks could not be loaded. Refresh to try again.</Alert> : null}
      {remaining.length ? (
        <section className="space-y-2" aria-labelledby="other-assignments-title">
          <h2 id="other-assignments-title" className="text-lg font-extrabold tracking-tight">{featured ? "Other assignments" : "Upcoming assignments"}</h2>
          <TripRows trips={remaining} />
        </section>
      ) : null}
    </>
  );
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>;
}) {
  const session = await driverSession();
  if (session.status === "anonymous") redirect("/login");
  if (session.status !== "ready") {
    return (
      <DriverShell>
        <DriverPageHeader title="Driver access unavailable" />
        <Alert variant="warning">Reconnect or contact Planet J to verify your active Driver account.</Alert>
        <RefreshButton />
        <LogoutButton />
      </DriverShell>
    );
  }

  const { cursor } = await searchParams;
  const turnaround = cursor ? null : loadCurrentTurnaround(session.token);
  let trips: Trip[] | null = null;
  let next: string | null = null;
  try {
    if (cursor && !uuid(cursor)) throw new Error("Invalid cursor");

    const response = await backendRequest<{ items: unknown[]; nextCursor: string | null }>(
      `driver/assignments?limit=10${cursor ? `&cursor=${cursor}` : ""}`,
      { headers: { Authorization: `Bearer ${session.token}` } },
    );
    if (!Array.isArray(response.items) || !(response.nextCursor === null || uuid(response.nextCursor))) {
      throw new Error("Invalid assignments");
    }
    trips = response.items.map(parseTrip);
    next = response.nextCursor;
  } catch {
    // Keep loading failures distinct from a successfully loaded empty list.
  }

  const history = trips?.filter((trip) => !tripPriority.includes(trip.tripState)) ?? [];
  const olderActive = cursor ? trips?.filter((trip) => tripPriority.includes(trip.tripState)) ?? [] : [];

  return (
    <DriverShell section="today" driverId={session.identity.id}>
      <DriverPageHeader title="My trips" description={`${session.identity.name} · ${session.availability.driverStatus.toLowerCase().replaceAll("_", " ")}`} date={driverDay(new Date())} />

      {turnaround ? (
        <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading trip status…</p>}>
          <CurrentAssignments trips={trips} turnaround={turnaround} token={session.token} />
        </Suspense>
      ) : null}

      {trips === null ? (
        <Alert variant="warning">Trips could not be loaded. Refresh to try again.</Alert>
      ) : cursor && !trips.length ? (
        <Card padding="sm" className="space-y-1">
          <h2 className="font-bold">No older assignments</h2>
          <p className="text-sm text-muted-foreground">Go to the latest assignments to see your current trips.</p>
        </Card>
      ) : null}

      {olderActive.length ? (
        <section className="space-y-2" aria-labelledby="older-assignments-title">
          <h2 id="older-assignments-title" className="text-lg font-extrabold tracking-tight">Older assignments</h2>
          <TripRows trips={olderActive} />
        </section>
      ) : null}

      {history.length ? (
        <details id="trip-history" open={cursor ? true : undefined} className="group rounded-2xl border border-border bg-background">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
            <span className="font-bold">Trip history</span>
            <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
              {history.length} {history.length === 1 ? "trip" : "trips"}
              <span aria-hidden="true" className="text-base text-primary group-open:rotate-180">⌄</span>
            </span>
          </summary>
          <div className="border-t border-border px-2.5 pt-2 pb-2.5">
            <TripRows trips={history} />
          </div>
        </details>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {next ? <Button href={`/?cursor=${next}`} variant="outline">Older assignments</Button> : null}
        {cursor ? <Button href="/" variant="quiet">Latest assignments</Button> : null}
        <RefreshButton />
      </div>
    </DriverShell>
  );
}
