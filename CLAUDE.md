# AccessPath — Project Context

Shared source of truth for all four developers and their Claude Code instances.

## 1. Project overview

- Application name: AccessPath
- Repository name: accessible-finding
- Event: WiCS Vibe-Code-a-Thon 2026
- Project theme: Hack to the Future
- Team size: Four developers
- Development environment: Next.js, TypeScript, React, Tailwind CSS, shadcn/ui
- Map technology: Leaflet / React Leaflet
- Geographic scope: UBC Vancouver campus

AccessPath is a personalized accessibility-aware pedestrian navigation application that helps people with different mobility requirements find routes that suit their individual needs rather than simply recommending the shortest possible route.

The application uses real OpenStreetMap pedestrian data and supplementary UBC GIS accessibility information.

## 2. Problem statement

Traditional navigation applications primarily optimize for travel distance or travel time. However, the shortest route may not be the most suitable route for someone using a wheelchair, recovering from an injury, experiencing limited mobility, pushing a stroller or having difficulty walking uphill.

Accessibility is not binary. Two routes can both be step-free while having significantly different levels of physical difficulty.

AccessPath addresses this by allowing users to personalize routing according to their mobility preferences and acceptable travel distance.

**The best route is not necessarily the shortest route. It is the route that best suits the individual within their acceptable constraints.**

## 3. Primary use case — The two-ramp problem

This is the central use case and should guide all implementation decisions. A person travels between two buildings on UBC campus via one of two routes:

| | Route A — shorter, steeper | Route B — longer, gentler |
|---|---|---|
| Total distance | 100 m | 125 m |
| Ramp gradient | 9% | 5% |
| Stairs | None | None |
| Effort | Greater | Less on the ramp |

A traditional shortest-path algorithm recommends Route A. A person with limited mobility may prefer Route B. AccessPath lets the user specify how much additional distance they accept and how strongly they prefer gentler slopes:

- With a maximum detour of 30% and sufficient slope sensitivity, recommend Route B if its calculated accessibility cost is lower.
- With a maximum detour of 10%, Route B falls outside the allowance, so recommend Route A if it satisfies all hard constraints.
- If Route A violates a hard accessibility restriction, it must not be recommended simply because Route B exceeds the detour allowance. Hard restrictions take priority.
- If slope sensitivity is zero and other preferences are equal, prioritize the shortest feasible route.
- Different users may receive different recommendations between the same two locations.

Explain recommendations in human-readable language, e.g. "Travel 25 metres farther to use a gentler route that better matches your mobility preferences."

**IMPORTANT:** The 9% and 5% gradients are hypothetical. Our datasets contain relative slope-related cost factors, not verified gradient percentages. Never present these example gradients as actual UBC measurements.

## 4. Target users

Manual wheelchair users, powered wheelchair users, people with temporary injuries, people with limited mobility, people using walkers or crutches, people pushing strollers, and anyone who prefers gentler routes.

Do not assume all users within a group have identical requirements. Mobility profiles must be customizable.

## 5. Core MVP features

1. Interactive UBC campus map.
2. Start and destination selection.
3. Real pedestrian routing using OpenStreetMap data.
4. Shortest feasible route calculation.
5. Personalized accessibility-weighted route calculation.
6. Stair avoidance.
7. Configurable slope sensitivity.
8. Preference for smooth or paved surfaces.
9. Maximum acceptable additional travel distance.
10. Comparison between shortest and recommended routes.
11. Human-readable recommendation explanations.
12. Clear representation of unknown accessibility information.
13. Graceful handling when no suitable route exists.

Stretch features, only after the core MVP works: temporarily blocked pathway simulation and rerouting, accessible entrance markers, resting point and bench markers, slope difficulty overlays, mobility profile presets, locally persisted preferences.

Do not implement authentication, databases, payments, citywide navigation, indoor navigation or external LLM integrations.

## 6. Existing datasets

All raw datasets are in the root `data/` directory.

