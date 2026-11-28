# AccessPath

**Live Demo**: https://vc6jq3kg-3000.usw2.devtunnels.ms

**Campus navigation, on your terms.**

AccessPath is a walking-route planner for the UBC Vancouver campus that recommends routes based on how you move, not just on distance. You choose a start and a destination, tell AccessPath how much you care about slopes, whether you need to avoid stairs, and how much farther you are willing to walk, and it compares the shortest feasible route with a personalized recommendation and explains the trade-off in plain language.

It runs on real data: the OpenStreetMap pedestrian network for UBC, OpenStreetMap accessibility attributes, and UBC campus GIS slope data, processed into a routable graph of 10,458 nodes and 23,900 directed edges.

Built at the **WiCS Vibe-Code-a-Thon 2026** at UBC (theme: *Hack to the Future*).

### What makes it different

Conventional navigation apps optimize for the fastest or shortest route and treat accessibility, when they handle it at all, as a single on/off switch. AccessPath treats accessibility as a set of trade-offs that differ from person to person:

- **Hard limits are respected, never relaxed.** If you avoid stairs, no route with mapped stairs is ever shown, even if that means no route exists.
- **Soft preferences are weighed against distance.** A longer route is only recommended when it is genuinely better for *your* preferences *and* stays within the extra distance you said you would accept.
- **Missing data is shown, not hidden.** Paths with no slope information are labelled unknown, never assumed flat, and every comparison reports how much of each route lacks slope data.

---

## The Problem

The shortest route between two buildings is not always the most suitable one.

For someone using a manual wheelchair, recovering from an injury, using a walker, pushing a stroller, or who simply finds hills difficult, a short route with a steep ramp or a flight of stairs can be much harder than a slightly longer route on gentler ground. A gravel shortcut may be fine for one person and impassable for another.

Accessibility is also not binary. Two routes can both be step-free and still differ a lot in physical effort. And people differ in how far they are willing to go to avoid a hill: one person may accept a 30% longer walk, another only 10%.

Most navigation tools cannot express any of this. They answer "what is the shortest path?" when the real question is "what is the best path *for me*, within limits I choose?"

## Our Solution

AccessPath turns campus navigation into a personalized decision:

1. **You set your constraints and preferences:** avoid stairs (hard limit), slope sensitivity (0–100%), maximum acceptable extra distance (0–100%), preference for paved surfaces, and preference for paths with known slope data.
2. **AccessPath computes the shortest feasible route** that satisfies your hard limits.
3. **It searches for alternatives** that score better under your preferences, and discards any that exceed your extra-distance limit.
4. **It recommends the best candidate and explains why**, e.g. *"Walk 137 m farther (+13.8%) to avoid 97 m of known steeper segments."* If nothing better fits your limit, the shortest feasible route is the recommendation.

The same two locations can produce different recommendations for different people. That is the point.

---

## Key Features

| Feature | Description |
|---|---|
| **Interactive campus map** | Leaflet map of UBC with OpenStreetMap tiles, start/destination pins, zoom/pan, and automatic fitting of both routes and markers into view. |
| **79 searchable campus locations** | Buildings, landmarks, cafés and services, bus stops and mapped entrances from OpenStreetMap, each pre-snapped to the walkable network. Searchable from the location pickers. |
| **Select on the map** | Pick a start or destination by clicking near any path; clicks snap to the nearest walkable node (within 75 m) in the main connected network. |
| **Personalized routing** | A deterministic, accessibility-weighted routing engine built on Dijkstra's algorithm (see [How It Works](#how-it-works)). |
| **Slope sensitivity** | 0% = distance only; 100% = strongly avoid known steeper segments. Plain-language labels explain each level. |
| **Maximum extra distance** | Caps how much longer than the shortest feasible route a recommendation may be. |
| **Stair avoidance** | Hard constraint: excludes every mapped staircase, and also excludes paths explicitly tagged `wheelchair=no`. |
| **Paved surface preference** | Penalizes known non-paved surfaces (gravel, dirt, etc.) and, more lightly, paths with no surface information. |
| **Prefer known slope data** | Adds a small uncertainty penalty to paths whose slope has not been assessed. |
| **Route comparison** | Side-by-side cards for the recommended and shortest feasible routes: distance, extra distance, known steeper distance, stairs, share of the route with no slope data, and an estimated walking time. |
| **Alternative routes** | Other candidate routes within your extra-distance limit can be shown on the map with a toggle. |
| **Recommendation explanations** | A one-sentence explanation generated from the calculated route statistics, plus a warning when the recommended route has more unknown slope than the shortest one. |
| **Path closure simulation** | Close a path segment on the map (e.g. construction) and routes recalculate around it; closures can be reopened individually or all at once. |
| **One-click demo** | "Try a demo route" loads a validated real-data scenario, with quick toggles for the extra-distance limit and slope sensitivity. |
| **Data transparency** | A built-in "Data sources & limitations" panel; unknown slope is never displayed as flat or safe. |

