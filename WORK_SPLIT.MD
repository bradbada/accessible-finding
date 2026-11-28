1. Team responsibilities
Person 1 — You
Claude Pro · Highest complexityData engineering & architecture
- Process all six datasets
- Spatially match UBC slope data
- Generate routing graph
- Define shared interfaces
- Lead final integration


Person 2
Claude · Medium–high complexityRouting intelligence
- Dijkstra's algorithm
- Accessibility constraints
- Slope-weighted costs
- Maximum detour
- Route comparison


Person 3
Claude · Medium complexityInteractive map
- Leaflet integration
- UBC campus map
- Start/end selection
- Route polylines
- Accessibility overlays


Person 4
Claude · Medium complexityUI/UX & controls
- Navigation sidebar
- Mobility preferences
- Route comparison cards
- Recommendation explanations
- Responsive design



2. What everyone is building together
Person 4 owns the sidebar; Person 3 owns the map; Persons 1 and 2 power the underlying application. Illustrative interface.
3. Shared setup — First five minutes
Do this together before everyone starts prompting Claude.

One person should fork the organizers' boilerplate and invite the remaining three as collaborators.

Each person should work on a separate branch.
Person	Git branch
You	feature/data-graph
Person 2	feature/routing-engine
Person 3	feature/interactive-map
Person 4	feature/ui-dashboard

Install the shared additional dependencies once on the main branch:
pnpm add leaflet react-leaflet @turf/turf
pnpm add -D @types/leaflet


Commit the dependency changes before everyone creates their branches.

You should also establish the shared interfaces below before splitting up.
Shared TypeScript data contract
Create lib/types.ts on the main branch.
export interface GraphNode {
  id: string;
  lat: number;
  lon: number;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  distance: number;

  geometry: [number, number][];

  stairs: boolean;
  slopeFactor: number | null;
  surface: string | null;
  wheelchair: string | null;

  blocked: boolean;
  slopeSource: string | null;
}

export interface CampusGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface RoutingPreferences {
  avoidStairs: boolean;
  preferPaved: boolean;
  slopeSensitivity: number;
  maxDetourPercent: number;
  penalizeUnknown: boolean;
}

export interface RouteResult {
  nodeIds: string[];
  edgeIds: string[];
  coordinates: [number, number][];

  distance: number;
  weightedCost: number;

  stairsCount: number;
  steepDistance: number;
  unknownSlopeDistance: number;
  pavedDistance: number;

  maxKnownSlopeFactor: number | null;
}

export interface RoutingResult {
  shortest: RouteResult | null;
  recommended: RouteResult | null;
  alternatives: RouteResult[];
}


Agree that:
- All distances are in metres.
- Coordinate arrays use [latitude, longitude] for Leaflet.
- Raw GeoJSON coordinates must be converted from [longitude, latitude].
- Slope factors are 2, 4, 8, or null for unknown.
- slopeSensitivity ranges from 0 to 1.
- maxDetourPercent ranges from 0 to 100.
- Graph edges are directed; the importer creates reverse edges where travel is permitted.
This prevents everyone's Claude from inventing different data structures.

4. Individual Claude prompts
Give each teammate their corresponding prompt. They should instruct Claude to focus only on their assigned files.
Person 1 — Your prompt: Data engineering
Target: Finish within 25–35 minutesWe are participating in a time-limited hackathon and building AccessPath, an accessibility-aware pedestrian routing application for UBC Vancouver.

I am responsible exclusively for data processing, geographic integration and graph generation. Three other developers are simultaneously implementing routing, map visualization and UI.