| File | Purpose |
|---|---|
| ubc-pedestrian-network.json | Main OSM pedestrian routing network |
| ubc-accessibility-features.json | Additional accessibility attributes, barriers, entrances and kerbs |
| ubc-slope-barriers.geojson | First 2,000 UBC slope-related line features |
| ubc-slope-barriers-part2.geojson | Remaining 566 UBC slope-related line features |
| ubc-slope-sample.json | Reference sample for understanding the slope dataset schema |
| ubc-steep-routes.geojson | Supplementary steep route information (13 features, `STAIRS=Steep`, `SLOPE=null`; matched to edges as `steepSource` provenance only) |

Verified findings: 9,658 OSM nodes; 2,673 OSM ways; 184 ways tagged `highway=steps`; 1,970 ways with surface information; zero missing OSM node references; 2,566 unique UBC slope records; zero duplicate slope OBJECTIDs.

Slope attribute distribution: `Attr_Slope = 2`: 1,966 · `Attr_Slope = 4`: 478 · `Attr_Slope = 8`: 122.

- UBC slope attributes are **relative routing cost factors**, not 2%, 4% or 8% gradients.
- The absence of a slope attribute does not mean a path is flat.
- Do not interpret `STAIRS=Steep` in the steep-routes dataset as a physical staircase.
- OSM network nodes carry no tags; barrier and kerb data comes only from the accessibility file.

## 7. System architecture

**Data processing layer** — parse raw OSM datasets; merge accessibility attributes by exact OSM ID; construct the pedestrian graph; calculate distances; spatially match UBC slope features to edges; preserve provenance and unknown values; produce `CampusGraph`.

**Routing layer** — receive `CampusGraph`, start node, destination node and `RoutingPreferences`; apply hard constraints; calculate shortest feasible and accessibility-weighted routes; enforce the maximum detour; return `RoutingResult` and route statistics.

**Map layer** — render the campus map; start/destination markers; interactive location selection; recommended and alternative route geometries; relevant accessibility information.

**Presentation layer** — application state; mobility preference controls; route comparisons; recommendation explanations; complete interface composition.

All routing must be deterministic. An LLM is not required to calculate or recommend routes.

## 8. Shared technical contracts

The source of truth for TypeScript interfaces is `lib/types.ts`. Preserve `GraphNode`, `GraphEdge`, `CampusGraph`, `RoutingPreferences`, `RouteResult` and `RoutingResult`. Do not independently redefine them. Changes must be coordinated with all four developers. Optional metadata fields may be added; existing fields must not be renamed and no new required fields may be introduced.

Conventions:

- All distances are in metres.
- Processed coordinate arrays use `[latitude, longitude]`. Raw GeoJSON uses `[longitude, latitude]` and must be converted.
- Graph edges are directed. Reverse edges are generated wherever pedestrian travel is permitted.
- Edge IDs are unique and deterministic.
- `slopeFactor` is 2, 4, 8 or `null` (unknown).
- `slopeSensitivity` ranges from 0 to 1. `maxDetourPercent` ranges from 0 to 100.
- Unknown data must remain explicitly unknown.

Contracts:

```ts
loadCampusGraph(): Promise<CampusGraph>                               // lib/data-loader.ts
calculateRoutes(graph, startId, endId, preferences): RoutingResult   // lib/routing.ts
```

### Data layer integration contract

**Setup after every clone (required).** The generated files are gitignored and are a runtime dependency. Without them, `loadCampusGraph()` throws a message naming the command, and `/api/campus-graph` returns HTTP 503.

```bash
node scripts/preprocess-data.ts                                 # Node >= 23.6 (native TS)
node --experimental-strip-types scripts/preprocess-data.ts      # Node 22.6 – 23.5
```

The script takes about 0.5 s and needs no packages. It reads the six files in `data/` and writes three files to `data/processed/`: `campus-graph.json` (7.8 MB), `campus-places.json` and `graph-stats.json` (validation report). Output is deterministic apart from `generatedAt`. Rerun it after any change to `data/` or to the script. The Next.js server needs Node ≥ 22.3.

**`lib/data-loader.ts`** (works in server and client code; results are memoised and retried after a failure)

```ts
loadCampusGraph(): Promise<CampusGraph>      // server: reads disk · browser: GET /api/campus-graph
loadCampusPlaces(): Promise<CampusPlace[]>   // server: reads disk · browser: GET /api/campus-graph?part=places
interface CampusPlace { id: string; name: string; kind: string; lat: number; lon: number;
                        nodeId: string; snapDistance: number; wheelchair?: string }
```

