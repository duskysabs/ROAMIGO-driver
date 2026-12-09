import InteractiveTripMap from "@/components/InteractiveTripMap";
import { backendRequest } from "@/lib/api/backend";
import type { TripStop } from "@/lib/driver";
import { parseDrivingRoute, prepareTripMap } from "@/lib/trip-map";

export function TripMapLoading() {
  return (
    <div role="status" className="grid aspect-[8/5] min-h-52 place-items-center rounded-xl border border-border bg-surface-warm text-sm text-muted-foreground">
      Loading driving route…
    </div>
  );
}

export default async function TripMap({ stops, tripId, token }: { stops: TripStop[]; tripId: string; token: string }) {
  let route: ReturnType<typeof parseDrivingRoute> = [];
  let routingProvider: unknown;
  if (stops.length > 1) {
    try {
      const preview = await backendRequest<{ provider?: unknown }>(`driver/trips/${tripId}/route-preview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      route = parseDrivingRoute(preview);
      routingProvider = preview?.provider;
    } catch {
      // Pins and individual Google Maps links remain useful during a routing outage.
    }
  }
  const map = prepareTripMap(stops, route);
  if (!map) return <p className="text-sm text-muted-foreground">Map preview is unavailable for these stops.</p>;

  return (
    <figure className="space-y-2">
      <InteractiveTripMap stops={map.stops} roadLines={map.roadLines} tripId={tripId} />
      <figcaption className="text-xs leading-relaxed text-muted-foreground">
        <p>Tap a pin for stop details and directions.</p>
        <p>
          {map.roadLines.length
            ? "The red line shows the planned driving route."
            : "Driving route unavailable. Use Google Maps for directions to each stop."}
          {map.stops.length < stops.length ? " Stops without coordinates are listed below." : ""}
          {map.roadLines.length && routingProvider === "geoapify" ? (
            <>
              {" "}Routing by <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-primary">Geoapify</a>.
            </>
          ) : null}
          {map.roadLines.length && routingProvider === "fossgis" ? (
            <>
              {" "}Demo routing by <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-primary">FOSSGIS</a>.{" "}
              <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-primary">Report a map issue</a>.
            </>
          ) : null}
        </p>
      </figcaption>
    </figure>
  );
}
