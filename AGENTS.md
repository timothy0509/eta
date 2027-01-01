# AGENTS.md

TimoETA is a Hong Kong transit ETA app. Next.js 16 App Router, React 19, TypeScript 7 strict, Tailwind CSS v4, shadcn/ui, Zustand, Oxlint, Vitest.

## Commands

Use bun. `bun.lock` is checked in and npm works if needed. CI and `.nvmrc` use Node 22.

```bash
bun install
bun run dev             # next dev, predev refreshes static data first
bun run build           # next build, prebuild refreshes static data first
bun run start
bun run lint            # oxlint, no --fix
bun run test            # vitest run
bun run test:watch
bun run test:coverage
bun run format          # prettier --write .
bun run format:check
bun run analyze         # bundle analyzer, closed by default
bun run fetch:map-tiles # mirror PMTiles, sprite, glyphs into public/map/
bun run fetch:headway   # compile TD GTFS into headway, fares, joint routes, operators
```

The fetch scripts skip work that is already current. They need network access on a fresh checkout. Under `CI=true` they fail the build when required map tiles or a timetable snapshot cannot be produced.

CI (`.github/workflows/ci.yml`) runs lint, test, then build on push to main and on PRs. Husky runs `lint-staged` on pre-commit and lint plus test on pre-push.

## Verify before you finish

Run these before ending a turn, even if an earlier one passed:

```bash
bun run lint
bunx tsc --noEmit
bun run test
bun run build
```

Run `bun run format` first if you touched styling or imports, then re-run lint. There is no `typecheck` script; call `tsc` directly. Fix every error without `@ts-expect-error` or `any`. If you changed fetch, cache, or URL state, update the adjacent test file. Docs-only edits can skip the build; say so in the summary.

A green build does not prove a push will work. `git push` runs `.husky/pre-push`, which runs lint and test. If you expect to push, run `git push --dry-run origin HEAD` first to exercise the hook, then `git push -u origin HEAD`. Do not push with `--no-verify`.

Do not write off a red check as pre-existing. Stash your changes and rerun the failing step on a clean tree. If it fails there too, say so and either fix it or ask for direction.

This sandbox may run a different Node major than `.nvmrc` pins. If tests fail with environment errors such as missing `localStorage` under jsdom, confirm against Node 22 before blaming your change.

Review agents on GitHub can ignore the local verification steps. Check the CI jobs in `.github/workflows/ci.yml` (lint, test, build) instead. The Husky pre-push hook runs only on contributor machines and does not publish a PR check.

## Layout

```text
app/                   # App Router shells, metadata routes, error/loading/not-found,
                       # map-waypoints and route-notices route handlers
components/eta/        # Feature UI: shell, results, Views, search, dialogs, map
components/eta/panes/  # kmb-pane, mtr-pane, lrt-pane plus bus hooks, reducer, search helpers
components/eta/views/  # bus/MTR/LRT route views, Views boards, nearby, settings, drilldown
components/eta/hooks/  # use-url-sync, use-refresh-registry
components/m3/         # Small motion/search primitives
components/ui/         # shadcn/ui only; do not hand-edit styling patterns here
lib/eta/               # Domain logic: direct/, cache/, fares/, headway/, hooks, utils
lib/eta/direct/        # Upstream and static clients, map tiles, OSRM, waypoints, shared
lib/eta/cache/         # micro-cache, policy, keys, idb
lib/eta/fares/         # Fare matrix loader, lookup, types, hook
lib/eta/headway/       # Headway loader, lookup, bands, route timetables
lib/data/              # Static MTR and LRT station lists
lib/eta/views.ts       # Views types, combo ids, ETA filtering, stop ordering
lib/store.ts           # Persisted Zustand store
lib/eta/pane-store.ts  # Transient pane state
lib/env.ts             # Site URL and configurable map endpoints
lib/version.ts         # Build-time APP_VERSION with hard-coded fallback kept in sync by test
public/                # Generated snapshots, map assets, service worker, manifest
scripts/               # Node build scripts and their tests
```

Tests sit next to source as `*.test.ts` or `*.test.tsx`; build-script tests are `*.test.mjs` next to `scripts/`. Vitest matches `**/*.{test,spec}.{ts,tsx,mjs}`. Coverage includes `lib/**` and `app/**`.

## Conventions

### Imports and paths

- Use `@/*` (repo root). Do not cross feature boundaries with relative paths.
- Import from package roots. `optimizePackageImports` covers lucide-react, framer-motion, maplibre-gl, pmtiles, @protomaps/basemaps, radix packages, cmdk, sonner, zustand, and fuse.js.
- Import order is not enforced, but the repo groups React/Next, third party, then `@/`.

### TypeScript and React

