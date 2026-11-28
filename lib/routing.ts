/**
 * AccessPath – deterministic accessibility-aware routing engine.
 *
 * Public API:  calculateRoutes(graph, startId, endId, preferences)
 *
 * Strategy
 * --------
 * 1.  Use the graph's DIRECTED edges as-is (the data pipeline already emits a
 *     reverse edge wherever pedestrian travel is permitted; a blocked direction
 *     must stay blocked). Adjacency is cached per graph object.
 * 2.  Hard constraints (never relaxed): blocked edges; stairs and known
 *     wheelchair=no segments when avoidStairs is on.
 * 3.  Dijkstra with pure physical distance → **shortest feasible route** and
 *     the detour ceiling  shortest × (1 + maxDetourPercent / 100).
 * 4.  Dijkstra with several weight profiles (scaled slope sensitivity,
 *     unknown-slope and surface variations) → candidate pool, deduplicated.
 * 5.  Every candidate is re-scored with the USER'S ORIGINAL preference cost,
 *     regardless of the profile that discovered it. The cheapest candidate
 *     within the detour ceiling is recommended (ties → shorter, then id order).
 *
 * NOTE: This multi-profile heuristic does NOT guarantee the globally optimal
 * distance-constrained route. If no cheaper candidate fits the detour budget,
 * the shortest feasible route is also the recommended route.
 *
 * Slope factors (2/4/8) are relative UBC routing costs, not gradients.
 * Unknown slope (null) is never treated as verified flat: with penalizeUnknown
 * it carries an explicit uncertainty penalty that scales with slopeSensitivity.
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
import { buildRouteResult, PAVED_SURFACES } from './route-stats';

// ── Cost constants ──────────────────────────────────────────

const UNPAVED_PENALTY = 1.3;
const UNKNOWN_SURFACE_PENALTY = 1.15;

/**
 * Extra cost per metre of unknown slope, per unit slopeSensitivity, when
 * penalizeUnknown is on. 0.25 sits below the mildest known class (factor 2 →
 * +1.0 per unit sensitivity): an uncertainty penalty, not a slope estimate.
 */
export const UNKNOWN_SLOPE_EXCESS = 0.25;

