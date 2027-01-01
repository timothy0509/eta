# TimoETA

TimoETA is a Hong Kong transit ETA app. It shows live arrivals for buses, MTR, and Light Rail, lets you browse routes and timetables, and finds stops near you on a map. It runs as a Next.js app and fetches transit data straight from the browser. The only server code is there to work around two upstreams that block or lack browser access.

![Bus route detail with map, direction picker, fares, and stop timeline](docs/screenshots/bus-route-detail.png)

| Bus stop board                                         | Stop details dialog                                           |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| ![Bus stop board](docs/screenshots/bus-stop-board.png) | ![Stop details dialog](docs/screenshots/bus-stop-details.png) |
| MTR station board                                      | Nearby stops on a map                                         |
| ![MTR station board](docs/screenshots/mtr-station.png) | ![Nearby MTR stops on a map](docs/screenshots/nearby.png)     |

## What is in the app

### Buses

Bus mode covers KMB and LWB, plus Citybus, NLB, GMB, and LRT feeder routes from the `hk-bus-eta` dataset. Search by stop name or code, or type three or more characters to get a Contains search for every matching stop. Stops with the same base name and consecutive codes (KT313 to KT316, for example) are folded into one entry, which is handy when a stop sits on both sides of the road.

Route badges at a stop work as filters. Click one to narrow the board, or open a route with several directions and service types to pick the exact variant. Each route card shows the next few buses, the fare to the terminus when available, an operator strip that splits when a route is jointly run, and a Details button with fares from that stop and the full timetable.

The Routes tab has a searchable route list. You can search by route number, destination, or stop name, and filter by operator. Opening a bus route gives you a map, a direction picker, the full stop timeline with ETAs, fare sections or fares from a chosen boarding stop, and a route info dialog with timetables and notices. KMB and LWB routes also show route notices. Holiday fares switch in automatically on Sundays and public holidays where data exists, and you can toggle them yourself to compare.

### MTR and Light Rail

The MTR stop board shows every line serving a station, with UP and DOWN trains, platform numbers, and service messages when the schedule is unavailable. The route browser lists lines, then stations along the line; expanding a station shows upcoming trains toward the terminus.

Light Rail does the same at platform level. Route cards show the next train, car count, whether a train is arriving or departing, and a Stopped marker when the feed says so. The route browser lists routes and stations in order.

### Nearby, Views, and settings

Nearby uses your location to draw a map and list the closest stops or stations. You can adjust the search radius from 0.5 to 5 km, refresh your position, or leave Follow location on while you walk. In MTR mode the view also lists all lines and their stations; Light Rail mode lists all routes and stations.

Views holds named KMB boards built from route-stop combos. Pick a stop and route filter in Stops, then add it to an existing view or create a new one inline. A board either groups routes under stops in the order you arrange by dragging the combo list, or merges every route into one soonest-first list. Views auto-refresh, export to JSON, and import from a file. Old KMB stop favorites migrate into a view; old saved bus routes and MTR or Light Rail station saves are removed.

Settings covers theme, language, auto-refresh, joint-route operator preference, stop ordering, nearby radius, timetable detail, views data, and storage. Language is English, Traditional Chinese, or Simplified Chinese; Simplified Chinese is only available in Bus mode. Auto-refresh can be off, 10s, 15s, 30s, or 60s, and stops polling while the tab is hidden. The map and app shell cache on the device, so the interface can open offline, though live arrivals still need a connection.

The URL keeps the current mode, tab, stop or station, and route filter. Language and refresh settings stay out of the shared link so opening one never overwrites someone else's preferences.

## Tech stack

Next.js 16 with the App Router, React 19, TypeScript 7 in strict mode, Tailwind CSS v4, shadcn/ui, Zustand, Framer Motion, and MapLibre GL JS with PMTiles. Oxlint handles linting, Prettier formatting, and Vitest with jsdom runs the tests. Fuse.js handles fuzzy searches, with stop search running in a Web Worker. The package manager is bun, though npm works too.

## Running it locally

You need Node 22 or newer. Bun is preferred because `bun.lock` is checked in.

```bash
git clone https://github.com/timothy0509/eta.git
cd eta
bun install
bun run dev
```

Open http://localhost:3000.

`bun run dev` runs `predev` first. That downloads the map tile archive into `public/map/` and checks the Transport Department GTFS feed for timetable, fare, and joint-route updates. Existing files are skipped when they are current. The first run needs network access; in CI, a build fails if the map tiles or timetable snapshot cannot be produced, rather than shipping a blank map or empty timetable.

For a production build:

