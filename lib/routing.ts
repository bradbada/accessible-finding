/**
 * AccessPath – deterministic accessibility-aware routing engine.
 *
 * Public API:  calculateRoutes(graph, startId, endId, preferences)
 *
 * Strategy
 * --------
 * 1.  Build an adjacency list from the campus graph.
 * 2.  Run Dijkstra with *pure physical distance* (respecting hard
 *     accessibility constraints) to find the **shortest feasible route**.
 * 3.  Run Dijkstra several more times with different weighted-cost
 *     profiles (slope sensitivity, surface penalties, unknown-slope
 *     penalty) to discover alternative **accessibility-weighted** routes.
 * 4.  Deduplicate candidates by node-sequence identity.
 * 5.  Filter candidates: each must be ≤ shortestFeasible × (1 + maxDetour%).
 * 6.  Rank by accessibility score (higher → better), break ties by distance.
 * 7.  Return the best candidate as `recommended` and the rest as
 *     `alternatives`.
 *
 * NOTE: This multi-profile heuristic does NOT guarantee a globally optimal
 * distance-constrained route.  It is a practical approximation that works
 * well for typical campus graphs.
 */

import type {
  CampusGraph,
  GraphEdge,
  GraphNode,
  RouteResult,
  RoutingPreferences,
  RoutingResult,
} from './types';
import { MinPriorityQueue } from './priority-queue';
import { buildRouteResult, accessibilityScore } from './route-stats';

// ── Default surface-penalty multipliers ─────────────────────

const PAVED_PENALTY = 1.0;
const UNPAVED_PENALTY = 1.3;
const UNKNOWN_SURFACE_PENALTY = 1.15;

/** Surface-type → cost multiplier. */
function surfacePenalty(surface: string | null, preferPaved: boolean): number {
  if (!preferPaved) return 1.0;
  if (surface === null) return UNKNOWN_SURFACE_PENALTY;

  const PAVED_SURFACES = new Set([
    'paved', 'asphalt', 'concrete', 'paving_stones', 'sett',
  ]);
  if (PAVED_SURFACES.has(surface)) return PAVED_PENALTY;
  return UNPAVED_PENALTY;
}

/** Default unknown-slope penalty multiplier. */
const DEFAULT_UNKNOWN_SLOPE_PENALTY = 1.4;

// ── Internal types ──────────────────────────────────────────

interface AdjacencyEntry {
  edge: GraphEdge;
  targetNodeId: string;
}

type AdjacencyList = Map<string, AdjacencyEntry[]>;

interface DijkstraResult {
  dist: Map<string, number>;
  prev: Map<string, string | null>;
  prevEdge: Map<string, GraphEdge | null>;
  reached: boolean;
}

type EdgeCostFn = (edge: GraphEdge, prefs: RoutingPreferences) => number;

// ── Adjacency list ──────────────────────────────────────────

function buildAdjacencyList(edges: GraphEdge[]): AdjacencyList {
  const adj: AdjacencyList = new Map();

  const addEntry = (from: string, to: string, edge: GraphEdge) => {
    let list = adj.get(from);
    if (!list) {
      list = [];
      adj.set(from, list);
    }
    list.push({ edge, targetNodeId: to });
  };

  for (const edge of edges) {
    addEntry(edge.from, edge.to, edge);
    // All pedestrian edges are bidirectional by default
    addEntry(edge.to, edge.from, edge);
  }

  return adj;
}

// ── Hard-constraint filter ──────────────────────────────────

/**
 * Returns `true` when the edge satisfies every hard accessibility
 * constraint imposed by the user's preferences.
 */
function isEdgePassable(edge: GraphEdge, prefs: RoutingPreferences): boolean {
  if (edge.blocked) return false;
  if (prefs.avoidStairs && edge.stairs) return false;
  // Wheelchair=no is a hard block when avoiding stairs (implies inaccessible)
  if (prefs.avoidStairs && edge.wheelchair === 'no') return false;
  return true;
}

// ── Edge cost functions ─────────────────────────────────────

/** Pure physical distance – used for the shortest-feasible baseline. */
const pureDistanceCost: EdgeCostFn = (edge) => edge.distance;

/**
 * Accessibility-weighted cost incorporating slope, surface and
 * unknown-data penalties.
 *
 * Known slope:   distance × (1 + slopeSensitivity × (slopeFactor − 1))
 * Unknown slope: distance × unknownSlopePenalty
 */
