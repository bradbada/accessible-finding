import type {
  CampusGraph,
  GraphEdge,
  GraphNode,
  RouteResult,
  RoutingResult,
} from "@/lib/types";
import { pathDistance } from "./map-helpers";

/**
 * SYNTHETIC data for developing the map before the real pipeline lands.
 * A 3x3 grid near the map centre; it does not follow real UBC paths.
 */
const ROWS = [49.265, 49.263, 49.261];
const COLS = [-123.254, -123.251, -123.248];

const nodes: GraphNode[] = ROWS.flatMap((lat, r) =>
  COLS.map((lon, c) => ({ id: `${"abc"[r]}${c + 1}`, lat, lon })),
);
const byId = new Map(nodes.map((n) => [n.id, n]));

const defs: [string, string, Partial<GraphEdge>][] = [
  ["a1", "a2", { slopeFactor: 2, surface: "asphalt" }],
  ["a2", "a3", { slopeFactor: null }],
  ["b1", "b2", { slopeFactor: 4, surface: "paving_stones" }],
  ["b2", "b3", { stairs: true, surface: "concrete" }],
  ["c1", "c2", { slopeFactor: 4 }],
  ["c2", "c3", { slopeFactor: 2, surface: "asphalt" }],
  ["a1", "b1", { slopeFactor: 8, surface: "gravel" }],
  ["b1", "c1", { slopeFactor: null }],
  ["a2", "b2", { slopeFactor: 2, surface: "asphalt" }],
  ["b2", "c2", { slopeFactor: 2, surface: "asphalt" }],
  ["a3", "b3", { slopeFactor: 4, surface: "asphalt" }],
  ["b3", "c3", { slopeFactor: null }],
];

function makeEdge(from: string, to: string, opts: Partial<GraphEdge>): GraphEdge {
  const a = byId.get(from)!;
  const b = byId.get(to)!;
  const geometry: [number, number][] = [
    [a.lat, a.lon],
    [b.lat, b.lon],
  ];
  return {
    id: `${from}->${to}`,
    from,
    to,
    distance: pathDistance(geometry),
    geometry,
    stairs: false,
    slopeFactor: null,
    surface: null,
    wheelchair: null,
    blocked: false,
    slopeSource: opts.slopeFactor ? "mock" : null,
    ...opts,
  };
}

// Straight segments, so each direction builds its own geometry from node coords.
const edges: GraphEdge[] = defs.flatMap(([a, b, o]) => [makeEdge(a, b, o), makeEdge(b, a, o)]);

export const mockGraph: CampusGraph = { nodes, edges };

const PAVED = new Set(["asphalt", "paving_stones", "concrete"]);

export function mockRoute(graph: CampusGraph, nodeIds: string[]): RouteResult {
  const used: GraphEdge[] = [];
  for (let i = 1; i < nodeIds.length; i++) {
    const e = graph.edges.find((x) => x.id === `${nodeIds[i - 1]}->${nodeIds[i]}`);
    if (e) used.push(e);
  }
  const coordinates: [number, number][] = [];
  used.forEach((e, i) => coordinates.push(...(i === 0 ? e.geometry : e.geometry.slice(1))));
  const sum = (f: (e: GraphEdge) => boolean) =>
    used.filter(f).reduce((t, e) => t + e.distance, 0);
  const known = used.map((e) => e.slopeFactor).filter((s): s is number => s !== null);
  return {
    nodeIds,
    edgeIds: used.map((e) => e.id),
    coordinates,
    distance: sum(() => true),
    weightedCost: used.reduce((t, e) => t + e.distance * (e.slopeFactor ?? 4), 0),
    stairsCount: used.filter((e) => e.stairs).length,
    steepDistance: sum((e) => e.slopeFactor === 8),
    unknownSlopeDistance: sum((e) => e.slopeFactor === null),
    pavedDistance: sum((e) => !!e.surface && PAVED.has(e.surface)),
    maxKnownSlopeFactor: known.length ? Math.max(...known) : null,
  };
}

/** a1 -> c3 */
export const mockRoutes: RoutingResult = {
  shortest: mockRoute(mockGraph, ["a1", "a2", "b2", "b3", "c3"]),
  recommended: mockRoute(mockGraph, ["a1", "a2", "b2", "c2", "c3"]),
  alternatives: [mockRoute(mockGraph, ["a1", "b1", "c1", "c2", "c3"])],
};