We are using Next.js, TypeScript, Tailwind CSS and the organizers' existing boilerplate.
Existing datasets
The data/ directory contains:
- ubc-pedestrian-network.json
- ubc-accessibility-features.json
- ubc-slope-barriers.geojson
- ubc-slope-barriers-part2.geojson
- ubc-slope-sample.json
- ubc-steep-routes.geojson
The previous audit reported:
- 9,658 OSM nodes
- 2,673 OSM ways
- 184 staircases
- 1,970 ways with surface information
- 2,566 UBC slope records across two files
- Slope-related cost factors of 2, 4 and 8
- No numerical OSM gradient measurements
Briefly verify these findings against the actual files before using them.
Responsibilities
Implement the data ingestion and graph generation pipeline.
1. Inspect the shared interfaces in lib/types.ts and preserve them.
2. Parse OSM nodes and ways.
3. Merge additional accessibility attributes by matching OSM IDs.
4. Construct graph edges between consecutive OSM nodes.
5. Calculate distances in metres.
6. Respect pedestrian access restrictions, separately mapped sidewalks, barriers and direction restrictions.
7. Identify stairs, surface types and wheelchair accessibility attributes.
8. Merge the two UBC slope files and deduplicate by OBJECTID.
9. Spatially match slope segments to OSM graph edges using metric distances, segment alignment and overlapping geometry.
10. Use conservative matching tolerances and reject ambiguous matches.
11. Preserve unknown slopes as null.
12. Apply slope classifications only to relevant overlapping portions, splitting edges where necessary or using explicitly documented conservative approximations.
13. Generate a processed CampusGraph matching the shared interface.
UBC slope factors are relative routing costs, not gradient percentages.

Do not assume that unclassified segments are flat. Do not fabricate accessibility measurements.

Prefer an efficient one-time preprocessing pipeline rather than repeating spatial matching every time the application loads.
Files I own
- scripts/preprocess-data.ts
- lib/graph.ts
- lib/geo.ts
- lib/data-loader.ts
- Generated graph data
Do not modify routing, map, UI or application page components.

Keep UBC GIS data and derived distributable outputs out of public commits or deployment until reuse permissions are confirmed. For the hackathon, support local ingestion of the files.
Validation
Report:
- Nodes and edges generated
- Missing node references
- Number and length of slope-matched edges
- Distribution of slope factors
- Number of known stair edges
- Number of unknown slope edges
- Connected components after filtering
Provide a loader that returns CampusGraph for the other developers.

We have approximately 30 minutes for this work. Prioritize generating a working graph immediately, then enrich it with slope and accessibility information incrementally.

Start implementing now.



Your priority: Get a basic graph working first, even before slope matching. That allows Person 2 to test their routing engine against real data while you continue enriching it.

Person 2 — Routing engine
Target: Finish within 25–30 minutesWe are building AccessPath, an accessibility-aware pedestrian navigation application for UBC Vancouver during a one-hour hackathon development sprint.

You are exclusively responsible for the custom routing engine.

Another teammate is processing actual OpenStreetMap and UBC accessibility datasets. Do not implement geographic data ingestion.

Read the shared interfaces in lib/types.ts.
Required functionality
Implement a deterministic TypeScript routing engine that receives:
- CampusGraph
- Start node ID
- Destination node ID
- RoutingPreferences
Return RoutingResult using the shared interfaces.

Implement:
1. Efficient graph adjacency lists.
2. Dijkstra's shortest-path algorithm, preferably using a priority queue.
3. Shortest feasible route by physical distance.
4. Accessibility-weighted routing.
5. Exclusion of blocked edges and known incompatible accessibility restrictions.
6. Stair avoidance when enabled.
7. Surface-related penalties.
8. Configurable slope sensitivity.
9. Separate penalties for unknown slope data.
10. Maximum acceptable detour relative to the shortest feasible route.
11. Route statistics and geometry reconstruction.
12. Graceful handling when no route exists.
Use the following conceptual slope cost for edges with known factors:

cost = distance * (1 + slopeSensitivity * (slopeFactor - 1))

Slope factors are relative difficulty costs, not physical gradient percentages.

Generate multiple candidate routes using different preference weights. Deduplicate identical routes and choose the best candidate within the allowed detour.

Do not claim that this heuristic guarantees a globally optimal distance-constrained route.

For example, if the shortest feasible route is 500 metres and the user allows 30% additional distance, the recommended route must not exceed 650 metres.

The recommended route must never violate hard accessibility restrictions.
Files you own
- lib/routing.ts
- lib/priority-queue.ts
- lib/route-stats.ts
- Routing tests
Do not modify shared types, data processing files, map components or UI components.