```bash
bun run build
bun start
```

Checks:

```bash
bun run lint          # Oxlint
bunx tsc --noEmit     # type check (there is no typecheck script)
bun run test          # Vitest, single pass
bun run format:check  # Prettier
bun run analyze       # bundle analyzer, closed by default
```

To refresh the static data without starting the app:

```bash
bun run fetch:map-tiles  # PMTiles archive, sprite sheets, glyph ranges
bun run fetch:headway    # headways, fares, joint routes, LWB operator split
```

Both scripts skip work that is already current. Environment overrides are listed below.

## How it is put together

Live requests go from the browser to the transit APIs. `lib/eta/client.ts` deduplicates in-flight requests by normalized keys, and `lib/eta/http.ts` adds timeouts based on connection quality, one retry on timeouts or 5xx, and an HTML error sanitiser. Responses sit in a small in-memory cache with per-policy TTLs; the ETA database and static snapshots also persist in IndexedDB. MTR requests are batched, and a 429 response starts a backoff that is shared across tabs.

Two route handlers exist on purpose. `/route-notices` proxies the KMB/LWB notice feed because it has no CORS headers. `/map-waypoints/[...file]` proxies route geometry because some mobile networks block `github.io`. Everything else is fetched by the client.

`scripts/fetch-headway.mjs` builds timetable, fare, joint-route, and LWB operator data from the Transport Department headway GTFS feed into `public/headway/`, `public/fares/`, `public/gtfs/`, and `lib/eta/gtfs/operators.json`. `scripts/fetch-map-data.mjs` mirrors the PMTiles archive, Protomaps sprites, and only the glyph ranges the map style needs. CJK labels are drawn locally by MapLibre.

The mode panes, route views, nearby, Views, settings, and result lists load with `next/dynamic`, and inactive tabs stay mounted in `KeepAlivePanel`. The service worker caches the app shell and static assets only. Live ETA requests always hit the network.

## Project layout

```text
app/
  layout.tsx / page.tsx / home-client.tsx / home-loading.tsx
  error.tsx / global-error.tsx / loading.tsx / not-found.tsx
  globals.css
  robots.ts / sitemap.ts
  route-notices/route.ts             # KMB/LWB notices proxy
  map-waypoints/[...file]/route.ts   # route geometry passthrough

components/
  eta/
    app-shell.tsx                    # top bar, side rail, bottom nav
    home-layout.tsx / keep-alive-panel.tsx
    hooks/                           # refresh registry, URL sync
    panes/                           # bus, MTR, LRT stop panes and helpers
    views/                           # route views, Views boards, nearby, settings, drilldown
    route-filter.tsx                 # unified bus route filter
    route-control-bar.tsx
    route-details-dialog.tsx
    route-info-dialog.tsx
    route-notices.tsx
    route-stop-timeline.tsx
    stop-search.tsx / station-search.tsx / lrt-stop-search.tsx
    stop-fare-table.tsx / fare-view-toggle.tsx
    results-kmb.tsx / results-mtr.tsx / results-lrt.tsx
    transit-map.tsx
    ...                              # cards, badges, skeletons, motion
  m3/                                # small motion and search primitives
  ui/                                # shadcn/ui components

lib/
  data/                              # MTR and LRT station lists
  eta/
    cache/                           # idb, keys, micro-cache, policy
    direct/                          # kmb, mtr, lrt, eta-db, map, osrm, waypoints, shared
    fares/                           # fare matrix loader, lookup, hook
    headway/                         # headway loader, lookup, bands, timetables
    gtfs/operators.json              # generated LWB route list
    client.ts                        # client APIs and in-flight dedupe
    http.ts                          # fetch wrapper, timeouts, retries, errors
    url-state.ts                     # deep link encode/decode
    stale.ts / format.ts / geo.ts / routing.ts
    route-search.ts / stop-search-pipeline.ts / stop-search.worker.ts
    companies.ts / operator-colors.ts / line-colors.ts / route-badge.ts
    i18n.ts / types.ts
    ...                              # hooks, filters, helpers, colocated tests
  store.ts                           # persisted Zustand store
  utils.ts / version.ts / env.ts / test-utils.tsx

public/
  fares/fares.json                   # generated fare matrices
  headway/headway.json               # generated headway and timetable index
  headway/manifest.json
  gtfs/joint-routes.json
  map/fonts/, map/sprite/            # mirrored map assets
  map/hong-kong.pmtiles              # fetched at build time, gitignored
  sw.js / site.webmanifest / icons

scripts/
  fetch-headway.mjs
  fetch-map-data.mjs
  headway-days.mjs / headway-variants.mjs
  holiday-fares.mjs / fare-holiday.mjs
  *.test.mjs

docs/screenshots/                    # README and user guide images
```