`CampusPlace` holds 79 observed OSM features: buildings, tagged entrances, bus stops and amenities. Each `nodeId` is already snapped to the main walkable component, at most 150 m away.

**API** (`app/api/campus-graph/route.ts`): `GET /api/campus-graph` returns `CampusGraph` JSON; `GET /api/campus-graph?part=places` returns `CampusPlace[]`. It returns 503 with `{ error }` if the files are missing. Responses are cached in memory, are not compressed, and are for local use only.

**`lib/graph.ts`**

```ts
indexGraph(graph): { nodeById, edgeById, outgoing /* non-blocked edges, stairs included */, mainComponent: Set<string> }
nearestWalkableNode(index, lat, lon, { maxDistanceM = 75, mainComponentOnly = true }?): { node: GraphNode; distance: number } | null
```

**`CampusGraph` semantics** (types are in `lib/types.ts`):
- `nodes` and `edges` arrays. Every physical segment has two directed edges, `…-f` and `…-r`.
- **Blocked edges stay in the graph** with `blocked: true` and a `blockedReason`. Routing must skip them. Reasons are `foot=no|private`, `access=no|private` (without a `foot` permission), `sidewalk=separate` (a road whose sidewalks are mapped as separate ways), and impassable barriers: a gate that is locked or private, a fence, a wall. A `oneway:foot` reason marks a direction pedestrians can't take; none exists in the current data. Motor-vehicle `oneway` is never applied to pedestrians.
- **IDs:** OSM nodes are `n{osmId}`; slope split points are `w{wayId}-{i}-s{k}`; edges are `w{wayId}-{i}[.{piece}]-f|r`. All IDs are deterministic.
- **`stairs`:** true only for `highway=steps`. `surface` and `wheelchair` are raw OSM values or `null`.
- **`slopeFactor`:** 2, 4, 8 (UBC relative cost) or `null` = unknown, never flat. `slopeSource` is `ubc-slope-barriers:OBJECTID=…` or `null`.
- **Optional edge metadata:** `wayId`, `highway`, `name`, `incline` (raw OSM, flipped on reverse edges), `stepCount`, `handrail`, `blockedReason`, `steepSource` (`ubc-steep-routes:OBJECTID=…`; it is not a factor and does not mean stairs).
- **Optional node metadata:** `barrier`, `kerb`, `wheelchair`. Kerbs never block an edge.

**Data facts that affect routing:**
- 67 walkable segments are tagged `wheelchair=no`, a likely hard constraint for wheelchair profiles.
- 10 walkable nodes have `kerb=raised`.
- 19 pedestrian plazas are mapped as areas, so routes follow their perimeter.
- Edges can be up to 280 m long.
- About 94% of walkable distance has `slopeFactor === null`.

Current graph: 10,458 nodes, 23,900 directed edges, 1,007 slope-matched segments (7.8 km), 98% of walkable nodes in the largest component.

### Demonstration pairs (verified with the production `calculateRoutes`)

These results come from the production `calculateRoutes` and are covered by tests on the real graph in `__tests__/routing.test.ts`, which assert the behaviour rather than fixed numbers. **Nothing is hardcoded.** "4/8" is `steepDistance`: distance on known factor-4 or factor-8 segments.

Base preferences: `{ avoidStairs: true, preferPaved: false, penalizeUnknown: false, slopeSensitivity: 1, maxDetourPercent: 30 }`. Then vary `maxDetourPercent` to 10 and `slopeSensitivity` to 0.