---

## How It Works

```mermaid
flowchart LR
    A["Raw datasets<br/>OSM pedestrian network<br/>OSM accessibility features<br/>UBC slope & steep-route GIS"] --> B["Preprocessing<br/>scripts/preprocess-data.ts"]
    B --> C["Campus graph<br/>campus-graph.json<br/>campus-places.json"]
    C --> D["/api/campus-graph<br/>loadCampusGraph()"]
    D --> E["Routing engine<br/>calculateRoutes()"]
    E --> F["Comparison &amp; explanation<br/>compareRoutes()"]
    E --> G["Leaflet map<br/>AccessMap"]
    F --> H["AccessPath UI"]
    G --> H
```

### 1. Data preprocessing (one-time, ~0.5 s)

`scripts/preprocess-data.ts` turns the raw datasets into a routable graph:

- **Graph construction.** Every pair of consecutive OSM nodes on a way becomes a segment with a great-circle length in metres. Each segment yields two **directed** edges (`…-f`, `…-r`) with deterministic IDs.
- **Pedestrian restrictions.** Edges are marked `blocked` (and kept with a `blockedReason`) for `foot=no/private`, `access=no/private` without a foot permission, roads whose sidewalks are mapped as separate ways, and impassable barriers (locked or private gates, fences, walls). Motor-vehicle one-way rules are never applied to pedestrians.
- **Accessibility attributes.** Stairs, surface, wheelchair, incline, step count and handrail tags are merged from the OSM accessibility dataset by exact OSM ID. Kerb and barrier information is attached to nodes.
- **Slope matching.** The 2,566 UBC slope line features are matched to OSM segments using a 20 m grid spatial index and conservative geometric rules: both endpoints within 5 m, direction within 20°, at least 60% overlap, and rejection when two candidate paths are similarly close. Segments are split so a slope class applies only to the portion that actually overlaps. Unmatched paths keep `slopeFactor: null` (unknown).
- **Named places.** 79 named OSM features (buildings, entrances, bus stops, amenities) are snapped to the largest connected component of the walkable network.

### 2. Accessibility-weighted routing

`lib/routing.ts` exposes `calculateRoutes(graph, startId, endId, preferences)`.

**Hard constraints** are applied first and are never relaxed: blocked edges are always excluded; with *Avoid stairs*, stairs and `wheelchair=no` edges are excluded too. If no route satisfies them, the engine returns no route rather than a non-compliant one.

**Edge cost** under the user's preferences, where `s` is slope sensitivity (0–1):

| Edge | Cost |
|---|---|
| Known slope class `f` (2, 4 or 8) | `distance × (1 + s × (f − 1))` |
| Unknown slope | `distance`, or `distance × (1 + 0.25 × s)` with *Prefer known slope data* |
| Surface (with *Prefer paved*) | × 1.3 for known non-paved, × 1.15 for unknown surface |

The unknown-slope penalty is deliberately smaller than the mildest known slope class, so routes are not pushed onto mapped slopes just because their slope is known.

