# ROAMIGO Driver

Separate mobile-first Driver PWA using Next.js, TypeScript and Tailwind CSS, as specified in Capstone Documentation (3), section 3.3.1 (PDF page 31). NestJS remains the authoritative backend. Drivers complete their owned turnaround and explicitly confirm readiness; Staff inspect the recorded activity through booking details.

## Local setup

Use Node.js 24 and pnpm 11.22.0:

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

The Driver app uses port 3002 and the backend uses port 3014. Set BACKEND_API_URL in the ignored .env.local. Never expose backend credentials through NEXT_PUBLIC variables.

## Local demo account

Run `pnpm build` once, then `pnpm demo` from this folder. Open `http://localhost:3012/login` and sign in as `demo.driver@example.test` with `Roamigo123`. The loopback demo starts with two fresh assignments on every launch. Use **DEMO 001** for the full trip and **DEMO 002** under **Other assignments** to practice declining. The same credentials work after every restart. The command prints the path to the saved notes for each run.

To verify photo handoff, build `ROAMIGO-frontend` with `npm run build`, then run `pnpm demo 3017 ../ROAMIGO-frontend 3018` from this folder. Report a vehicle issue from Driver on port 3017. Sign in to Staff on port 3018 with `demo.staff@example.test` and `Roamigo123`, then open **Fleet Availability → Vehicle issues** to review the same report and photos.

## Driver happy flow

Sign in with a provisioned active Driver account. Open an assigned trip, accept before the response deadline, review approved stops, open navigation, mark en route and arrived, start within the scheduled interval, then complete the trip. Complete cleaning, inspection and refueling after performing the work. READY means the Driver can confirm readiness after all checks. Reported issues block release until the owning Driver records their resolution; active maintenance still prevents release. Declining an assignment invokes backend recovery.

The server verifies Driver identity and backend eligibility. Trip and checklist commands use same-origin allowlisted proxies, server-only session tokens, bounded notes and explicit confirmation. An uncertain response retains the command for retry. Refresh reloads authoritative state. Customer contact and stops are hidden after the assignment closes.

## PWA and offline behavior

The manifest includes 192px and 512px PNG install icons. A production-only service worker caches only the static offline page and icon. Authenticated HTML, API responses and trip data are not cached by the worker. POST commands are not intercepted, queued or replayed offline. Updates require the Driver to choose Update app after finishing any current action.

After building, use pnpm start for production behavior. HTTPS or localhost is required for service workers. Physical Android installation, installed-app updates, approved final branding and optional APK packaging remain release checks. Dev mode intentionally does not register the worker.

## Verification

```bash
node --test tests/*.test.mjs
pnpm lint
pnpm build
```

Driver quality CI runs these checks for PRs into dev and pushes to dev. Tests cover verified identity, command allowlists, proxy authorization, same-origin enforcement, actor injection, malformed responses and the service-worker caching boundary.

On December 2, 2026, user-run identity and flow tests (4), lint and build passed. The integrated browser rehearsal then passed acceptance, en route, arrival, scheduled start, completion, all three post-trip checks and Staff release. Read-only database inspection confirmed completed records, immutable events, a released resource hold and both resources AVAILABLE. The backend required the transaction-timeout fix in ROAMIGO-backend PR #111.

A separate production preview verified manifest discovery, 390px login/recovery layouts without horizontal overflow, offline navigation fallback after stopping the preview, and recovery after restoring it. Recovery correctly showed unavailable access while the backend was stopped. This does not establish physical Android installability or a full authenticated mobile rehearsal. New proxy/cache tests have not been rerun locally and are included in Driver quality CI.

## Delivery and deployment

Feature branches target dev. Deployment is managed separately by the project owner. Configure BACKEND_API_URL for the deployed HTTPS backend, verify the Driver journey on the hosted PWA, then test physical Android install, offline recovery and the update prompt before presentation.

Set server-only APP_ORIGIN=https://roamigo-driver.onrender.com on Render so mutation origin checks use the external HTTPS origin. Local development can leave it unset. Do not populate it from browser or forwarded headers.

## Driver-owned readiness change

The current local change adds owned issue resolution and explicit ready-for-bookings confirmation. It requires the matching backend endpoints and retains checklist, ownership, maintenance, hold and pairing safeguards. The earlier December 2 rehearsal describes the prior Staff-release flow; it does not verify this change. New command coverage is added, but tests, lint, build and a browser rehearsal have not run. No deployment or database mutation was performed.


December 3 verification: the Driver-owned readiness flow passed in connected Chrome incognito against the approved non-production backend. A separate readiness-only fixture completed all checks, reported/resolved a synthetic issue, and released resources without Staff release. Staff Fleet and read-only database evidence showed both resources AVAILABLE, a released hold and one release event by the owning Driver. The fixture does not establish a new full quote/payment/trip rehearsal. Five focused Driver tests, lint and build passed after adding explicit `/driver/me` availability display and refining readiness wording. After the user restarted the production PWA process, the final browser check confirmed Current status: AVAILABLE.
