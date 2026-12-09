import type { TripStop } from "./driver";

type GeoJsonPosition = [longitude: number, latitude: number];
type DrivingRoute = GeoJsonPosition[][];

export type MapPosition = [latitude: number, longitude: number];
export type MapStop = Pick<TripStop, "sequenceNumber" | "locationName" | "formattedAddress" | "stopType"> & {
  position: MapPosition;
};

function coordinate(value: unknown, limit: number) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

export function parseDrivingRoute(payload: unknown): DrivingRoute {
  if (!payload || typeof payload !== "object" || !("geometry" in payload)) return [];
  const { geometry } = payload;
  if (!geometry || typeof geometry !== "object" || !("type" in geometry) || !("coordinates" in geometry)) return [];

  const lines = geometry.type === "LineString" ? [geometry.coordinates]
    : geometry.type === "MultiLineString" ? geometry.coordinates : null;
  if (!Array.isArray(lines) || !lines.length || lines.length > 100) return [];

  let pointCount = 0;
  const route: DrivingRoute = [];
  for (const line of lines) {
    if (!Array.isArray(line) || line.length < 2 || (pointCount += line.length) > 100_000) return [];
    const positions: GeoJsonPosition[] = [];
    for (const position of line) {
      if (!Array.isArray(position) || (position.length !== 2 && position.length !== 3)) return [];
      const [longitude, latitude] = position;
      if (typeof longitude !== "number" || typeof latitude !== "number" ||
          coordinate(longitude, 180) === null || coordinate(latitude, 90) === null) return [];
      positions.push([longitude, latitude]);
    }
    route.push(positions);
  }
  return route;
}

export function prepareTripMap(stops: TripStop[], route: DrivingRoute) {
  const mapStops: MapStop[] = [];
  for (const { latitude, longitude, ...stop } of stops.toSorted((a, b) => a.sequenceNumber - b.sequenceNumber)) {
    const lat = coordinate(latitude, 90);
    const lng = coordinate(longitude, 180);
    if (lat === null || lng === null) continue;

    // Pass only the display fields the interactive map needs to the browser.
    const { sequenceNumber, locationName, formattedAddress, stopType } = stop;
    mapStops.push({ sequenceNumber, locationName, formattedAddress, stopType, position: [lat, lng] });
  }
  if (!mapStops.length) return null;

  // Put nearby points on the same world copy at the international date line.
  const origin = mapStops[0].position[1];
  const wrap = (longitude: number) => longitude - 360 * Math.round((longitude - origin) / 360);
  for (const stop of mapStops) stop.position[1] = wrap(stop.position[1]);

  return {
    stops: mapStops,
    roadLines: route.map((line) => line.map(([longitude, latitude]): MapPosition => [latitude, wrap(longitude)])),
  };
}

export function groupMapStops(
  stops: MapStop[],
  project: (position: MapPosition) => { x: number; y: number },
) {
  const groups: { position: MapPosition; point: { x: number; y: number }; stops: MapStop[] }[] = [];
  for (const stop of stops) {
    const point = project(stop.position);
    const group = groups.find((candidate) => Math.hypot(candidate.point.x - point.x, candidate.point.y - point.y) < 44);
    if (group) group.stops.push(stop);
    else groups.push({ position: stop.position, point, stops: [stop] });
  }
  return groups;
}