| # | Start → destination (node, [lat, lon]) | Shortest | Personalized (s=1, 30%) | s=1, 10% | s=0 |
|---|---|---|---|---|---|
| **1 (main)** | Djavad Mowafaghian Centre for Brain Health `n12674021417` [49.2644281, -123.2447449] → Swing Space Building `n1149427664` [49.2628941, -123.2542753] | 988 m · 4/8: 97 m (Stores Rd / Biological Sciences Rd; 71 m also UBC steep-flagged) · unknown 79% | 1,125 m (+13.8%) via University Blvd · 4/8: 0 m · unknown 89% | 989 m (≈ shortest) | shortest |
| 2 | Frederic Wood Theatre `n677177245` [49.2678556, -123.2570651] → Millennial Time Machine `n5470278437` [49.2675927, -123.2546515] | 338 m · 4/8: 18 m (Mathematics Rd) · unknown 88% | 384 m (+13.8%) via Crescent Rd / Main Mall · 4/8: 0 m · unknown 98% | shortest | shortest |
| 3 | Swing Space Building `n1149427664` → Tim Hortons `n7418077158` [49.2600816, -123.2483847] | 638 m · 4/8: 38 m · unknown 90% | 728 m (+14.1%) · 4/8: 0 m · unknown 93% | 701 m (+9.8%; 10 m at factor 4/8) | shortest |

With `penalizeUnknown: true`, pairs 1 and 2 keep the alternative (pair 2 only narrowly: cost 485 vs 488); pair 3 falls back to a 639 m variant of the shortest route. For pair 3 at a 10% cap, a 701 m route (+9.8%, 10 m at factor 4/8) is recommended instead. All routes are step-free.

### Routing engine notes (`lib/routing.ts`)

- `calculateRoutes(graph, startId, endId, prefs): RoutingResult`. The graph's directed edges are used as-is, so a blocked direction stays blocked. Adjacency is cached per graph object, and `edge.blocked` is read at query time, so a blocked-path simulation can toggle it in place.
- **Hard constraints** (never relaxed): `blocked`; and with `avoidStairs`, both `stairs` and `wheelchair === "no"` (`avoidStairs` stands in for the step-free profile). If nothing satisfies them, every field is null.
- **Preference cost** (`weightedCost`, used for ranking):
  - Known slope: `distance × (1 + s × (factor − 1))`.
  - Unknown slope: `distance × (1 + 0.25 × s)` with `penalizeUnknown`, otherwise just `distance`.
  - With `preferPaved`: ×1.3 on known non-paved surfaces and ×1.15 on unknown surfaces.
  - `slopeSensitivity` is clamped to [0, 1].
- **Selection:** candidates are found with several weight profiles but ranked only by the user's own cost, within `shortest × (1 + maxDetourPercent/100)`. `recommended` is the same object as `shortest` (`===`) unless another route is genuinely cheaper. `alternatives` holds up to 3 other routes within the budget, cheapest first, never repeating the other two.
- **`RouteResult` stats:**
  - `steepDistance` is distance on known factor ≥ 4; factor 2 is not called steep.
  - `unknownSlopeDistance` is distance with no slope data.
  - `pavedDistance` uses the paved set exported as `PAVED_SURFACES` from `lib/route-stats.ts`.
  - `coordinates` holds one point per node, in `[lat, lon]`.
- **For explanations:** `compareRoutes(shortest, recommended)` in `lib/route-stats.ts` returns `extraDistance`, `extraDistancePercent`, `steepDistanceAvoided`, `stairsAvoided`, `pavedDistanceGained`, the unknown-slope percentages, `moreUnknownSlope` and `costReductionPercent`. When `moreUnknownSlope` is true, the UI must say the route is not confirmed to be gentler.
- **Speed:** 4–100 ms per call on the real graph. Tests: `npx vitest run`.

> **Limitation. Show this in the UI and say it when presenting.** The personalized route avoids **known** high slope-cost segments, but it has **more distance with no slope data** (for example, 79% → 89% unknown). It is not guaranteed to be gentler, and nothing here certifies wheelchair accessibility. Say "avoids known steeper segments", not "gentler" or "accessible", and always show the share of unknown slope.

## 9. Routing algorithm principles

First apply hard accessibility constraints, for example: explicitly blocked edges; staircases when stair avoidance is enabled; explicit pedestrian access restrictions; known incompatible physical barriers; known wheelchair restrictions when applicable to the selected mobility requirements. Never silently relax a hard accessibility constraint.

Calculate the shortest feasible route after applying hard constraints, then evaluate accessibility-weighted alternatives.

For an edge with a known slope factor, the conceptual slope-related cost is:

```
edgeCost = distance × (1 + slopeSensitivity × (slopeFactor - 1))
```

Additional penalties may be applied for rough surfaces and unknown accessibility information. Unknown slope information must receive separate uncertainty handling rather than being treated as a verified flat path.

