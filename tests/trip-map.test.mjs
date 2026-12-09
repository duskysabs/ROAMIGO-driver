import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../lib/trip-map.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { groupMapStops, parseDrivingRoute, prepareTripMap } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
);

const stop = (sequenceNumber, latitude, longitude) => ({
  sequenceNumber,
  latitude,
  longitude,
  locationName: `Stop ${sequenceNumber}`,
  formattedAddress: "Sample address",
});

test("interactive map keeps ordered stop details and all driving-leg vertices", () => {
  const route = parseDrivingRoute({ geometry: {
    type: "MultiLineString",
    coordinates: [
      [[123.9121, 10.3135], [123.801, 10.33], [123.718, 10.505]],
      [[123.717, 10.502], [123.612, 10.25], [123.3682, 9.9475]],
    ],
  } });
  const map = prepareTripMap([stop(3, "9.9475", "123.3682"), stop(1, "10.3135", "123.9121"), stop(2, 10.505, 123.718)], route);
  assert.deepEqual(map.roadLines.map((line) => line.length), [3, 3]);
  assert.deepEqual(map.roadLines[0][1], [10.33, 123.801]);
  assert.deepEqual(map.stops.map(({ sequenceNumber }) => sequenceNumber), [1, 2, 3]);
  assert.deepEqual(map.stops[0].position, [10.3135, 123.9121]);
  assert.equal(map.stops[2].formattedAddress, "Sample address");
});

test("missing coordinates and malformed routes preserve the pins-only and list fallbacks", () => {
  const malformed = parseDrivingRoute({ geometry: { type: "LineString", coordinates: [[0, 0], [123, 99]] } });
  assert.deepEqual(malformed, []);
  const map = prepareTripMap([stop(1, 0, 0), stop(2, " ", 15), stop(3, 1, 1)], malformed);
  assert.deepEqual(map.stops.map(({ sequenceNumber }) => sequenceNumber), [1, 3]);
  assert.deepEqual(map.roadLines, []);
  assert.equal(prepareTripMap([stop(1, null, undefined), stop(2, 91, 50), stop(3, "invalid", 50)], []), null);
});

test("nearby stops separate on zoom while co-located stops remain selectable together", () => {
  const { stops } = prepareTripMap([stop(1, 10, 123), stop(2, 10, 123), stop(3, 10, 123.5)], []);
  const group = (scale) => groupMapStops(stops, ([lat, lng]) => ({ x: lng * scale, y: lat * scale }))
    .map(({ stops }) => stops.map(({ sequenceNumber }) => sequenceNumber));
  assert.deepEqual(group(20), [[1, 2, 3]]);
  assert.deepEqual(group(100), [[1, 2], [3]]);
});

test("pins and driving legs stay on the same world copy across the date line", () => {
  const route = parseDrivingRoute({ geometry: { type: "LineString", coordinates: [[179.9, 0], [-179.95, 0.05], [-179.9, 0]] } });
  const map = prepareTripMap([stop(1, 0, 179.9), stop(2, 0, -179.9)], route);
  assert.deepEqual(map.stops.map(({ position }) => position), [[0, 179.9], [0, 180.1]]);
  assert.deepEqual(map.roadLines[0].at(-1), map.stops[1].position);
});