- `strict: true`, `noEmit`, `jsx: react-jsx`. No `any`; use `unknown` and narrow it.
- Lint rules live in `.oxlintrc.json`. Change severities there, not in comments, unless one line intentionally violates a rule. Unused vars prefixed with `_` are allowed.
- Add `'use client'` to client components. Server components stay in `app/` shells; route handlers stay server-side.
- React Compiler is on. Do not hand-memoize what it handles, but keep explicit `useMemo` or `useCallback` where request identity matters (abort controllers, dedupe keys, schedules).
- Heavy panes, results, route views, nearby, Views, and settings load with `next/dynamic` and `ssr: false` in `home-client.tsx`. Add a `PaneSkeleton` or `ResultsSkeleton` fallback for new views.

### Styling

- Tailwind v4 in `app/globals.css`, shadcn `new-york`, neutral base, CSS variables on. Merge classes with `cn()` from `@/lib/utils`.
- Prettier: no semicolons, single quotes, `printWidth: 100`, Tailwind plugin last. Run `bun run format` before pushing. `.prettierignore` skips build output, lockfiles, and generated JSON snapshots.
- Fonts are Inter and Noto Sans HK via `next/font`, plus Geist Mono. Theme is `next-themes` with `attribute="class"` and default `system`.

### State

- `lib/store.ts` holds transient `mode` and `subView`, plus persisted `lang`, `autoRefreshSeconds`, `nearbyRadiusKm`, `timetableDetail`, `jointRouteInfoOperator`, `preferredStopCompany`, `views`, and `activeViewId`. Zustand persists with `createJSONStorage(() => localStorage)` and writes synchronously on each set. Store version is 11. Keep migrations and field names backward compatible so old favorites and links decode. The v11 migration turns old KMB stop favorites into views and drops saved routes, MTR/LRT station favorites, groups, and recents; legacy `saved` subview links map to `views`.
- `lib/eta/pane-store.ts` holds per-pane state that should not survive reload. Do not add global state elsewhere.
- `lib/eta/url-state.ts` owns `encodeUrlState` and `decodeUrlState`. Defaults are mode `kmb` and subView `stops`; refresh values are 0, 10, 15, 30, 60. Nav uses `m` and `v`. Bus queries use `km`, `ks`, `kss`, `kq`, `kr`, `ke`; MTR uses `ms`; LRT uses `ls`. Prefs are nav-only unless explicit sharing passes `includePrefs`, and `use-url-sync.ts` never reads or writes lang or refresh. Legacy `l`, `ar`, and `rfm` params are ignored on decode. New URL-visible state must round-trip and keep old links working.

### Data layer

- Keep transit fetching in the browser through `lib/eta/client.ts` and `lib/eta/direct/*`. Two same-origin route handlers are deliberate exceptions: `app/map-waypoints/[...file]/route.ts` for route geometry and `app/route-notices/route.ts` for the KMB/LWB notice feed, which lacks CORS headers.
- Sources are the `hk-bus-eta` npm package, `data.etabus.gov.hk` (KMB and LWB stop-eta), `rt.data.gov.hk` (MTR schedules), `www.lrtetas.hk`, and operator feeds reached through `hk-bus-eta`. CSP also allows `data.etagmb.gov.hk`, `data.hkbus.app`, and `opendata.mtr.com.hk`.
- Build scripts compile Transport Department headway GTFS into `public/headway/headway.json`, `public/headway/manifest.json`, `public/fares/fares.json`, `public/gtfs/joint-routes.json`, and `lib/eta/gtfs/operators.json`. `scripts/fetch-map-data.mjs` mirrors PMTiles, sprites, and glyphs into `public/map/`. Route geometry comes from hkbus waypoints with OSRM fallback.
- If you add a fetch host, add it to `connect-src` in `next.config.ts`. Configurable map endpoints already derive their CSP origins from `lib/env.ts`.
- `client.ts` dedupes in-flight requests by normalized key (sorted routes, sorted stop ids, normalized fare variants, sorted MTR schedule queries). Reuse its internal dedupe pattern for new fetchers instead of adding parallel helpers.
- `lib/eta/http.ts` owns `fetchJson`. Timeouts adapt to network quality: live 8 s fast / 15 s weak, route 12 s / 15 s, prefetch 6 s. One retry is on by default for timeouts, 408, 429, and 5xx. It also provides `ApiError`, `UpstreamTimeoutError`, and HTML body sanitising. `fetchEtas` from `hk-bus-eta` accepts no abort signal, so wrap it with `withUpstreamTimeout`.
- Caching is `MicroCache` with TTLs in `cache/micro-cache.ts`, policies in `cache/policy.ts`, keys in `cache/keys.ts`, IndexedDB in `cache/idb.ts`, and shared stale-while-error reads through `getCachedValue` in `direct/shared.ts`. Respect the TTLs and stale windows.
- Stale thresholds are in `lib/eta/stale.ts`: bus 60 s, MTR and LRT 90 s. Use `lib/eta/format.ts` for ETA minute math and drift correction instead of inline date math.
- MTR requests are batched and 429 backoff persists in sessionStorage across tabs. Keep that behavior in `direct/mtr.ts`.
- Route notices go through `/route-notices`, with URL and company validation in `lib/eta/route-notices.ts`.
- No hardcoded transit or map URLs in components. Upstream URLs belong in `lib/eta/direct/*` or `shared.ts`; configurable map endpoints belong in `lib/env.ts`.

