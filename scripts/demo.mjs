import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { appendFileSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { setTimeout } from "node:timers/promises";

// This demo is bound to loopback and never connects to Supabase or Postgres.
const userId = "00000000-0000-4000-8000-000000000001";
const email = "demo.driver@example.test";
const password = "Roamigo123";
const port = Number(process.argv[2] ?? 3012);
const staffDirectory = process.argv[3];
const staffPort = Number(process.argv[4] ?? 3020);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error("Choose a port between 1024 and 65535.");
}
if (staffDirectory && (!Number.isInteger(staffPort) || staffPort < 1024 || staffPort > 65535 || staffPort === port)) {
  throw new Error("Choose a separate Staff port between 1024 and 65535.");
}
const auditDirectory = await mkdtemp(join(tmpdir(), "roamigo-demo-"));
const auditFile = join(auditDirectory, "notes.jsonl");
const demoRoute = JSON.parse(await readFile(new URL("./demo-route.json", import.meta.url), "utf8"));
const token = randomBytes(32).toString("hex");
const staffToken = randomBytes(32).toString("hex");
const user = { id: userId, isDriver: true, profile: { role: "DRIVER", accountStatus: "ACTIVE", firstName: "Demo", lastName: "Driver" } };
const staff = {
  id: "00000000-0000-4000-8000-000000000008", email: "demo.staff@example.test", isDriver: false,
  profile: { role: "STAFF", accountStatus: "ACTIVE", firstName: "Demo", lastName: "Staff" },
};
const vehicle = { id: "00000000-0000-4000-8000-000000000021", vehicleModel: "Toyota Hiace", plateNumber: "DEMO 001" };
const stops = [
  { id: "00000000-0000-4000-8000-000000000011", sequenceNumber: 1, stopType: "PICKUP", locationName: "The Persimmon", formattedAddress: "Mabolo, Cebu City", latitude: "10.3135", longitude: "123.9121" },
  { id: "00000000-0000-4000-8000-000000000012", sequenceNumber: 2, stopType: "INTERMEDIATE", locationName: "Balamban", formattedAddress: "Balamban, Cebu", latitude: "10.505", longitude: "123.718" },
  { id: "00000000-0000-4000-8000-000000000013", sequenceNumber: 3, stopType: "DROPOFF", locationName: "Panagsama Beach", formattedAddress: "Moalboal, Cebu", latitude: "9.9475", longitude: "123.3682" },
];
const launchedAt = Date.now();

function makeAssignment({ id, bookingId, checksId, vehicle, passengerCount, delayHours }) {
  const pickupAt = new Date(launchedAt + delayHours * 3_600_000).toISOString();
  return {
    trip: {
      id, bookingId, vehicle, passengerCount, tripState: "DISPATCHED", declineReason: null, completedStopIds: [],
      startDatetime: pickupAt,
      endDatetime: new Date(launchedAt + (delayHours + 4.5) * 3_600_000).toISOString(),
      responseDeadline: pickupAt,
    },
    checks: {
      id: checksId, assignmentId: id, status: "OPEN", cleaningCompletedAt: null,
      inspectionCompletedAt: null, refuelingCompletedAt: null, issueDescription: null,
      issueReportedAt: null, issueResolvedAt: null, issuePhotoIds: [],
    },
  };
}

const assignments = [
  makeAssignment({
    id: "00000000-0000-4000-8000-000000000002",
    bookingId: "00000000-0000-4000-8000-000000000003",
    checksId: "00000000-0000-4000-8000-000000000004",
    vehicle, passengerCount: 7, delayHours: 0.5,
  }),
  makeAssignment({
    id: "00000000-0000-4000-8000-000000000005",
    bookingId: "00000000-0000-4000-8000-000000000006",
    checksId: "00000000-0000-4000-8000-000000000007",
    vehicle: { vehicleModel: "Mitsubishi Xpander", plateNumber: "DEMO 002" },
    passengerCount: 4, delayHours: 24.5,
  }),
];
const endedChecks = new Map();
const issuePhotos = new Map();
const handoffs = [];
const dispatchReports = new Map();
const revision = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const actions = {
  "assignments/acknowledge": ["DISPATCHED", "ACKNOWLEDGED"],
  "assignments/decline": ["DISPATCHED", "DECLINED"],
  "trips/en-route": ["ACKNOWLEDGED", "EN_ROUTE"],
  "trips/arrive": ["EN_ROUTE", "ARRIVED"],
  "trips/start": ["ARRIVED", "STARTED"],
  "trips/complete": ["STARTED", "ENDED"],
};
const checkFields = {
  CLEANING: "cleaningCompletedAt",
  INSPECTION: "inspectionCompletedAt",
  REFUELING: "refuelingCompletedAt",
};