function weightedCost(
  edge: GraphEdge,
  prefs: RoutingPreferences,
  slopeSensOverride?: number,
  unknownPenaltyOverride?: number,
  preferPavedOverride?: boolean,
): number {
  const sensitivity = slopeSensOverride ?? prefs.slopeSensitivity;
  const unknownPenalty = unknownPenaltyOverride ??
    (prefs.penalizeUnknown ? DEFAULT_UNKNOWN_SLOPE_PENALTY : 1.0);
  const usePaved = preferPavedOverride ?? prefs.preferPaved;

  let cost: number;

  // Slope component
  if (edge.slopeFactor !== null) {
    const multiplier = Math.max(
      0.1,
      1 + sensitivity * (edge.slopeFactor - 1),
    );
    cost = edge.distance * multiplier;
  } else {
    // Unknown slope → apply penalty
    cost = edge.distance * Math.max(1, unknownPenalty);
  }

  // Surface penalty
  cost *= surfacePenalty(edge.surface, usePaved);

  return cost;
}

/** Build a closure that captures the override parameters. */
function makeWeightedCostFn(
  slopeSensOverride?: number,
  unknownPenaltyOverride?: number,
  preferPavedOverride?: boolean,
): EdgeCostFn {
  return (edge, prefs) =>
    weightedCost(edge, prefs, slopeSensOverride, unknownPenaltyOverride, preferPavedOverride);
}

// ── Dijkstra's algorithm ────────────────────────────────────

function dijkstra(
  adj: AdjacencyList,
  startId: string,
  endId: string,
  prefs: RoutingPreferences,
  costFn: EdgeCostFn,
): DijkstraResult {
  const dist = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const prevEdge = new Map<string, GraphEdge | null>();
  const visited = new Set<string>();
  const pq = new MinPriorityQueue<string>();

  dist.set(startId, 0);
  prev.set(startId, null);
  prevEdge.set(startId, null);
  pq.insert(startId, 0);

  while (!pq.isEmpty) {
    const { value: u, priority: d } = pq.extractMin()!;

    // Lazy deletion: skip if already finalised
    if (visited.has(u)) continue;
    visited.add(u);

    // Early exit
    if (u === endId) {
      return { dist, prev, prevEdge, reached: true };
    }

    const neighbours = adj.get(u);
    if (!neighbours) continue;

    for (const { edge, targetNodeId: v } of neighbours) {
      if (visited.has(v)) continue;
      if (!isEdgePassable(edge, prefs)) continue;

      const edgeCost = costFn(edge, prefs);
      const newDist = d + edgeCost;

      if (!dist.has(v) || newDist < dist.get(v)!) {
        dist.set(v, newDist);
        prev.set(v, u);
        prevEdge.set(v, edge);
        pq.insert(v, newDist);
      }
    }
  }

  return { dist, prev, prevEdge, reached: false };
}

// ── Path reconstruction ─────────────────────────────────────

function reconstructPath(
  result: DijkstraResult,
  endId: string,
): { nodeIds: string[]; edges: GraphEdge[] } {
  const nodeIds: string[] = [];
  const edges: GraphEdge[] = [];

  let current: string | null = endId;
  while (current !== null) {
    nodeIds.unshift(current);
    const edge = result.prevEdge.get(current) ?? null;
    if (edge) edges.unshift(edge);
    current = result.prev.get(current) ?? null;
  }

  return { nodeIds, edges };
}

// ── Deduplication ───────────────────────────────────────────

function routeFingerprint(nodeIds: string[]): string {
  return nodeIds.join('\u2192');
}

// ── Weight-profile generator ────────────────────────────────

interface WeightProfile {
  costFn: EdgeCostFn;
}

/**
 * Create several cost-function variations to explore different
 * trade-offs during candidate generation.
 */