```
maximumDistance = shortestFeasibleDistance × (1 + maxDetourPercent / 100)
```

Generate candidate routes with different weighting configurations and compare their actual distances and accessibility costs. Select the best candidate that satisfies the hard constraints and maximum detour allowance. Evaluate candidate quality using the original user preferences, regardless of the weights used to generate each candidate.

The candidate-based implementation is a heuristic. Do not claim that it guarantees the globally optimal distance-constrained route. If no better alternative is available, the shortest feasible route can also be the recommended route. If no feasible route exists, return an appropriate no-route result.

## 10. Team responsibilities and file ownership

**Developer 1 — Data engineering and integration** (branch `feature/data-graph`): `scripts/preprocess-data.ts`, `lib/graph.ts`, `lib/geo.ts`, `lib/data-loader.ts`, `app/api/campus-graph/route.ts`, generated graph data, initial shared `lib/types.ts`, `CLAUDE.md`. Graph generation, geographic matching, data validation and overall integration.

**Developer 2 — Routing engine** (branch `feature/routing-engine`): `lib/routing.ts`, `lib/priority-queue.ts`, `lib/route-stats.ts`, routing tests. Dijkstra, accessibility cost calculations, detour enforcement and route statistics.

**Developer 3 — Interactive map** (branch `feature/interactive-map`): `components/access-map.tsx`, `components/map-legend.tsx`, map-specific helpers and styling. Map rendering, location selection, route polylines and overlays.

**Developer 4 — UI/UX and dashboard** (branch `feature/ui-dashboard`): `app/page.tsx`, `components/navigation-sidebar.tsx`, `components/preferences-panel.tsx`, `components/route-comparison.tsx`, `components/route-explanation.tsx`, `app/globals.css` if necessary. Layout, user controls, state management, route explanations and component composition.

Work primarily within your assigned files. Do not modify other developers' files without coordination.

## 11. Visual design direction

Polished, modern navigation application: map-first interface with a large interactive map; compact preference sidebar; dark slate or neutral surfaces; teal or emerald primary accent; clean typography; accessible colour contrast; clear visual hierarchy; minimal decoration; responsive design.

The recommended route must be visually prominent. The shortest route must remain distinguishable using a different colour **and** line style. Never rely exclusively on colour to communicate accessibility information. No marketing landing page is required.

## 12. Data accuracy and safety

AccessPath is a hackathon prototype, not a certified accessibility navigation system.

- Never fabricate geographic data or slope percentages.
- Never treat missing accessibility information as proof of accessibility.
- Never guarantee wheelchair accessibility based solely on incomplete mapping data.
- Distinguish observed attributes, inferred information and unknown values.
- Clearly communicate data limitations.
- Preserve OpenStreetMap attribution and applicable ODbL requirements.
- UBC GIS redistribution permissions remain unconfirmed. Keep restricted or unverified data and derived distributable outputs out of public releases until permissions are resolved. Never place generated graph data in `public/`. Note: the raw UBC files are already in commit `0e97b19` on the public `origin/main`; Developer 1 is tracking this.

## 13. Development rules

- Build incrementally and prioritize a working end-to-end application.
- Do not block independent workstreams unnecessarily. Use temporary test fixtures where another developer's implementation is not ready, and remove temporary mock data from the final integrated application.
- **Package manager: npm** (`package-lock.json` is the only lockfile; `pnpm-lock.yaml` was removed). Install with `npm ci`; the committed `.npmrc` sets `legacy-peer-deps=true` because some boilerplate packages declare React 18 peer ranges. Map dependencies: `leaflet`, `react-leaflet`, `@turf/turf`, `@types/leaflet`. Avoid other dependency changes without coordination.
- Do not perform unrelated refactoring. Keep components and algorithms modular.
- Do not automatically commit, push or merge without developer approval.
- Run relevant tests and verify the production build.
- Report blockers immediately. Prioritize functionality over stretch features.

## 14. Definition of success

Demonstrate two real campus locations and show how changing a user's mobility preferences results in a different route recommendation, with actual calculated route statistics and a clear explanation of the trade-off.

**Same destination. Different mobility needs. Different recommended route.**

A simple, reliable demonstration is more important than numerous unrelated features.