## Where the data comes from

| Data                                                    | Source                                                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Bus routes, stops, and most bus operator ETAs           | `hk-bus-eta` EtaDb snapshot, cached in IndexedDB                                                        |
| KMB and LWB live ETAs                                   | `data.etabus.gov.hk` stop-eta endpoint                                                                  |
| MTR schedules                                           | `rt.data.gov.hk` getSchedule endpoint                                                                   |
| Light Rail arrivals and route list                      | `hk-bus-eta` and the Light Rail open data it bundles                                                    |
| Timetables, fare matrices, joint routes, LWB route list | Transport Department headway GTFS feed (`static.data.gov.hk/td/pt-headway-en`), compiled at build time  |
| Fallback stop-to-terminus fares                         | `hk-bus-eta` fare arrays                                                                                |
| Route geometry                                          | hkbus route-waypoint dataset through `/map-waypoints`, OSRM fallback, then straight lines between stops |
| Route notices                                           | KMB/LWB notice feed at `app.kmb.hk` through `/route-notices`                                            |
| Basemap                                                 | PMTiles archive generated from OpenStreetMap data; sprites and glyphs from Protomaps assets             |

## Configuration

Public config is build-time config. `NEXT_PUBLIC_*` values are inlined into the client bundle. The CSP `connect-src` and the preconnect hints in `app/layout.tsx` are built from the same map endpoint values, so changing a tile, glyph, sprite, waypoint, or OSRM host works without editing code.

| Variable                                   | Default                                   | Purpose                                      |
| ------------------------------------------ | ----------------------------------------- | -------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`                     | `https://eta.hkjc.uk`                     | Canonical URL, OpenGraph, sitemap            |
| `NEXT_PUBLIC_APP_VERSION`                  | `0.1.0`                                   | Version shown in Settings                    |
| `NEXT_PUBLIC_BUILD_TIME`                   | build time                                | Sitemap `lastModified`                       |
| `NEXT_PUBLIC_MAP_TILE_ARCHIVE_URL`         | `/map/hong-kong.pmtiles`                  | Vector basemap archive                       |
| `NEXT_PUBLIC_MAP_GLYPHS_URL`               | `/map/fonts/{fontstack}/{range}.pbf`      | Label glyph endpoint                         |
| `NEXT_PUBLIC_MAP_SPRITE_URL`               | `/map/sprite/sprite`                      | Sprite sheet stem                            |
| `NEXT_PUBLIC_ROUTE_WAYPOINTS_BASE_URL`     | `/map-waypoints`                          | Route geometry base URL                      |
| `NEXT_PUBLIC_ROUTE_WAYPOINTS_UPSTREAM_URL` | `https://hkbus.github.io/route-waypoints` | Upstream used by the waypoints route handler |
| `NEXT_PUBLIC_OSRM_BASE_URL`                | `https://router.project-osrm.org`         | Fallback route geometry router               |

Build-script overrides:

- Map data: `MAP_TILE_FETCH_URL`, `MAP_SPRITE_FETCH_URL`, `MAP_FONT_FETCH_URL`, `FORCE_MAP_TILE_FETCH=1`
- Headway and fares: `TD_HEADWAY_BASE_URL`, `TD_HEADWAY_GTFS_URL`, `TD_HEADWAY_DATE_URL`, `HKBUS_DB_URL`, `FORCE_HEADWAY_FETCH=1`

If you add a browser fetch host that is not one of the configurable map endpoints, add it to `connect-src` in `next.config.ts` or the browser will block it.

## Attribution

**Map data.** The basemap tiles and fallback route geometry are built on data from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the Open Database License. ODbL requires this attribution to be visible on maps that display its data; the app shows it in the map's attribution control, and it is repeated here.

**Bundled software.** The app bundles three BSD-3-Clause libraries: [MapLibre GL JS](https://github.com/maplibre/maplibre-gl), [`pmtiles`](https://github.com/protomaps/PMTiles), and [`@protomaps/basemaps`](https://github.com/protomaps/basemaps). Their license texts and copyright notices live in those repositories.

**Transit data.** Where government open data is redistributed, its source is acknowledged as required by the DATA.GOV.HK terms of use: 資料來源：資料一線通 (Source: DATA.GOV.HK).

## License

TimoETA is licensed under the GNU General Public License v3.0. See [LICENSE](LICENSE) for the full text.
