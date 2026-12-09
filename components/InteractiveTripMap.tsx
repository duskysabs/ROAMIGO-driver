"use client";

import type { Map as LeafletMap } from "leaflet";
import { useEffect, useRef, useState } from "react";
import { stopLabel, stopNavigationHref } from "@/lib/driver-display";
import { groupMapStops, type MapPosition, type MapStop } from "@/lib/trip-map";
import "leaflet/dist/leaflet.css";

const MIN_ZOOM = 0;
const MAX_ZOOM = 19;

function stopDetails(stops: MapStop[], tripId: string) {
  const details = document.createElement("div");
  details.className = "driver-map-stop-details";
  for (const stop of stops) {
    const entry = document.createElement("div");
    const label = document.createElement("p");
    label.className = "driver-map-stop-type";
    label.textContent = `${stopLabel(stop)} · ${stop.sequenceNumber}`;

    const name = document.createElement("strong");
    name.textContent = stop.locationName;

    const address = document.createElement("p");
    address.textContent = stop.formattedAddress;

    const link = document.createElement("a");
    link.className = "driver-map-directions";
    link.href = stopNavigationHref(tripId, stop.sequenceNumber);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open in Google Maps";
    link.setAttribute("aria-label", `Open in Google Maps: ${stop.locationName} (new tab)`);

    entry.append(label, name, address, link);
    details.append(entry);
  }
  return details;
}

type Controls = {
  map: LeafletMap;
  fitRoute: () => void;
};