**Candidate generation and selection:**

1. Run Dijkstra on pure distance to find the **shortest feasible route** and set the ceiling `shortest × (1 + maxDetourPercent / 100)`.
2. Run Dijkstra again under a dozen weight profiles (scaled and absolute slope weights, stronger/weaker unknown-slope penalties, paved preference) to **discover** distinct candidate routes.
3. **Score every candidate with the user's original preferences**, regardless of which profile found it, and discard any above the distance ceiling.
4. Recommend the lowest-cost candidate. If none is cheaper than the shortest feasible route, the shortest route is the recommendation.

This is a practical heuristic: it reliably finds meaningful alternatives on a campus-scale graph (4–100 ms per request), but it does **not** guarantee the globally optimal route under a distance constraint, which is a harder (resource-constrained shortest path) problem.

### 3. Comparison and explanation

`compareRoutes()` in `lib/route-stats.ts` derives the numbers behind every explanation: extra distance and percentage, known steeper distance avoided (slope classes 4 and 8), stairs avoided, paved distance gained, and the share of each route with no slope data. The UI only states what these numbers support.

---

## Real-World Demonstration

**Djavad Mowafaghian Centre for Brain Health → Swing Space Building**
Preferences: avoid stairs on, slope sensitivity 100%, maximum extra distance 30%.

| Metric | Shortest feasible | Personalized |
|---|---|---|
| Distance | 988 m | 1,125 m |
| Additional distance | — | 137 m (13.8%) |
| Known steeper segments (UBC slope class 4 or 8) | 97 m | 0 m |
| Stairs | 0 | 0 |
| Slope data missing | 79% of route | 89% of route |

The personalized route follows University Boulevard instead of the shorter route via Stores Road and Biological Sciences Road. 71 m of that shorter route is also flagged in a separate UBC steep-routes dataset, so two independent datasets agree on where the steeper section is.

Change the preferences and the recommendation changes:

- **Maximum extra distance 10%:** the 1,125 m route exceeds the 1,087 m ceiling, so AccessPath recommends a **989 m** route (+0.1%) that avoids 25 m of the known steeper segments.
- **Slope sensitivity 0%:** the **988 m** shortest feasible route is recommended.

None of these results are hardcoded. They are calculated live by the production routing engine from the processed data, and the behaviour is asserted by automated tests on the real graph. The personalized route avoids *known* steeper segments; because more of it has no slope data (89% vs 79%), the app explicitly says it is not confirmed to be gentler overall.

Two further validated pairs (Frederic Wood Theatre → Millennial Time Machine; Swing Space Building → Tim Hortons) are documented in [CLAUDE.md](CLAUDE.md).

---

## Data and Project Statistics

| | |
|---|---|
| Source datasets | 6 |
| Graph nodes | 10,458 |
| Directed graph edges | 23,900 |
| Named campus locations | 79 |
| Slope-matched segments | 1,007 (≈ 7.8 km) |
| UBC slope records processed | 2,566 |
| Walkable nodes in the main connected network | 97.8% |
| Automated routing tests | 43 passing |

### Datasets

| File | Source | Role |
|---|---|---|
| `ubc-pedestrian-network.json` | OpenStreetMap (Overpass API export) | Walkable paths, roads, stairs, surfaces, access tags: the routing network |
| `ubc-accessibility-features.json` | OpenStreetMap (Overpass API export) | Kerbs, barriers, entrances, wheelchair tags, named places |
| `ubc-slope-barriers.geojson` | UBC campus GIS | 2,000 slope line features with relative cost class 2, 4 or 8 |
| `ubc-slope-barriers-part2.geojson` | UBC campus GIS | Remaining 566 slope features |
| `ubc-steep-routes.geojson` | UBC campus GIS | 13 "steep" route indicators, recorded as provenance only |
| `ubc-slope-sample.json` | UBC campus GIS | Schema reference for the slope dataset |

**Attribution**

