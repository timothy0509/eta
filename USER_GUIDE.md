# TimoETA user guide

TimoETA shows Hong Kong bus, MTR, and Light Rail arrivals. It also browses routes, timetables, and fares, plots nearby stops on a map, and keeps the stops you use often in a favorites list.

The live app is at https://eta.hkjc.uk.

## Getting around

The top bar switches between Bus, MTR, and Light Rail. Below that are five tabs: Routes, Stops, Nearby, Saved, and Settings. On a phone the tabs are along the bottom; on a wider screen they sit in a rail on the left.

![Top bar with the Bus, MTR, and Light Rail buttons, and the section rail on the left with Routes, Stops, Nearby, Saved, and Settings](docs/screenshots/navigation-desktop.png)

On a wide screen, use the buttons in the top bar to change mode and the left rail to change tab. On a phone, the mode buttons stay in the top bar and the five tabs move to a bar along the bottom.

![Phone top bar and bottom tab bar](docs/screenshots/navigation-mobile.png)

A fresh install opens on Bus > Stops in Traditional Chinese, with 60 second auto-refresh and the system theme. Preferences and saved data stay in browser storage on the device.

## Bus

### Stops and arrival boards

Open Stops with Bus selected, then click the search box. You can search by stop name or stop code. Names match in English, Traditional Chinese, or Simplified Chinese where available, and codes like `KT313` work too. Fuzzy matching means you do not need exact spelling.

Stops with the same base name and consecutive codes are grouped into one search result. For example, a set of stops `KT313` to `KT316` along the same road shows as one entry. Pick it and the board loads arrivals for all those stops.

If you type at least three characters, a **Contains: ...** result appears. Choose it to see every stop whose name contains that text. Results are split by stop and more stops load as you scroll.

![Stop search for Mong Kok with the Contains option and grouped stop results](docs/screenshots/bus-stop-search.png)

Pick a result to load its arrivals.

Under the search box, the route badges work as filters. Click a badge to show only that route. If a route number has more than one direction or service type, clicking it opens the variants so you can pick one. The active count appears next to Routes, and the clear button removes all route filters.

![Bus stop board with the stop search box, route badges as filters, Save button, and arrival cards](docs/screenshots/bus-stop-board.png)

Each route card gives you:

- the route badge, destination, and direction
- an operator strip on the left edge, split between both operators on joint routes
- the next arrival, or **Now** when the bus is at the stop
- the fare to the terminus when data exists, and the platform or stop code
- any remarks from the operator

Open a card to see later departures as tiles. The **Details** button appears in the expanded card.

![Expanded bus route card with departure tiles and the Details button](docs/screenshots/bus-stop-expanded.png)

![Stop details dialog with the stop fare, fares from this stop, and the full timetable](docs/screenshots/bus-stop-details.png)

The Details dialog has the stop name, fare summary, **Fares from this stop** to later stops, and the full timetable.

The header shows when the data was last updated, how long ago that was, a **Stale** label if the data is old or flagged, and a refresh button. Bus data counts as stale after 60 seconds; MTR and Light Rail count as stale after 90 seconds. If a refresh fails, the board keeps the last results and shows the error.

**Save** adds the current stop, group, Contains query, or route filter to favorites. Saving the same thing twice does not duplicate it. Saved stops open in Stops; saved bus routes open in Routes.

### Routes

Routes is the bus route browser. Search by route number, destination, or stop name. The operator button next to the box filters by operator, and **Load more** extends the result list.

![Route search for 94 with the operator filter button and route result cards](docs/screenshots/route-search.png)

Route results show the badge, operator strip, origin and destination, and a few key stops. When a match came from a stop name, the matching text appears under the route.

![Bus route detail view with map, direction picker, fare toggles, and stop timeline](docs/screenshots/bus-route-detail.png)

Open a route and you get:

- **Direction picker**: pick outbound or inbound, destination, and service type. Special workings sit in their own group, and some carry a note about added or skipped stops.
- **Map**: on desktop the map sits beside the stop list. On a phone it fills the screen behind a draggable sheet. Tapping a stop pin expands that stop in the list. Route geometry comes from the hkbus waypoint dataset, with OSRM and straight-line fallbacks.
- **Info button**: opens route details. KMB and LWB routes get **Timetable** and **Notices** tabs. Other operators show the timetable without notices. The Save button there saves the route.
- **Fares**: when fare data is present, switch between **Fare sections** (fare from each stop to the terminus, grouped by color) and **By boarding stop** (pick a stop and see fares to stops after it). Use **Holiday fares** when a route has separate holiday fares. Citybus routes also show a street rail when stop names include a street.
- **Stops**: each card shows the next departure. Expand it for more times, remarks, and the stop code. **View ETAs** jumps to the stop board in Stops with matching stops grouped and the route filter applied where possible.

