import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import DriverAction from "@/components/DriverAction";
import ContactDispatch from "@/components/ContactDispatch";
import DriverPageHeader from "@/components/DriverPageHeader";
import DriverShell from "@/components/DriverShell";
import RefreshButton from "@/components/RefreshButton";
import TripMap, { TripMapLoading } from "@/components/TripMap";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import StatusBadge from "@/components/ui/status-badge";
import { backendRequest } from "@/lib/api/backend";
import { loadCurrentTurnaround } from "@/lib/api/turnaround";
import { driverSession } from "@/lib/auth/session";
import { displayDate, parseTrip, stages, uuid, type Trip } from "@/lib/driver";
import { routeEndpoints, stopLabel, stopNavigationHref, tripSchedule, tripStatus, tripStatusTone } from "@/lib/driver-display";

const pickupStates = new Set(["ACKNOWLEDGED", "EN_ROUTE", "ARRIVED"]);
const tripProgress: Record<string, number> = {
  DISPATCHED: 0, ACKNOWLEDGED: 1, EN_ROUTE: 1, ARRIVED: 1, STARTED: 2, ENDED: 4,
};

function Directions({ tripId, stop, compact }: { tripId: string; stop: Trip["stops"][number]; compact?: boolean }) {
  return (
    <Button
      href={stopNavigationHref(tripId, stop.sequenceNumber)}
      target="_blank"
      rel="noopener noreferrer"
      variant={compact ? "quiet" : "outline"}
      prefetch={false}
      aria-label={compact
        ? `Maps for ${stop.locationName} (new tab)`
        : `Open in Google Maps: ${stop.locationName} (new tab)`}
    >
      {compact ? "Maps ↗" : "Open in Google Maps ↗"}
    </Button>
  );
}