- Map data and tiles © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/).
- Slope and steep-route data: University of British Columbia campus GIS. *Source link: to be added by the team.* Redistribution permission for this data has **not** been confirmed; see [Limitations](#limitations-and-responsible-accessibility).

---

## Technology Stack

| Area | Technology |
|---|---|
| Framework | [Next.js 16](https://nextjs.org/) (App Router), [React 19](https://react.dev/), TypeScript 5 |
| UI | [Tailwind CSS 4](https://tailwindcss.com/), [shadcn/ui](https://ui.shadcn.com/) on [Radix UI](https://www.radix-ui.com/), [cmdk](https://cmdk.paco.me/) (location search), [Lucide](https://lucide.dev/) icons |
| Mapping | [Leaflet 1.9](https://leafletjs.com/), [React Leaflet 5](https://react-leaflet.js.org/), OpenStreetMap tiles, [Turf.js](https://turfjs.org/) |
| Routing | Custom TypeScript engine: binary-heap Dijkstra with multi-profile candidate generation (no external routing service) |
| Data processing | TypeScript run directly by Node.js (native type stripping), custom geometry utilities and grid spatial index, no extra dependencies |
| Testing | [Vitest](https://vitest.dev/) |
| Tooling | npm, Vercel Analytics (template integration, inactive locally), Claude Code (AI-assisted development) |

---

## Getting Started

### Prerequisites

- **Node.js 24 LTS (recommended)**, or any version ≥ 23.6. The preprocessing script uses Node's built-in TypeScript support. On Node 22.12–23.5 run it with `node --experimental-strip-types` instead.
- **npm** (bundled with Node). This project uses npm; `package-lock.json` is the only lockfile.
- An internet connection in the browser (map tiles are loaded from OpenStreetMap).

### Run locally

```bash
# 1. Clone
git clone https://github.com/bradbada/accessible-finding.git
cd accessible-finding

# 2. Install dependencies (the committed .npmrc sets legacy-peer-deps)
npm ci

# 3. Generate the processed campus graph (required, ~0.5 s)
node scripts/preprocess-data.ts

# 4. Start the development server
npm run dev
```

Open **http://localhost:3000** and click **Try a demo route**.

The raw source datasets are included in `data/`, so no separate download is needed. The processed files (`data/processed/campus-graph.json`, `campus-places.json`, `graph-stats.json`) are **generated locally and not committed**. Without them the app shows a "Campus data could not be loaded" message naming the command above. Re-run step 3 after changing anything in `data/` or the script.

### Production build

```bash
npm run build
npm start          # serves http://localhost:3000
```

### Tests

```bash
npx vitest run
```

The suite contains 43 tests: synthetic-graph tests for the priority queue, directed-edge handling, hard constraints, detour enforcement, unknown-slope handling and route statistics, plus tests on the real UBC graph covering all three demonstration pairs and performance. The real-graph tests are skipped automatically if the processed data has not been generated.

---

## Project Structure

```
accessible-finding/
├── app/
│   ├── page.tsx                  # Homepage → AccessPathApp
│   ├── layout.tsx                # Metadata, font, theme
│   ├── icon.svg                  # Favicon
│   └── api/campus-graph/route.ts # Serves the processed graph and places
├── components/
│   ├── accesspath-app.tsx        # Application shell: header, sidebar, preferences, state
│   ├── location-picker.tsx       # Searchable location selector + pick-on-map
│   ├── route-comparison.tsx      # Route cards and explanations
│   ├── access-map.tsx            # Client-only Leaflet map wrapper
│   ├── access-map-inner.tsx      # Map layers, markers, selection, path closures
│   ├── map-helpers.ts            # Route styles, snapping, edge grouping
│   ├── map-legend.tsx            # Legend and overlay toggles
│   └── ui/                       # shadcn/ui primitives
├── lib/
│   ├── types.ts                  # Shared contracts: CampusGraph, RoutingPreferences, RouteResult…
│   ├── routing.ts                # calculateRoutes(): constraints, costs, candidates, selection
│   ├── route-stats.ts            # Route statistics and compareRoutes()
│   ├── priority-queue.ts         # Binary min-heap for Dijkstra
│   ├── graph.ts                  # Graph index, main component, nearest-node snapping
│   ├── geo.ts                    # Haversine, projection and segment geometry
│   └── data-loader.ts            # loadCampusGraph() / loadCampusPlaces()
├── scripts/
│   └── preprocess-data.ts        # Raw datasets → campus graph
├── data/                         # Raw source datasets (processed/ is generated, gitignored)
├── __tests__/routing.test.ts     # Vitest suite
└── CLAUDE.md                     # Detailed technical contracts and validation notes
```

---

## Limitations and Responsible Accessibility

AccessPath is a hackathon prototype. Its recommendations are **not** certified accessible routes and must not be relied on as the only source of accessibility information.

- **Incomplete slope coverage.** About 94% of walkable path length has no slope assessment. Unknown slope is shown as unknown, never treated as flat.
- **Relative slope classes, not gradients.** UBC slope classes 2, 4 and 8 are relative routing costs. AccessPath never converts them to percentage gradients.
- **"Avoids known steeper segments" is the strongest claim we make.** A recommended route may contain unassessed slopes; when it has more unknown slope than the shortest route, the app says so explicitly. Routes are not guaranteed to be gentler, safer or wheelchair-accessible.
- **Dependent on mapped data.** Stairs, surfaces, barriers and wheelchair tags are only as complete and current as OpenStreetMap. Unmapped construction, closures, missing curb cuts or broken elevators are not known to the system.
- **Stair avoidance is the step-free profile.** It also excludes paths tagged `wheelchair=no`; there is not yet a separate wheelchair profile.
- **Walking times are estimates.** Times assume a typical 1.2 m/s pace and are not adjusted for individual mobility.
- **Heuristic routing.** Candidate generation finds good alternatives but does not guarantee the optimal route under the extra-distance limit.
- **Internet required.** Map tiles are loaded from OpenStreetMap's tile servers.
- **Data permissions.** OpenStreetMap data is used under the ODbL with attribution. Redistribution permission for the UBC GIS slope data has not been confirmed; processed outputs are kept out of the repository, and the raw UBC files should be reviewed before any public release or deployment.

---

## Future Improvements

These are ideas, not implemented features:

- **Wider slope coverage**, e.g. elevation-model-derived gradients or community surveys, to reduce unknown segments.
- **Verified entrance data:** accessible entrances, automatic doors and elevator locations linked to buildings, with routing to the right door.
- **Dedicated mobility profiles** (manual wheelchair, powered wheelchair, walker, stroller) with profile-specific hard constraints such as raised kerbs.
- **Live pathway conditions:** construction closures, elevator outages and seasonal conditions from campus facilities.
- **Exact constrained routing** (resource-constrained shortest path) to replace the candidate heuristic where needed.
- **Indoor and multi-campus routing**, and expansion beyond UBC Vancouver.
- **Usability testing** with people with disabilities to validate wording, defaults and priorities.

---

## Team and Acknowledgements

**Team** (as recorded in the repository's git history; full names to be confirmed by the team):

- Vamsi Nadella: data engineering, graph generation, routing integration
- Katja Radovic-Jonsson
- GitHub contributors: `bradbada` (repository owner), `lujainp`, `nvk2003`, `tb3nguye`, `L`

**Acknowledgements**

- WiCS (Women in Computer Science) at UBC for organizing the Vibe-Code-a-Thon 2026.
- The University of British Columbia for the campus GIS slope data.
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) for the pedestrian network, accessibility attributes and map tiles.
- The Leaflet, React Leaflet, Turf.js, Next.js and shadcn/ui open-source projects.
- AI-assisted development: the team used Anthropic's Claude (including Claude Code) for implementation, testing and documentation during the hackathon. All routing results in this README were produced by the application itself.