With **By boarding stop** selected, pick a boarding stop from the dropdown and the fare rail updates for stops after it.

![Bus route view with By boarding stop selected, showing the boarding stop dropdown and updated fare rail](docs/screenshots/bus-route-fares.png)

The info button opens the route details dialog, with the Save button and the timetable.

![Route details dialog with Save and a frequency timetable](docs/screenshots/bus-route-info.png)

Timetables show first and last departures, frequency rows by day or day group, and special departures where the data has them. **Timetable detail** in Settings controls how many frequency rows appear.

Route notices come from KMB and LWB. Joint routes with a KMB-family operator show those notices too. Citybus, NLB, and GMB routes do not have notices yet.

### MTR

MTR > Stops, search by station name or three-letter station code such as `ADM`. A station board has one card per line serving it. On desktop each card splits UP and DOWN into columns.

![MTR station board for Admiralty with line cards and UP/DOWN columns](docs/screenshots/mtr-station.png)

Expand a card on a phone to see both directions with destinations and platforms. If the MTR feed returns a service message instead of a schedule, the board shows the message and a **View details** link when one is supplied. East Rail Line trains are marked via Racecourse where that applies.

MTR > Routes starts with line cards. Pick a line, and if it has more than one destination or service type, choose a variant first. The station timeline shows the next train toward the terminus at each station. Expand a station for both directions and platform numbers. **View ETAs** opens that station in Stops.

MTR only has English and Traditional Chinese data. Simplified Chinese is disabled in this mode.

### Light Rail

Light Rail > Stops searches by station name or numeric station ID. The board groups trains by platform. Each route row shows the route badge, destination, first arrival, and, when expanded, upcoming train tiles. Tiles include arrival or departure state, car count, and a **Stopped** marker where the feed reports one. The board also shows the system time from the Light Rail feed.

![Light Rail station board for Tuen Mun Ferry Pier with platform sections and route cards](docs/screenshots/lrt-station.png)

Light Rail > Routes lists route cards. Open one to see every station in order with the next train and an expandable list of upcoming trains. **View ETAs** opens the station in Stops.

Light Rail is limited to English and Traditional Chinese.

## Nearby

Open Nearby in whichever mode you want. Allow location access, or click **Enable location** if the prompt was dismissed. The page draws a map and lists nearby stops or stations with distances. The screenshot uses a sample location near Tsim Sha Tsui.

![Nearby MTR stations on the map for a sample location near Tsim Sha Tsui](docs/screenshots/nearby.png)

- **Search radius** runs from 0.5 to 5 km in 0.25 km steps and defaults to 2 km. It shares its value with Settings.
- **Refresh location** takes a new reading.
- **Follow location** keeps updating while the Nearby tab is active. Turn it off to stop tracking.

The list shows up to 15 stops or stations, closest first. The radius narrows the search, but when fewer than 15 results fall inside it, the app falls back to the nearest 15 overall so you do not get an empty list. In MTR mode the page also lists every MTR line and its stations; Light Rail mode lists every route and its stations. Tap a row or map pin to open it in Stops.

If location is denied, unavailable, times out, or the browser has no geolocation support, the page explains what happened. Location is read in the browser for distance and map display.

## Saved

Saved has two tabs: Favorites and Recent.

### Favorites

Favorites can hold bus stops, grouped stops, Contains searches, bus routes, MTR stations, and Light Rail stations. They live in local browser storage. The list holds up to 200 items. When it is full, the oldest unpinned favorite drops off first. The screenshots here use example favorites and a sample group.

At the top of Favorites:

- The search box filters by title, mode, route number, or group name.
- Group chips appear once you have groups and filter by **All**, a group, or **Unassigned**.
- Pinned items sit in their own section above unpinned items.

To reorder items, drag the handle at the left of a row. Sections longer than 30 items switch to **Move up** and **Move down** buttons instead. The handle also works from the keyboard with the up and down arrows.

The three-dot menu on a favorite lets you pin or unpin it, assign it to a group, or delete it. Bus stop favorites show route badges under the title.

![Saved example favorites with a pinned station, group chips, and the three-dot menu open showing Unpin, Assign to group, and Delete](docs/screenshots/saved-favorites.png)

