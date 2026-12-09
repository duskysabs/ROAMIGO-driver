"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import { displayDate } from "@/lib/driver";
import { changedTripFields, parseDriverUpdates, versions, type TripChange, type TripVersions } from "@/lib/driver-updates";

type Handoff = NonNullable<ReturnType<typeof parseDriverUpdates>>["handoffs"][number];

export default function DriverUpdates({ driverId, refreshHandoff }: { driverId: string; refreshHandoff: boolean }) {
  const router = useRouter();
  const baseline = useRef<Record<string, TripVersions>>({});
  const dismissedHandoff = useRef<string | null>(null);
  const refreshedFor = useRef<string | null>(null);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [change, setChange] = useState<TripChange | null>(null);
  const storageKey = `roamigo-driver-updates:${driverId}`;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`${storageKey}:trips`);
      if (saved) baseline.current = JSON.parse(saved) ?? {};
      dismissedHandoff.current = localStorage.getItem(`${storageKey}:handoff`);
    } catch { /* Updates still work in memory. */ }

    const controller = new AbortController();
    let pending = false;

    async function poll() {
      if (pending || document.visibilityState !== "visible" || !navigator.onLine) return;
      pending = true;
      try {
        const response = await fetch("/api/driver/updates", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const updates = parseDriverUpdates(await response.json());
        if (!updates || controller.signal.aborted) return;

        let nextChange: TripChange | null = null;
        for (const trip of updates.trips) {
          const previous = baseline.current[trip.bookingId];
          if (!previous) baseline.current[trip.bookingId] = versions(trip);
          else {
            const fields = changedTripFields(previous, trip);
            if (!nextChange && Object.values(fields).some(Boolean)) nextChange = { trip, fields };
          }
        }
        try { localStorage.setItem(`${storageKey}:trips`, JSON.stringify(Object.fromEntries(Object.entries(baseline.current).slice(-60)))); } catch { /* Storage may be unavailable. */ }
        setChange(nextChange);

        const newest = updates.handoffs[0];
        setHandoff(newest && newest.id !== dismissedHandoff.current ? newest : null);
        if (refreshHandoff && newest && newest.id !== refreshedFor.current && !document.querySelector("dialog[open]")) {
          refreshedFor.current = newest.id;
          router.refresh();
        }
      } catch {
        // Keep the last visible update when a refresh fails.
      } finally {
        pending = false;
      }
    }

    void poll();
    const timer = window.setInterval(poll, 30_000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("online", poll);
    };
  }, [storageKey, refreshHandoff, router]);

  function acknowledgeChange() {
    if (!change) return;
    baseline.current[change.trip.bookingId] = versions(change.trip);
    try { localStorage.setItem(`${storageKey}:trips`, JSON.stringify(Object.fromEntries(Object.entries(baseline.current).slice(-60)))); } catch { /* Storage may be unavailable. */ }
    const href = `/trips/${change.trip.id}`;
    setChange(null);
    if (window.location.pathname === href) router.refresh();
    else router.push(href);
  }

  function dismissHandoff() {
    if (!handoff) return;
    dismissedHandoff.current = handoff.id;
    try { localStorage.setItem(`${storageKey}:handoff`, handoff.id); } catch { /* Storage may be unavailable. */ }
    setHandoff(null);
  }

  if (!change && !handoff) return null;
  return (
    <div className="space-y-2">
      {change ? (
        <Alert variant="warning" title="Trip details changed">
          <ul className="space-y-0.5">
            {change.fields.departure ? <li>New departure · {displayDate(change.trip.departure)}</li> : null}
            {change.fields.vehicle ? <li>New vehicle · {change.trip.vehicle}</li> : null}
            {change.fields.stops ? <li>Updated stops · {change.trip.stops.join(" → ") || "See the trip for details"}</li> : null}
          </ul>
          <Button type="button" variant="quiet" onClick={acknowledgeChange} className="mt-1 px-2">View updated trip</Button>
        </Alert>
      ) : null}
      {handoff ? (
        <Alert title={handoff.title}>
          <p className="wrap-anywhere">{handoff.message}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Button href={handoff.actionUrl} variant="quiet" className="px-2">View checks</Button>
            <Button type="button" variant="quiet" className="px-2" onClick={dismissHandoff}>Dismiss</Button>
          </div>
        </Alert>
      ) : null}
    </div>
  );
}