Expose a simple calculateRoutes(graph, startId, endId, preferences) function.

Use a small synthetic graph to develop and test immediately. Do not wait for the actual UBC graph.

Include tests covering:
- Shorter steep route versus longer gentler route
- Maximum detour enforcement
- Stair avoidance
- Blocked route rerouting
- Unknown slope handling
- Disconnected destinations
Prioritize working functionality. Start implementing now.



This person can work completely independently using a small test graph and integrate your actual data later.

Person 3 — Interactive map
Target: Finish within 25–30 minutesWe are building AccessPath, a personalized accessibility-aware navigation web application for UBC Vancouver.

You are responsible exclusively for the interactive map component.

The application uses Next.js, React, TypeScript, Tailwind CSS and shadcn/ui. Leaflet and React Leaflet are our map libraries.

Read the shared TypeScript interfaces in lib/types.ts.
Map requirements
Create a polished interactive Leaflet map centred approximately at latitude 49.2630, longitude -123.2510.

Implement:
1. OpenStreetMap tile rendering with required attribution.
2. Client-side-only map rendering compatible with Next.js.
3. Zooming and panning.
4. Start and destination markers.
5. Click-to-select map locations.
6. Snap selections to appropriate nearby eligible graph nodes with a reasonable distance limit.
7. Render recommended route geometry as a prominent teal/green polyline.
8. Render shortest and alternative routes with distinguishable colours and dashed line styles.
9. Automatically fit map bounds to selected routes.
10. A map legend.
11. Selected route highlighting.
12. Optional slope-related overlays for graph edges with known slope factors.
13. Loading and empty states.
Do not describe unknown slope segments as flat or certified accessible.

Use actual route coordinates supplied by the routing engine. Do not call Google Maps or external routing services.
Component contract
Create an AccessMap component accepting:
- graph
- startId
- endId
- routes
- activeRoute
- selectionMode
- onNodeSelect
- Optional onEdgeBlock callback
Use mock graph and route data while developing if the real data pipeline is not ready.
Files you own
- components/access-map.tsx
- components/map-legend.tsx
- Map-specific styling and helpers
Do not modify the main page, routing engine, shared interfaces or sidebar components.

Ensure that the map fills its parent container and does not cause server-side rendering errors.

Prioritize actual interactive map functionality and route visualization. If time permits, implement a clickable blocked-path simulation that triggers recalculation through a callback.

Start implementing now.




Person 4 — UI/UX and application dashboard
Target: Finish within 25–30 minutesWe are building AccessPath, a personalized accessibility-aware pedestrian navigation application for UBC Vancouver.

You are responsible for the application interface, preference controls, route comparison and the main application layout.

Other developers are independently implementing geographic data processing, a custom routing engine and an interactive Leaflet map.

We use Next.js, TypeScript, Tailwind CSS and existing shadcn/ui components.

Read lib/types.ts and preserve the shared interfaces.
Visual design
Create a premium, modern map-first interface inspired by professional navigation applications.

Design direction:
- Clean and minimal
- Dark slate or neutral surfaces
- Teal/emerald primary accent
- Clear typography
- Accessible contrast
- Compact sidebar
- Large map area
- Avoid excessive gradients, decorative cards and unnecessary marketing content
The application should open directly into the navigation experience. No landing page is required.
Required functionality
Build:
1. AccessPath branding and compact header.
2. UBC Vancouver campus indicator.
3. Start and destination selectors.
4. Select-on-map controls.
5. Mobility profile presets with individually adjustable preferences.
6. Avoid stairs toggle.
7. Prefer paved surfaces toggle.
8. Slope sensitivity slider from 0 to 100%, converted internally to 0–1.
9. Maximum acceptable detour slider.
10. Prefer documented accessibility information toggle.
11. Shortest feasible route card.
12. Recommended route card.
13. Optional alternate route cards.
14. Distance comparison.
15. Slope-related difficulty comparison.
16. Known stair and surface information.
17. Unknown slope coverage warnings.
18. Explain why a route was recommended using calculated statistics.
19. Loading and no-route states.
20. Responsive layout and keyboard-accessible controls.
Never present relative slope cost factors as actual gradient percentages.