Open **Groups** to add a group by name, rename it, or delete it. Deleting a group leaves its favorites in place as unassigned. **View stops** shows the saved bus stops in that group with their arrivals; **Open in Stops** loads them together on a stop board.

![Saved favorites with the Groups panel open, showing the add group field and a Commute group with view, open in Stops, rename, and delete buttons](docs/screenshots/saved-groups.png)

### Recent

Recent keeps up to 12 items you opened, grouped into Today, Yesterday, This week, and Earlier. Click an item to reopen it, or use **Clear** to empty the list.

![Recent tab grouped by day with an Admiralty station, an Argyle Centre stop, and a Central station entry](docs/screenshots/saved-recent.png)

## Settings

Settings uses tabs on desktop and expandable cards on a phone.

**Appearance** picks Light, Dark, or System. System follows the device and is the default.

**Language** picks EN, Traditional Chinese, or Simplified Chinese. Traditional Chinese is the default. Bus mode supports all three; MTR and Light Rail support English and Traditional Chinese only, so the Simplified Chinese button is disabled there. Switching into MTR or Light Rail while Simplified Chinese is active switches back to Traditional Chinese.

**Auto Refresh** picks Off, 10s, 15s, 30s, or 60s. The default is 60s. It controls how often results update in Stops and selected route data in Routes. Polling pauses while the browser tab is hidden. Off loads once and leaves updates to the refresh buttons.

**Route information** picks **Prefer KMB** or **Prefer Citybus** for jointly operated routes. It changes which operator's details, labels, and badge colors lead on those routes. The default is Prefer KMB.

**Stop order** picks which company's stops appear first in the bus stop list, or **No preference**. The default is KMB first.

**Nearby** sets the default search radius, 0.5 to 5 km in 0.25 km steps. The default is 2 km.

**Timetable detail** runs from level 1 (**Least**) to level 5 (**Most detailed**), default level 3. Level 5 lists every GTFS frequency window. Level 1 merges each continuous block of service into one span showing the shortest to longest headway, while keeping real breaks.

**Saved data** shows your favorite and recent counts and provides:

- **Export** downloads favorites as `timoeta-favorites.json`.
- **Import** reads a favorites JSON file and replaces the current favorites. Invalid entries are skipped, valid ones are kept up to the 200 cap, and the message reports how many were kept or skipped.
- **Clear search history** and **Clear all favorites** ask for a second click to confirm.

![Settings with the Saved data tab selected, showing counts and the Export, Import, and clear buttons](docs/screenshots/settings-saved-data.png)

The export contains the favorite items, their pin flags, and group IDs. The group definitions themselves stay in the browser, so groups created on another device are not recreated by an import.

**Storage** has two reset actions:

- **Clear cached timetables** deletes downloaded stop and schedule data from the device. It downloads again next time.
- **Reset all settings** puts appearance, language, auto-refresh, nearby radius, timetable detail, route information, and stop order back to defaults. Favorites and recent items are left alone.

**About** shows the app version and data sources.

## Sharing links

The address bar updates as you move around, so copying the URL gives someone the same view. The URL records mode, tab, stop or station, and route filter.

| Parameter | Meaning                                                                                     |
| --------- | ------------------------------------------------------------------------------------------- |
| `m`       | Mode: `kmb`, `mtr`, or `lrt`. Left out for the default `kmb`.                               |
| `v`       | Tab: `routes`, `stops`, `nearby`, `saved`, or `settings`. Left out for the default `stops`. |
| `km`      | Bus query type: `stop`, `stops`, or `contains`                                              |
| `ks`      | Bus stop ID for `stop` queries                                                              |
| `kss`     | Comma-separated bus stop IDs for `stops` queries                                            |
| `kq`      | Text for `contains` queries                                                                 |
| `kr`      | Bus route number text filter                                                                |
| `ke`      | Comma-separated exact route variant keys                                                    |
| `ms`      | MTR station code                                                                            |
| `ls`      | Light Rail station ID                                                                       |

Examples:

- `https://eta.hkjc.uk/?m=mtr&v=stops&ms=ADM`
- `https://eta.hkjc.uk/?m=lrt&v=stops&ls=...`
- `https://eta.hkjc.uk/?m=kmb&v=stops&km=stop&ks=...&kr=40`

Language and auto-refresh are not written to links and are ignored if present, so opening a link will not change the recipient's saved settings. Old `l`, `ar`, and `rfm` parameters are ignored as well.