async function body(req) {
  let input = "";
  for await (const part of req) {
    input += part;
    if (input.length > 4096) return null;
  }
  try { return JSON.parse(input); } catch { return null; }
}

const backend = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const { pathname } = url;
  const send = (status, value) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(value));
  };
  if (req.method === "POST" && pathname === "/auth/login") {
    const data = await body(req);
    if (data?.email === email && data.password === password) {
      return send(200, { user: { id: userId }, accessToken: token, expiresIn: 28_800, nextStep: "APPLICATION" });
    }
    if (staffDirectory && data?.email === staff.email && data.password === password) {
      return send(200, { user: { id: staff.id, email: staff.email }, accessToken: staffToken, expiresIn: 28_800, nextStep: "APPLICATION" });
    }
    return send(401, { message: "Incorrect demo credentials." });
  }
  const driverSignedIn = req.headers.authorization === `Bearer ${token}`;
  const staffSignedIn = Boolean(staffDirectory && req.headers.authorization === `Bearer ${staffToken}`);
  if (!driverSignedIn && !staffSignedIn) return send(401, { message: "Sign in first." });
  if (req.method === "GET" && pathname === "/auth/me") return send(200, { user: staffSignedIn ? staff : user });
  const [, namespace, resource, id, action, item, operation] = pathname.split("/");
  if (namespace === "staff") {
    if (!staffSignedIn) return send(403, { message: "Staff access is required." });
    if (req.method === "GET" && pathname === "/staff/turnarounds") {
      const items = assignments
        .filter(({ checks }) => endedChecks.has(checks.id) && checks.status !== "RELEASED" &&
          (url.searchParams.get("issuePending") !== "true" || (checks.issueReportedAt && !checks.issueResolvedAt)) &&
          (url.searchParams.get("readyForRelease") !== "true" || checks.status === "READY"))
        .map(({ trip, checks }) => ({ ...checks, vehicle: trip.vehicle }));
      return send(200, { items, nextCursor: null });
    }
    if (req.method === "GET" && pathname === "/staff/driver-responses/reports") {
      return send(200, { items: [...dispatchReports.values()].reverse(), nextCursor: null });
    }
    if (req.method === "POST" && resource === "turnarounds" && ["request-info", "resolve-issue", "release"].includes(action)) {
      const checks = endedChecks.get(id);
      if (!checks) return send(404, { message: "Turnaround not found." });
      const data = await body(req);
      const reason = typeof data?.reason === "string" ? data.reason.trim() : "";
      if (reason.length < 3) return send(400, { message: "Enter a note." });
      const actionUrl = `/turnaround?assignmentId=${checks.assignmentId}`;
      if (action === "release") {
        if (checks.status === "RELEASED") return send(200, checks);
        if (checks.status !== "READY") return send(409, { message: "Checks and issue review must be complete." });
        checks.status = "RELEASED";
        handoffs.unshift({ id: randomUUID(), title: "Vehicle released", message: "Staff completed the handoff. You and the vehicle are available for new assignments.", actionUrl });
      } else {
        if (checks.status === "RELEASED" || !checks.issueReportedAt || checks.issueResolvedAt) return send(409, { message: "No unresolved issue." });
        if (action === "request-info") {
          if (!handoffs.some((notice) => notice.id === data.requestId)) handoffs.unshift({ id: data.requestId, title: "Staff requested more information", message: reason, actionUrl });
        } else {
          checks.issueResolvedAt = new Date().toISOString();
          checks.status = Object.values(checkFields).every((key) => checks[key]) ? "READY" : "OPEN";
          handoffs.unshift({ id: randomUUID(), title: "Staff reviewed the vehicle issue", message: "The issue is resolved.", actionUrl });
        }
      }
      return send(200, checks);
    }
  }
  if (req.method === "GET" && resource === "turnarounds" && action === "issue-photos" && (driverSignedIn && namespace === "driver" || staffSignedIn && namespace === "staff")) {
    const photo = issuePhotos.get(item);
    if (!photo || photo.turnaroundId !== id) return send(404, { message: "Issue photo not found." });
    res.writeHead(200, { "content-type": photo.contentType, "cache-control": "private, no-store" });
    return res.end(photo.bytes);
  }
  if (namespace !== "driver") return send(404, { message: "No demo data for this route." });
  if (!driverSignedIn) return send(403, { message: "Driver access is required." });
  const assignment = assignments.find(({ trip }) => trip.id === id);
  const trip = assignment?.trip;
  const closed = trip && ["ENDED", "DECLINED"].includes(trip.tripState);

  if (req.method === "GET") {
    if (pathname === "/driver/me") {
      const tripInProgress = assignments.some(({ trip }) => trip.tripState === "STARTED");
      const checksInProgress = [...endedChecks.values()].some(({ status }) => status !== "RELEASED");
      const driverStatus = tripInProgress ? "IN_TRIP" : checksInProgress ? "TURNAROUND" : "AVAILABLE";
      return send(200, { driverId: userId, driverStatus, vehicle });
    }
    if (pathname === "/driver/updates") {
      const trips = assignments.filter(({ trip }) => !["ENDED", "DECLINED"].includes(trip.tripState)).map(({ trip }) => ({
        id: trip.id, bookingId: trip.bookingId, departure: trip.startDatetime,
        vehicle: `${trip.vehicle.vehicleModel} · ${trip.vehicle.plateNumber}`, stops: stops.map(({ locationName }) => locationName),
        departureVersion: revision(trip.startDatetime), vehicleVersion: revision(trip.vehicle), routeVersion: revision(stops),
      }));
      return send(200, { trips, handoffs: handoffs.slice(0, 5) });
    }
    if (pathname === "/driver/assignments") {
      return send(200, { items: assignments.map(({ trip }) => trip), nextCursor: null });
    }
    if (trip && resource === "assignments" && !action) {
      return send(200, {
        ...trip,
        stops: closed ? [] : stops,
        customerContact: closed ? null : { firstName: "Sample", lastName: "Passenger", phoneNumber: "+1 202-555-0101" },
      });
    }
    if (trip && resource === "trips" && action === "navigation-link") {
      const stop = stops.find((item) => String(item.sequenceNumber) === url.searchParams.get("stopSequence"));
      if (!stop || closed) return send(404, { message: "Stop unavailable." });
      const maps = new URL("https://www.google.com/maps/dir/");
      maps.searchParams.set("api", "1");
      maps.searchParams.set("destination", `${stop.latitude},${stop.longitude}`);
      maps.searchParams.set("travelmode", "driving");
      return send(200, { url: maps.href });
    }
    if (trip && resource === "trips" && action === "route-preview" && !closed) {
      return send(200, { geometry: demoRoute, provider: "fossgis" });
    }
    if (pathname === "/driver/turnarounds/current") {
      const active = [...endedChecks.values()].findLast(({ status }) => status !== "RELEASED");
      if (active) return send(200, active);
    }
  }

  if (req.method === "POST" && trip && resource === "trips" && action === "stops" && item === "complete") {
    const data = await body(req);
    const stop = stops.find(({ id, stopType }) => id === data?.stopId && stopType === "INTERMEDIATE");
    if (!stop) return send(404, { message: "Scheduled stop not found." });
    if (trip.completedStopIds.includes(stop.id)) return send(200, { assignmentId: trip.id, tripState: trip.tripState });
    const next = stops.find(({ id, stopType }) => stopType === "INTERMEDIATE" && !trip.completedStopIds.includes(id));
    if (trip.tripState !== "STARTED" || next?.id !== stop.id) return send(409, { message: "Complete the next scheduled stop first." });
    trip.completedStopIds.push(stop.id);
    return send(200, { assignmentId: trip.id, tripState: trip.tripState });
  }

  if (req.method === "POST" && trip && resource === "trips" && action === "dispatch-reports") {
    const data = await body(req);
    if (dispatchReports.get(data?.requestId)?.assignment.bookingId === trip.bookingId) return send(200, { id: data.requestId, bookingId: trip.bookingId });
    if (trip.tripState === "DECLINED" || (trip.tripState === "ENDED" && assignment.checks.status === "RELEASED")) return send(409, { message: "This trip is closed." });
    if (!data?.requestId || dispatchReports.has(data.requestId) || !["RUNNING_LATE", "PASSENGER_NO_SHOW", "VEHICLE_PROBLEM"].includes(data.category)) return send(400, { message: "Invalid dispatch report." });
    dispatchReports.set(data.requestId, { id: data.requestId, category: data.category, note: data.note || null, createdAt: new Date().toISOString(), assignment: {
      bookingId: trip.bookingId, vehicle: trip.vehicle, driver: { staff: { user: { firstName: "Demo", lastName: "Driver" } } },
    } });
    return send(200, { id: data.requestId, bookingId: trip.bookingId });
  }

  const transition = actions[`${resource}/${action}`];
  if (req.method === "POST" && trip && transition) {
    const [previous, next] = transition;
    const data = await body(req);
    const result = { assignmentId: trip.id, bookingId: trip.bookingId, tripState: next };
    if (trip.tripState === next) return send(200, result);
    if (trip.tripState !== previous) return send(409, { message: "Action unavailable." });
    const reason = typeof data?.reason === "string" ? data.reason.trim() : "";
    if (reason.length < 3 || reason.length > 500) return send(400, { message: "A valid action note is required." });
    appendFileSync(auditFile, JSON.stringify({ kind: "trip", assignmentId: trip.id, action: next, reason }) + "\n", { mode: 0o600 });
    trip.tripState = next;
    if (next === "DECLINED") trip.declineReason = reason;
    if (next === "ENDED") endedChecks.set(assignment.checks.id, assignment.checks);
    return send(200, result);
  }

  const checks = resource === "turnarounds" ? endedChecks.get(id) : undefined;
  if (req.method === "POST" && checks) {
    if (action === "release" || action === "resolve-issue") {
      const data = await body(req);
      const reason = typeof data?.reason === "string" ? data.reason.trim() : "";
      if (reason.length < 3 || reason.length > 500) return send(400, { message: "A valid action note is required." });
      if (action === "release") {
        if (checks.status === "RELEASED") return send(200, checks);
        if (checks.status !== "READY") return send(409, { message: "Checks and issue review must be complete." });
        checks.status = "RELEASED";
      } else {
        if (checks.status === "RELEASED" || !checks.issueReportedAt) return send(409, { message: "No unresolved issue." });
        if (checks.issueResolvedAt) return send(200, checks);
        checks.issueResolvedAt = new Date().toISOString();
        checks.status = Object.values(checkFields).every((key) => checks[key]) ? "READY" : "OPEN";
      }
      appendFileSync(auditFile, JSON.stringify({ kind: "driver-turnaround", assignmentId: checks.assignmentId, action, reason }) + "\n", { mode: 0o600 });
      return send(200, checks);
    }
    if (action === "items" && operation === "complete" && Object.hasOwn(checkFields, item)) {
      const field = checkFields[item];
      const data = await body(req);
      if (checks[field]) return send(200, checks);
      const reason = typeof data?.reason === "string" ? data.reason.trim() : "";
      if (reason.length < 3 || reason.length > 500) return send(400, { message: "A valid checklist note is required." });
      appendFileSync(auditFile, JSON.stringify({ kind: "check", assignmentId: checks.assignmentId, action: `${item}_COMPLETED`, reason }) + "\n", { mode: 0o600 });
      checks[field] = new Date().toISOString();
      if ((!checks.issueReportedAt || checks.issueResolvedAt) && Object.values(checkFields).every((key) => checks[key])) checks.status = "READY";
      return send(200, checks);
    }
    if (action === "report-issue") {
      const contentType = req.headers["content-type"] ?? "";
      let description;
      let photos = [];
      try {
        if (contentType.startsWith("multipart/form-data")) {
          if (Number(req.headers["content-length"]) > 3 * 1024 * 1024 + 16 * 1024) return send(413, { message: "Photos are too large." });
          const form = await new Response(Readable.toWeb(req), { headers: { "content-type": contentType } }).formData();
          description = form.get("description");
          photos = form.getAll("photos");
        } else {
          description = (await body(req))?.description;
        }
      } catch {
        return send(400, { message: "Invalid issue report." });
      }
      if (typeof description !== "string" || description.trim().length < 3 || description.trim().length > 500) return send(400, { message: "Add an issue description." });
      if (photos.length > 3 || photos.some((photo) => typeof photo === "string" || !["image/jpeg", "image/png", "image/webp"].includes(photo.type) || !photo.size || photo.size > 1024 * 1024)) {
        return send(400, { message: "Choose up to three photos up to 1 MB each." });
      }
      const attachments = await Promise.all(photos.map(async (photo) => ({
        id: randomUUID(), turnaroundId: checks.id, contentType: photo.type, bytes: Buffer.from(await photo.arrayBuffer()),
      })));
      if (checks.issueReportedAt && !checks.issueResolvedAt) return send(409, { message: "The last issue is still under review." });
      appendFileSync(auditFile, JSON.stringify({ kind: "vehicle-issue", assignmentId: checks.assignmentId, action: "ISSUE_REPORTED", reason: description.trim(), photoCount: attachments.length }) + "\n", { mode: 0o600 });
      for (const photo of attachments) issuePhotos.set(photo.id, photo);
      checks.issueReportedAt = new Date().toISOString();
      checks.issueResolvedAt = null;
      checks.issueDescription = description.trim();
      checks.issuePhotoIds = attachments.map(({ id }) => id);
      checks.status = "BLOCKED";
      return send(200, checks);
    }
  }
  return send(404, { message: "No demo data for this route." });
});