### Build scripts

- `scripts/fetch-headway.mjs` compiles headways, fare matrices, the joint-route manifest, and the LWB route list. It keeps existing snapshots when offline and warns locally; under `CI=true` it fails if no snapshot can be produced.
- `scripts/fetch-map-data.mjs` verifies the PMTiles magic and fails under `CI=true` if the tile archive cannot be downloaded.
- Overrides: `TD_HEADWAY_BASE_URL`, `TD_HEADWAY_GTFS_URL`, `TD_HEADWAY_DATE_URL`, `HKBUS_DB_URL`, `FORCE_HEADWAY_FETCH=1`, `MAP_TILE_FETCH_URL`, `MAP_SPRITE_FETCH_URL`, `MAP_FONT_FETCH_URL`, `FORCE_MAP_TILE_FETCH=1`. Keep header docs and tests in sync with output shapes.

### i18n

- UI languages are `en`, `tc`, `sc` in `lib/eta/types.ts`; the dictionary is `lib/eta/i18n.ts`.
- Bus mode supports all three. MTR and LRT support `en` and `tc`; `isLanguageSupported` enforces this. Default language is `tc` for every mode. New strings need all three entries where Bus shows them, and `en` plus `tc` elsewhere.

### Search and display

- Bus stop search uses `lib/eta/stop-search-pipeline.ts`, run in `lib/eta/stop-search.worker.ts` with a main-thread fallback. It combines prefix and code matching, Fuse.js fallback, and sequential-code grouping. Route search lives in `lib/eta/route-search.ts` with a cached index and Fuse fallback. `use-infinite-scroll.ts` drives load-more.
- Route badge colors live in `lib/eta/route-badge.ts`; operator colors and strips in `lib/eta/operator-colors.ts`; MTR and LRT line colors and names in `lib/eta/line-colors.ts`; readable foreground colors in `lib/ui/color.ts`. Keep that logic out of components.
- Fare lookups live in `lib/eta/fares/*` and `kmb-fare-sections.ts`. Timetable and headway lookups live in `lib/eta/headway/*`. Components read through those loaders, not raw JSON.

## Tests

Vitest runs with jsdom, `@` mapped to root, and the React plugin. Shared render helpers are in `lib/test-utils.tsx`; setup is in `vitest.setup.ts`.

Tests cover format, geo, http, promise-pool, routing, stale, micro-cache, url-state, osrm, ETA database stop ETAs, route search, stop-search pipeline and worker, bus route filter, bus ETA groups, fare and headway loaders and lookups, route notices, settings and Views and result components, route views, and build-script helpers. Add tests next to the module or script. Run `bun run test` before pushing; update the adjacent test whenever fetch, cache, URL state, or generated data shapes change.

## Documentation

Keep `README.md`, `USER_GUIDE.md`, and `AGENTS.md` accurate when UI flows, tabs, settings, URL parameters, env vars, scripts, data sources, or conventions change. README is the developer overview; USER_GUIDE is for end users and should use the labels shown in the app.

## Security and metadata

- `next.config.ts` sets HSTS, nosniff, DENY framing, strict referrer, a limited permissions policy, and a CSP. `images.formats` is webp/avif and `compress: true`. `connect-src` includes `'self'`, fixed transit hosts, and origins derived from configured map endpoints.
- `app/layout.tsx` owns metadata, canonical URL from `lib/env.ts`, OpenGraph/Twitter, JSON-LD, and preconnect/dns-prefetch hints derived from configured fetch hosts. Keep preconnect in sync with fetch hosts.
- `vercel.json` duplicates the `/headway/*` and `/map/*` headers from `next.config.ts`. Keep both in sync.
- `public/sw.js` caches only the shell and static same-origin assets; live ETA responses stay on the network and must not be cached there.
- `app/route-notices/route.ts` validates routes and sanitises links. Keep the host allowlist and validation in `lib/eta/route-notices.ts`.

## What to avoid

- No new API routes or server proxies without a reason. `/map-waypoints` and `/route-notices` are the existing exceptions.
- No new global state outside `lib/store.ts` and `lib/eta/pane-store.ts`.
- No hardcoded transit URLs in components. Upstream URLs belong in `lib/eta/direct/*` or `shared.ts`; map endpoints belong in `lib/env.ts`.
- No `any`, unused exports, untranslated UI strings, or new fetch hosts without a CSP update.
- Do not edit `components/ui/*` away from shadcn/new-york styling. Build feature UI in `components/eta/`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