## Common questions

**Is it free?**
Yes. The code is open source under the GNU General Public License v3.0.

**Which bus operators are included?**
KMB and LWB come from the official KMB stop-eta endpoint. Citybus, NLB, GMB, and LRT feeder routes come from `hk-bus-eta`. Joint routes show both operators.

**Where do fares and timetables come from?**
Timetables, fare sections, by-stop fares, joint routes, and the LWB split are compiled from the Transport Department headway GTFS feed at build time. Stop boards also fall back to `hk-bus-eta` stop-to-terminus fares when no compiled matrix applies. If a route has no data, the app leaves the fare or timetable blank instead of guessing.

**Why is the fare different with Holiday fares on?**
Some routes have separate holiday fares. The toggle previews them. On Sundays and listed public holidays the app turns holiday fares on automatically.

**Why does a route have no timetable?**
The Transport Department feed does not cover every route or service variant. When a route is missing there, the timetable dialog says so.

**Why do some routes have no notices?**
Notices come from the KMB/LWB feed only. Joint routes with a KMB-family operator show them; Citybus, NLB, and GMB routes do not.

**Does it work offline?**
Not for live arrivals. The app installs as a PWA and caches its shell and static assets, so the interface can open without a connection and downloaded static data may still appear, but live ETAs need internet access.

**Where is my data kept?**
Favorites, recent items, and settings are in local browser storage. Cached stops and schedules are in browser storage. Location stays in the browser for Nearby. Nothing syncs between devices automatically; use Export and Import for favorites.

**How many favorites and recents can I keep?**
200 favorites and 12 recent items.

**Why is Simplified Chinese greyed out in MTR or Light Rail?**
Those feeds only provide English and Traditional Chinese.

**What do UP and DOWN mean for MTR?**
They are the two directions in the MTR schedule feed. Expand a line card on a station board to see both directions, destinations, and platforms.

**Why does Light Rail show Stopped?**
The Light Rail feed marks services that are stopped or not taking passengers.

## If something is not working

- **No search results**: check spelling, try a shorter part of the name, search in the other language, or use a stop, station, or route code. For bus stops, try Contains search once you have three characters.
- **Arrivals not updating**: check the connection, check that Auto Refresh is not Off, and press the refresh button in the results header. Hidden tabs stop polling, so return to the tab to resume.
- **Nearby is empty**: allow location permission, press Enable location or Refresh location, widen the radius, and try again near a window or outdoors.
- **Favorites gone**: check that you are in the same browser and profile, and that site data was not cleared. Private windows may drop local storage when they close. Import a backup if you have one.
- **Timetable, fare, or notices missing**: the feed may not cover that route, or the snapshot may need reloading. Open Settings > Storage > Clear cached timetables and reopen the route.
- **Map missing**: check the connection and reload. The map assets are served from the same site. If only the route line is missing, the app falls back to straight lines between stops.
- **A setting seems stuck**: use Settings > Storage > Reset all settings. Saved favorites stay in place.
- **Old browser**: Chrome, Firefox, Safari, and Edge all work. Internet Explorer does not. Very old browsers may lack Web Workers, geolocation, or modern CSS support. Privacy modes that block local storage will stop favorites and settings from saving.

## Data sources and credits

- Bus routes, stops, and several operators' ETAs: `hk-bus-eta`
- KMB and LWB live ETAs: `data.etabus.gov.hk`
- MTR schedules: `rt.data.gov.hk`
- Light Rail arrivals and routes: `hk-bus-eta` and Light Rail open data
- Timetables, fares, joint routes, and the LWB split: Transport Department headway GTFS feed, compiled at build time
- Route geometry: hkbus route-waypoints dataset, with OSRM as fallback
- Route notices: KMB and LWB notice feed through a same-origin proxy
- Map data: OpenStreetMap contributors, © OpenStreetMap contributors, under the Open Database License

Where government open data is redistributed, the source is acknowledged as required by the DATA.GOV.HK terms of use: 資料來源：資料一線通 (Source: DATA.GOV.HK).

MapLibre GL JS, `pmtiles`, and `@protomaps/basemaps` are bundled under their BSD-3-Clause licenses. See each project's repository for the full license text and copyright notice.

## Help and license

Source code and issue tracker: https://github.com/timothy0509/eta

TimoETA version 0.1.0. Last updated January 2027.

GNU General Public License v3.0. See [LICENSE](LICENSE) for the full text.