export default function InteractiveTripMap({
  stops,
  roadLines,
  tripId,
}: {
  stops: MapStop[];
  roadLines: MapPosition[][];
  tripId: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [zoom, setZoom] = useState(MIN_ZOOM);

  useEffect(() => {
    let cancelled = false;
    let instance: LeafletMap | undefined;

    async function mount() {
      try {
        const leaflet = await import("leaflet");
        if (cancelled || !container.current) return;

        const map = leaflet.map(container.current, {
          minZoom: MIN_ZOOM,
          maxZoom: MAX_ZOOM,
          zoomControl: false,
          attributionControl: false,
          scrollWheelZoom: false,
          touchZoom: true,
          zoomAnimation: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
        instance = map;

        const bounds = leaflet.latLngBounds(stops.map(({ position }) => position));
        for (const color of ["var(--background)", "var(--primary)"]) {
          if (!roadLines.length) break;
          const road = leaflet.polyline(roadLines, {
            color,
            weight: color === "var(--primary)" ? 3.5 : 6,
            interactive: false,
          }).addTo(map);
          bounds.extend(road.getBounds());
        }

        function fitRoute() {
          map.closePopup();
          map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15, animate: false });
        }

        fitRoute();
        leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: MAX_ZOOM,
          referrerPolicy: "origin",
        }).addTo(map);

        const markers = leaflet.layerGroup().addTo(map);
        function showPins() {
          setZoom(map.getZoom());
          markers.clearLayers();
          for (const group of groupMapStops(stops, (position) => map.project(position))) {
            const first = group.stops[0];
            const grouped = group.stops.length > 1;
            const isDropoff = !grouped && first.stopType === "DROPOFF";
            const button = document.createElement("button");
            button.type = "button";
            button.className = `driver-map-pin${isDropoff ? " driver-map-pin-dropoff" : ""}`;
            button.textContent = grouped ? `${first.sequenceNumber}+${group.stops.length - 1}` : String(first.sequenceNumber);
            button.setAttribute("aria-label", grouped
              ? `Stops ${group.stops.map(({ sequenceNumber }) => sequenceNumber).join(", ")}`
              : `${stopLabel(first)} ${first.sequenceNumber}: ${first.locationName}`);
            button.setAttribute("aria-haspopup", "dialog");
            button.setAttribute("aria-expanded", "false");
            leaflet.DomEvent.disableClickPropagation(button);
            button.addEventListener("focus", () => {
              if (button.matches(":focus-visible")) map.panInside(group.position, { padding: [24, 24], animate: false });
            });
            button.addEventListener("click", () => {
              map.closePopup();
              const previousCenter = map.getCenter();
              const previousZoom = map.getZoom();
              let dragged = false;
              const markDragged = () => { dragged = true; };
              map.on("dragstart", markDragged);
              const popup = leaflet.popup({
                maxWidth: Math.min(220, map.getSize().x - 82),
                maxHeight: 160,
                autoPanPadding: [10, 12],
                offset: [0, -14],
              }).setLatLng(group.position).setContent(stopDetails(group.stops, tripId));
              popup.openOn(map);

              button.setAttribute("aria-expanded", "true");
              const element = popup.getElement();
              element?.setAttribute("role", "dialog");
              element?.setAttribute("aria-label", grouped ? "Stop details" : first.locationName);
              element?.addEventListener("keydown", (event) => {
                if (event.key !== "Escape") return;
                event.stopPropagation();
                map.closePopup(popup);
                if (button.isConnected) button.focus({ preventScroll: true });
              });
              element?.querySelector<HTMLAnchorElement>(".driver-map-directions")?.focus({ preventScroll: true });

              popup.once("remove", () => {
                map.off("dragstart", markDragged);
                // Closing a popup should undo its automatic pan without undoing driver navigation.
                if (!cancelled && !dragged && map.getZoom() === previousZoom) {
                  map.panTo(previousCenter, { animate: false });
                }
                button.setAttribute("aria-expanded", "false");
                if (button.isConnected && document.activeElement === document.body) {
                  button.focus({ preventScroll: true });
                }
              });
            });

            const icon = leaflet.divIcon({
              html: button,
              className: "driver-map-pin-container",
              iconSize: [44, 44],
            });
            leaflet.marker(group.position, { icon, keyboard: false }).addTo(markers);
          }
        }

        showPins();
        map.on("zoomend", showPins);
        controls.current = { map, fitRoute };
        setStatus("ready");
      } catch {
        instance?.remove();
        instance = undefined;
        if (!cancelled) setStatus("unavailable");
      }
    }

    void mount();
    return () => {
      cancelled = true;
      controls.current = null;
      instance?.remove();
    };
  }, [roadLines, stops, tripId]);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-warm">
      <div role="group" aria-label="Map controls" className="flex flex-wrap items-center justify-between gap-1 border-b border-border bg-background px-2 py-1.5">
        <button
          type="button"
          className="driver-map-control"
          disabled={status !== "ready"}
          onClick={() => controls.current?.fitRoute()}
        >
          Fit route
        </button>
        <div className="flex gap-1">
            <button
              type="button"
              className="driver-map-control text-lg"
              aria-label="Zoom out"
              disabled={status !== "ready" || zoom <= MIN_ZOOM}
              onClick={() => controls.current?.map.zoomOut()}
            >
              −
            </button>
            <button
              type="button"
              className="driver-map-control text-lg"
              aria-label="Zoom in"
              disabled={status !== "ready" || zoom >= MAX_ZOOM}
              onClick={() => controls.current?.map.zoomIn()}
            >
              +
            </button>
        </div>
      </div>
      <div className="relative isolate aspect-[8/5] min-h-52">
        <div
          ref={container}
          role="region"
          aria-label="Interactive route map"
          className="driver-leaflet-map absolute inset-0 z-0"
        />
        {status === "ready" ? (
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            className="absolute right-0 bottom-0 z-10 rounded-tl bg-background/95 px-1.5 py-1 text-[11px] leading-tight text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          >
            © OpenStreetMap contributors
          </a>
        ) : (
          <p role="status" className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted-foreground">
            {status === "loading" ? "Loading interactive map…" : "The interactive map is unavailable. Use the stop list below."}
          </p>
        )}
      </div>
    </div>
  );
}