/** Surface-type → cost multiplier. */
function surfacePenalty(surface: string | null, preferPaved: boolean): number {
  if (!preferPaved) return 1.0;
  if (surface === null) return UNKNOWN_SURFACE_PENALTY;
  return PAVED_SURFACES.has(surface) ? 1.0 : UNPAVED_PENALTY;
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

// ── Internal types ──────────────────────────────────────────

type AdjacencyList = Map<string, GraphEdge[]>;

interface GraphCache {
  nodeMap: Map<string, GraphNode>;
  adj: AdjacencyList;
}

interface DijkstraResult {
  prevEdge: Map<string, GraphEdge>;
  reached: boolean;
}

type EdgeCostFn = (edge: GraphEdge) => number;

// ── Graph cache (adjacency is preference-independent) ───────

const graphCache = new WeakMap<CampusGraph, GraphCache>();

function getGraphCache(graph: CampusGraph): GraphCache {
  let cached = graphCache.get(graph);
  if (!cached) {
    const nodeMap = new Map<string, GraphNode>();
    for (const node of graph.nodes) nodeMap.set(node.id, node);
    const adj: AdjacencyList = new Map();
    for (const edge of graph.edges) {
      const list = adj.get(edge.from);
      if (list) list.push(edge);
      else adj.set(edge.from, [edge]);
    }
    cached = { nodeMap, adj };
    graphCache.set(graph, cached);
  }
  return cached;
}

// ── Hard-constraint filter ──────────────────────────────────

/**
 * `true` when the edge satisfies every hard accessibility constraint.
 * Checked at query time, so toggling `edge.blocked` (blocked-path simulation)
 * takes effect immediately without rebuilding the cache.
 */
export function isEdgePassable(edge: GraphEdge, prefs: RoutingPreferences): boolean {
  if (edge.blocked) return false;
  if (prefs.avoidStairs && edge.stairs) return false;
  // RoutingPreferences has no separate wheelchair flag; avoidStairs is the
  // step-free profile, so known wheelchair=no segments are excluded with it.
  if (prefs.avoidStairs && edge.wheelchair === 'no') return false;
  return true;
}

// ── Edge cost ───────────────────────────────────────────────

/**
 * Preference cost of one edge.
 *   Known slope:   distance × (1 + s × (slopeFactor − 1))
 *   Unknown slope: distance × (1 + s × UNKNOWN_SLOPE_EXCESS × unknownScale)   [only if penalizeUnknown]
 *   × surface multiplier when preferPaved.
 * `s` defaults to the user's (clamped) sensitivity; overrides are only used
 * to DISCOVER candidates, never to rank them.
 */
export function edgeCost(
  edge: GraphEdge,
  prefs: RoutingPreferences,
  sensitivityOverride?: number,
  unknownScale = 1,
  preferPavedOverride?: boolean,
): number {
  const s = sensitivityOverride ?? clamp01(prefs.slopeSensitivity);
  let cost: number;
  if (edge.slopeFactor !== null) {
    cost = edge.distance * Math.max(1, 1 + s * (edge.slopeFactor - 1));
  } else {
    cost = edge.distance * (prefs.penalizeUnknown ? 1 + s * UNKNOWN_SLOPE_EXCESS * unknownScale : 1);
  }
  return cost * surfacePenalty(edge.surface, preferPavedOverride ?? prefs.preferPaved);
}

/** Total preference cost of a route under the user's original preferences. */
export function routeCost(edges: GraphEdge[], prefs: RoutingPreferences): number {
  let c = 0;
  for (const e of edges) c += edgeCost(e, prefs);
  return c;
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
  const prevEdge = new Map<string, GraphEdge>();
  const visited = new Set<string>();
  const pq = new MinPriorityQueue<string>();

  dist.set(startId, 0);
  pq.insert(startId, 0);

  while (!pq.isEmpty) {
    const { value: u, priority: d } = pq.extractMin()!;
    if (visited.has(u)) continue; // lazy deletion
    visited.add(u);
    if (u === endId) return { prevEdge, reached: true };

    const neighbours = adj.get(u);
    if (!neighbours) continue;
    for (const edge of neighbours) {
      const v = edge.to;
      if (visited.has(v) || !isEdgePassable(edge, prefs)) continue;
      const newDist = d + costFn(edge);
      const old = dist.get(v);
      if (old === undefined || newDist < old) {
        dist.set(v, newDist);
        prevEdge.set(v, edge);
        pq.insert(v, newDist);
      }
    }
  }
  return { prevEdge, reached: false };
}

// ── Path reconstruction ─────────────────────────────────────

function reconstructPath(result: DijkstraResult, startId: string, endId: string): { nodeIds: string[]; edges: GraphEdge[] } {
  const edges: GraphEdge[] = [];
  let current = endId;
  while (current !== startId) {
    const edge = result.prevEdge.get(current)!;
    edges.push(edge);
    current = edge.from;
  }
  edges.reverse();
  return { nodeIds: [startId, ...edges.map((e) => e.to)], edges };
}

// ── Weight-profile generator ────────────────────────────────

/**
 * Cost-function variations used only to DISCOVER candidate routes.
 * Includes absolute slope weights so alternatives are found even when the
 * user's sensitivity is low; ranking always uses the user's own cost.
 */
function generateWeightProfiles(prefs: RoutingPreferences): EdgeCostFn[] {
  const s = clamp01(prefs.slopeSensitivity);
  const slopeWeights = [s, s * 0.25, s * 0.5, s * 2, s * 4, s * 8, 0.5, 1, 2];
  const profiles: EdgeCostFn[] = slopeWeights.map((w) => (e: GraphEdge) => edgeCost(e, prefs, w));
  profiles.push(
    (e) => edgeCost(e, prefs, undefined, 3), // stronger unknown-slope aversion
    (e) => edgeCost(e, prefs, undefined, 0), // ignore unknown-slope penalty
    (e) => edgeCost(e, prefs, undefined, 1, true), // always prefer paved
  );
  return profiles;
}

// ── Public API ──────────────────────────────────────────────

/**
 * Calculate accessibility-aware pedestrian routes between two campus nodes.
 *
 * Returns the shortest feasible route, the recommended route (lowest
 * preference cost within the detour budget; may equal the shortest), and up
 * to `MAX_ALTERNATIVES` other distinct candidates within the budget, cheapest
 * first. `alternatives` never repeats `shortest` or `recommended`.
 * Returns all-null/empty when either endpoint is unknown or no route satisfies
 * the hard constraints.
 */
export const MAX_ALTERNATIVES = 3;

export function calculateRoutes(
  graph: CampusGraph,
  startId: string,
  endId: string,
  preferences: RoutingPreferences,
): RoutingResult {
  const { nodeMap, adj } = getGraphCache(graph);
  const prefs: RoutingPreferences = {
    ...preferences,
    slopeSensitivity: clamp01(preferences.slopeSensitivity),
    maxDetourPercent: Math.max(0, Number.isFinite(preferences.maxDetourPercent) ? preferences.maxDetourPercent : 0),
  };

  if (!nodeMap.has(startId) || !nodeMap.has(endId)) {
    return { shortest: null, recommended: null, alternatives: [] };
  }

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

  // ── Shortest feasible route (pure distance) ───────────────
  const shortestResult = dijkstra(adj, startId, endId, prefs, (e) => e.distance);
  if (!shortestResult.reached) {
    return { shortest: null, recommended: null, alternatives: [] };
  }
  const shortestPath = reconstructPath(shortestResult, startId, endId);
  const shortestRoute = buildRouteResult(shortestPath.nodeIds, shortestPath.edges, nodeMap, routeCost(shortestPath.edges, prefs));
  const maxAllowedDistance = shortestRoute.distance * (1 + prefs.maxDetourPercent / 100);

  // ── Candidates, ranked by the user's original preference cost ──
  const fingerprint = (r: RouteResult) => r.edgeIds.join('|');
  const candidates = new Map<string, RouteResult>([[fingerprint(shortestRoute), shortestRoute]]);
  for (const costFn of generateWeightProfiles(prefs)) {
    const result = dijkstra(adj, startId, endId, prefs, costFn);
    if (!result.reached) continue;
    const path = reconstructPath(result, startId, endId);
    const fp = path.edges.map((e) => e.id).join('|');
    if (candidates.has(fp)) continue;
    const route = buildRouteResult(path.nodeIds, path.edges, nodeMap, routeCost(path.edges, prefs));
    if (route.distance <= maxAllowedDistance + 1e-6) candidates.set(fp, route);
  }

  const ranked = Array.from(candidates.values()).sort(
    (a, b) =>
      a.weightedCost - b.weightedCost ||
      a.distance - b.distance ||
      (fingerprint(a) < fingerprint(b) ? -1 : 1),
  );
  // Recommend a different route only if it is genuinely cheaper for this user.
  const best = ranked[0];
  const recommended = best.weightedCost < shortestRoute.weightedCost - 1e-9 ? best : shortestRoute;
  const alternatives = ranked
    .filter((r) => r !== recommended && r !== shortestRoute)
    .slice(0, MAX_ALTERNATIVES);

  return { shortest: shortestRoute, recommended, alternatives };
}