function generateWeightProfiles(prefs: RoutingPreferences): WeightProfile[] {
  const s = prefs.slopeSensitivity;
  const unknownBase = prefs.penalizeUnknown ? DEFAULT_UNKNOWN_SLOPE_PENALTY : 1.0;

  return [
    // 0 – User's exact preferences
    { costFn: makeWeightedCostFn() },
    // 1 – Quarter slope sensitivity
    { costFn: makeWeightedCostFn(s * 0.25) },
    // 2 – Half slope sensitivity
    { costFn: makeWeightedCostFn(s * 0.5) },
    // 3 – Double slope sensitivity
    { costFn: makeWeightedCostFn(s * 2) },
    // 4 – Triple slope sensitivity
    { costFn: makeWeightedCostFn(s * 3) },
    // 5 – Zero slope sensitivity (surface-only)
    { costFn: makeWeightedCostFn(0) },
    // 6 – Higher unknown-slope penalty
    { costFn: makeWeightedCostFn(undefined, unknownBase * 2) },
    // 7 – Always prefer paved
    { costFn: makeWeightedCostFn(undefined, undefined, true) },
  ];
}

// ── Public API ──────────────────────────────────────────────

/**
 * Calculate accessibility-aware pedestrian routes between two campus nodes.
 *
 * Returns the shortest feasible route, the best recommended route,
 * and any viable alternatives — all within the caller's detour budget.
 */
export function calculateRoutes(
  graph: CampusGraph,
  startId: string,
  endId: string,
  preferences: RoutingPreferences,
): RoutingResult {
  // ── 1. Normalise graph ────────────────────────────────────
  const nodeMap = new Map<string, GraphNode>();
  for (const node of graph.nodes) {
    nodeMap.set(node.id, node);
  }

  // Validate endpoints
  if (!nodeMap.has(startId) || !nodeMap.has(endId)) {
    return { shortest: null, recommended: null, alternatives: [] };
  }

  // Trivial: same start and end
  if (startId === endId) {
    const node = nodeMap.get(startId)!;
    const trivial: RouteResult = {
      nodeIds: [startId],
      edgeIds: [],
      coordinates: [[node.lat, node.lon]],
      distance: 0,
      weightedCost: 0,
      stairsCount: 0,
      steepDistance: 0,
      unknownSlopeDistance: 0,
      pavedDistance: 0,
      maxKnownSlopeFactor: null,
    };
    return { shortest: trivial, recommended: trivial, alternatives: [] };
  }

  // ── 2. Build adjacency list ───────────────────────────────
  const adj = buildAdjacencyList(graph.edges);

  // ── 3. Shortest feasible route (pure distance) ────────────
  const shortestResult = dijkstra(
    adj, startId, endId, preferences, pureDistanceCost,
  );

  if (!shortestResult.reached) {
    return { shortest: null, recommended: null, alternatives: [] };
  }

  const shortestPath = reconstructPath(shortestResult, endId);
  const shortestRoute = buildRouteResult(
    shortestPath.nodeIds,
    shortestPath.edges,
    nodeMap,
    shortestResult.dist.get(endId)!,
  );

  const maxAllowedDistance =
    shortestRoute.distance * (1 + preferences.maxDetourPercent / 100);

  // ── 4. Generate candidates ────────────────────────────────
  const candidates = new Map<string, { route: RouteResult; score: number }>();
  const shortestFP = routeFingerprint(shortestPath.nodeIds);
  candidates.set(shortestFP, {
    route: shortestRoute,
    score: accessibilityScore(shortestRoute),
  });

  const profiles = generateWeightProfiles(preferences);
  for (const { costFn } of profiles) {
    const result = dijkstra(adj, startId, endId, preferences, costFn);
    if (!result.reached) continue;

    const path = reconstructPath(result, endId);
    const fp = routeFingerprint(path.nodeIds);

    if (candidates.has(fp)) continue;

    const route = buildRouteResult(
      path.nodeIds, path.edges, nodeMap, result.dist.get(endId)!,
    );

    // Enforce detour limit
    if (route.distance <= maxAllowedDistance) {
      candidates.set(fp, { route, score: accessibilityScore(route) });
    }
  }

  // ── 5. Rank and select ────────────────────────────────────
  const allEntries = Array.from(candidates.values());

  allEntries.sort((a, b) => {
    // Primary: accessibility score (higher is better)
    if (a.score !== b.score) return b.score - a.score;
    // Secondary: shorter physical distance
    return a.route.distance - b.route.distance;
  });

  const recommended = allEntries[0].route;
  const alternatives = allEntries.slice(1).map((e) => e.route);

  return {
    shortest: shortestRoute,
    recommended,
    alternatives,
  };
}