backend.listen(0, "127.0.0.1");
await once(backend, "listening");
function startPreview(previewPort, cwd) {
  return spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "start", "--hostname", "localhost", "--port", String(previewPort),
  ], {
    cwd, env: { ...process.env, BACKEND_API_URL: `http://127.0.0.1:${backend.address().port}` },
    stdio: "inherit",
  });
}

const pwa = startPreview(port);
const staffPreview = staffDirectory ? startPreview(staffPort, staffDirectory) : null;

function stop() {
  backend.close();
  pwa.kill();
  staffPreview?.kill();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
pwa.once("exit", (code) => {
  backend.close();
  staffPreview?.kill();
  process.exitCode = code ?? 0;
});

try {
  const origin = `http://localhost:${port}`;
  let running = false;
  for (let attempt = 0; attempt < 40 && pwa.exitCode === null; attempt += 1) {
    try { running = (await fetch(`${origin}/login`)).ok; } catch {}
    if (running) break;
    await setTimeout(250);
  }
  if (!running) throw new Error("Demo PWA did not start.");

  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  if (!login.ok || !cookie) throw new Error(`Demo PWA sign-in failed: HTTP ${login.status}`);
  const home = await fetch(origin, { headers: { cookie }, redirect: "manual" });
  const html = await home.text();
  if (!home.ok || !html.includes("Demo Driver") || !html.includes("Review assignment") || !html.includes("DEMO 002")) {
    throw new Error("The signed-in demo assignments did not render.");
  }
  console.log(`\nVerified demo sign-in and assignment.\nURL: ${origin}/login\nEmail: ${email}\nPassword: ${password}\nNote log: ${auditFile}\n`);
  if (staffPreview) console.log(`Staff preview: http://localhost:${staffPort}/auth/login?next=/staff/fleet/issues\nStaff email: ${staff.email}\n`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
  stop();
}