Include a discreet notice that this is a hackathon prototype and routes are not certified accessible.
Main page
Own app/page.tsx and compose the application using:
- Data loader provided by Person 1.
- calculateRoutes provided by Person 2.
- AccessMap provided by Person 3.
- Your sidebar and preference components.
Use temporary mock data during development and replace it during integration.

Keep all application state consistent between map selections, preferences and route cards.

When preferences change, recalculate routes.
Files you own
- app/page.tsx
- components/navigation-sidebar.tsx
- components/preferences-panel.tsx
- components/route-comparison.tsx
- components/route-explanation.tsx
- app/globals.css if necessary
Do not modify data ingestion, routing logic, shared interfaces or map component files.

Prioritize a complete polished interface. Start implementing immediately.




5. Exactly how the four workstreams connect

6. Strict 60-minute timeline







00–05 min

Shared setup
Repository, collaborators, dependencies, shared types and branch creation.


05–30 min

Parallel implementation
All four teammates independently build their assigned workstreams.


30–45 min

Integration
Merge graph, routing, map and UI. Test real campus routes.


45–55 min

Testing and polish
Fix bugs, verify preference changes, identify the best demonstration route.


55–60 min

Final build and submission
README, production build, GitHub submission and presentation preparation.


Parallel work schedule
Time	You	Person 2	Person 3	Person 4
0–5 min	Shared types	Setup	Setup	Setup
5–15 min	Basic OSM graph	Dijkstra	Base map	Layout
15–25 min	Slope matching	Weighted routing	Route rendering	Preferences
25–30 min	Export graph	Detour tests	Map selection	Route cards
30–45 min	Integration	Routing tests	Map integration	State integration
45–55 min	Data validation	Fix routing bugs	Map polish	UI polish
55–60 min	Final build	README	Demo preparation	Submission

7. Feature priorities
Be strict about this. You don't want Claude spending 15 minutes implementing an unnecessary feature.
Team implementation checklist

0/16
[ ] Real UBC geographic map
[ ] Real pedestrian graph
[ ] Start and destination selection
[ ] Shortest feasible routing
[ ] Slope-weighted routing
[ ] Stair avoidance
[ ] Maximum detour enforcement
[ ] Compare two routes
[ ] Explain recommendation
[ ] Unknown-data warnings

STRETCH FEATURES — ONLY IF CORE WORKS[ ] Mobility presets
[ ] Blocked path simulation
[ ] Slope overlay
[ ] Accessible entrance markers
[ ] Resting point markers
[ ] Vercel deployment

8. Git merge strategy
Merge in this order:
feature/data-graph



feature/routing-engine



feature/interactive-map



feature/ui-dashboard



main — integrated application



Nobody should ask Claude to refactor the entire repository or modify files owned by other teammates.

Person 4 owns app/page.tsx, so they should coordinate the final application composition with you.
9. What to do if something goes wrong
Problem	Immediate fallback
Spatial matching takes too long	Match selected demonstration paths conservatively
Claude free usage limit reached	Have that teammate share their code and remaining task with you
Map SSR errors	Use client-only dynamic imports
Alternative routing fails	Compare shortest route with one weighted route, enforcing detour
Building search takes too long	Use map-click selection
No route satisfies preferences	Show an honest no-route message; never silently relax hard restrictions
UBC GIS licensing unconfirmed	Keep datasets local and demonstrate locally
Vercel deployment fails	Present using localhost; deployment is optional

10. The final demonstration
The entire demo should revolve around one compelling scenario.
Illustrative demonstration scenarioSame destination. Different accessibility needs.
Shortest feasible route500 m
Higher slope cost


Personalized route580 m
Lower slope cost




Why AccessPath recommends the alternative
- Avoids known staircases.
- Reduces exposure to higher slope-cost segments.
- Requires only 16% additional travel.
- Respects the user's selected preferences.
  Example numbers only. Replace these with actual calculated route statistics during the demonstration.

Find one actual pair of UBC locations during testing where changing slope sensitivity genuinely changes the recommended route. Use that pair during judging.