function TripProgress({ current }: { current: number }) {
  return (
    <ol aria-label="Trip progress" className="grid grid-cols-4 rounded-xl bg-surface-warm px-1 py-2.5 text-center">
      {["Accept", "Pickup", "On trip", "Complete"].map((step, index) => (
        <li key={step} aria-current={index === current ? "step" : undefined} className="relative isolate grid justify-items-center gap-1.5 text-xs before:absolute before:top-3.5 before:left-1/2 before:-z-10 before:h-px before:w-full before:bg-border last:before:hidden">
          <span aria-hidden="true" className={`grid size-7 place-items-center rounded-full font-bold ${
            index === current
              ? "bg-primary text-primary-foreground"
              : index < current ? "bg-success-surface text-success" : "bg-background text-muted-foreground"
          }`}>
            {index < current ? "✓" : index + 1}
          </span>
          <span className={`px-0.5 ${index === current ? "font-bold text-primary" : "text-muted-foreground"}`}>
            {step}{index < current ? <span className="sr-only"> (done)</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

function passengerPhone(value: string | null | undefined) {
  const phone = value?.replace(/[\s().-]/g, "");
  return phone && /^\+?\d{7,15}$/.test(phone) ? `tel:${phone}` : undefined;
}

function ScheduleTime({ label, value }: { label: string; value: string }) {
  const { date, time } = tripSchedule(value);
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd>
        <time dateTime={value} className="block">
          <span className="block text-base font-bold tabular-nums">{time}</span>
          <span className="text-xs text-muted-foreground">{date}</span>
        </time>
      </dd>
    </div>
  );
}

export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const session = await driverSession();
  if (session.status !== "ready") redirect("/login");

  const { id } = await params;
  if (!uuid(id)) notFound();

  let trip: Trip;
  try {
    trip = parseTrip(await backendRequest<unknown>(`driver/assignments/${id}`, {
      headers: { Authorization: `Bearer ${session.token}` },
    }));
  } catch {
    return (
      <DriverShell section="trip">
        <DriverPageHeader title="Trip unavailable" />
        <Alert variant="warning">This trip could not be loaded. Verify the assignment or refresh to try again.</Alert>
        <RefreshButton />
      </DriverShell>
    );
  }

  const stage = Object.hasOwn(stages, trip.tripState) ? stages[trip.tripState] : undefined;
  const awaitingAcceptance = trip.tripState === "DISPATCHED";
  const progress = Object.hasOwn(tripProgress, trip.tripState) ? tripProgress[trip.tripState] : undefined;
  const { pickup, dropoff } = routeEndpoints(trip.stops);
  const completedStops = new Set(trip.completedStopIds ?? []);
  const intermediateStops = trip.stops.flatMap((stop) => stop.stopType === "INTERMEDIATE" && uuid(stop.id) ? [{ ...stop, id: stop.id }] : []);
  const pendingStop = trip.tripState === "STARTED" && trip.completedStopIds !== null
    ? intermediateStops.find((stop) => !completedStops.has(stop.id)) : undefined;
  const destination = pickupStates.has(trip.tripState) ? pickup : trip.tripState === "STARTED" ? pendingStop ?? dropoff : undefined;
  const contact = trip.customerContact;
  const contactHref = passengerPhone(contact?.phoneNumber);
  const showContact = contact && stage && !awaitingAcceptance;
  const ended = trip.tripState === "ENDED";
  const turnaround = ended ? (await loadCurrentTurnaround(session.token)).record : null;
  const showChecks = turnaround?.assignmentId === trip.id && turnaround.status !== "RELEASED";
  const actions = stage ? (
    <div className={awaitingAcceptance ? "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2" : undefined}>
      {awaitingAcceptance ? (
        <DriverAction id={trip.id} action="decline" label="Decline assignment" expected="DECLINED" compactLabel="Decline" />
      ) : null}
      {pendingStop ? (
        <DriverAction key={pendingStop.id} id={trip.id} action="complete-stop" label="Mark stop complete" expected="STARTED" stop={pendingStop} />
      ) : <DriverAction id={trip.id} action={stage.action} label={stage.label} expected={stage.next} />}
    </div>
  ) : ended ? (
    <Button size="lg" variant={showChecks ? "primary" : "soft"} className="w-full" href={showChecks ? "/turnaround" : "/"}>
      {showChecks ? "Open post-trip checks" : "Back to My trips"} <span aria-hidden="true">→</span>
    </Button>
  ) : undefined;
  const schedule = (
    <section aria-labelledby="trip-schedule-title" className="space-y-2">
      <h2 id="trip-schedule-title" className="text-sm font-bold">Schedule</h2>
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-surface-warm px-3 py-2">
        <ScheduleTime label="Departure" value={trip.startDatetime} />
        <ScheduleTime label="Scheduled return" value={trip.endDatetime} />
      </dl>
      <p className="wrap-anywhere text-sm text-muted-foreground">
        {trip.vehicle.vehicleModel} · {trip.vehicle.plateNumber} · {trip.passengerCount} {trip.passengerCount === 1 ? "passenger" : "passengers"}
      </p>
    </section>
  );

  return (
    <DriverShell section="trip" actions={actions} driverId={session.identity.id}>
      <DriverPageHeader
        title={awaitingAcceptance ? "Review assignment" : "Trip details"}
        description={showChecks ? "Finish the vehicle checks or check their status." : undefined}
      />

      <Card padding="sm" className="space-y-3" aria-label="Trip status">
        <StatusBadge tone={tripStatusTone(trip.tripState)}>
          {tripStatus(trip.tripState)}
        </StatusBadge>
        {progress !== undefined ? <TripProgress current={progress} /> : null}
        {awaitingAcceptance ? schedule : null}
        {awaitingAcceptance && trip.responseDeadline ? (
          <p className="rounded-lg bg-warning-surface px-3 py-2 text-sm font-semibold text-warning">
            Respond by <time dateTime={trip.responseDeadline}>{displayDate(trip.responseDeadline)}</time>
          </p>
        ) : null}
        {trip.tripState === "ARRIVED" ? (
          <p className="text-sm text-muted-foreground">Start within the scheduled trip window.</p>
        ) : null}
        {trip.declineReason ? <p className="wrap-anywhere text-sm text-muted-foreground"><span className="font-semibold">Decline reason</span> · {trip.declineReason}</p> : null}
      </Card>

      {destination || showContact ? (
        <Card padding="sm" className="space-y-3">
          {destination ? (
            <>
              <div className="border-l-2 border-primary pl-3">
                <p className="text-xs font-bold text-primary">
                  {pendingStop ? `Next stop · ${intermediateStops.indexOf(pendingStop) + 1} of ${intermediateStops.length}` : `${stopLabel(destination)} location`}
                </p>
                <h2 className="mt-0.5 wrap-anywhere text-xl font-extrabold tracking-tight">{destination.locationName}</h2>
                <p className="mt-0.5 wrap-anywhere text-sm text-muted-foreground">{destination.formattedAddress}</p>
              </div>
              <Directions tripId={trip.id} stop={destination} />
            </>
          ) : null}
          {showContact ? (
            <div className={`flex flex-wrap items-center justify-between gap-2 ${destination ? "border-t border-border pt-2" : ""}`}>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted-foreground">Passenger contact</p>
                <p className="wrap-anywhere font-semibold">{contact.firstName} {contact.lastName}</p>
                {contact.phoneNumber ? <p className="wrap-anywhere text-sm text-muted-foreground">{contact.phoneNumber}</p> : null}
              </div>
              {contactHref ? <Button href={contactHref} variant="quiet" prefetch={false}>Call passenger</Button> : null}
            </div>
          ) : null}
        </Card>
      ) : null}

      {stage || showChecks ? <ContactDispatch assignmentId={id} /> : null}

      {trip.stops.length > 0 ? (
        <Card padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">Trip route</h2>
              <p className="text-xs text-muted-foreground">{trip.stops.length} {trip.stops.length === 1 ? "stop" : "stops"}</p>
            </div>
            <a href="#approved-stops" className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-primary hover:bg-surface-warm focus-visible:outline-2 focus-visible:outline-primary">
              Stop list <span className="ml-1" aria-hidden="true">↓</span>
            </a>
          </div>
          <div className="mt-3">
            <Suspense fallback={<TripMapLoading />}>
              <TripMap stops={trip.stops} tripId={trip.id} token={session.token} />
            </Suspense>
          </div>
          <ol id="approved-stops" aria-label="Approved stops" className="mt-3 scroll-mt-4">
            {trip.stops.map((stop) => {
              const highlighted = stop === destination;
              const done = stop.id && completedStops.has(stop.id);
              return (
                <li
                  key={stop.sequenceNumber}
                  aria-current={highlighted ? "step" : undefined}
                  className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3 pb-4 last:pb-0 before:absolute before:top-7 before:bottom-0 before:left-3.5 before:w-px before:bg-border last:before:hidden"
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-7 place-items-center rounded-full text-xs font-bold ${highlighted ? "bg-primary text-primary-foreground" : "bg-surface-warm text-primary"}`}
                  >
                    {stop.sequenceNumber}
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="min-w-0 flex-1 basis-36 space-y-1">
                      <p className="text-xs font-semibold text-muted-foreground">{stopLabel(stop)}{done ? " · Complete" : ""}</p>
                      <h3 className="wrap-anywhere font-bold">{stop.locationName}</h3>
                      <p className="wrap-anywhere text-sm text-muted-foreground">{stop.formattedAddress}</p>
                    </div>
                    <Directions tripId={trip.id} stop={stop} compact />
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      ) : stage ? <Alert>Approved stops are unavailable for this assignment.</Alert> : null}

      {awaitingAcceptance ? null : <Card padding="sm">{schedule}</Card>}

      <Card padding="sm">
        <details>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-primary focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
            Booking details <span aria-hidden="true">⌄</span>
          </summary>
          <dl className="space-y-2 border-t border-border pt-3 text-sm">
            {contact && !showContact ? (
              <div>
                <dt className="text-muted-foreground">Customer contact</dt>
                <dd className="break-words font-semibold">
                  {contact.firstName} {contact.lastName}{contact.phoneNumber ? ` · ${contact.phoneNumber}` : ""}
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-muted-foreground">Booking reference</dt>
              <dd translate="no" className="wrap-anywhere font-semibold">{trip.bookingId}</dd>
            </div>
          </dl>
        </details>
      </Card>

      <RefreshButton />
    </DriverShell>
  );
}
