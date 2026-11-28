import * as turf from "@turf/turf";
import { indexGraph } from "@/lib/graph";
import type {
  CampusGraph,
  GraphEdge,
  GraphNode,
  RouteResult,
  RoutingResult,
} from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

/** [lat, lon] */
export const UBC_CENTER: [number, number] = [49.263, -123.251];
export const DEFAULT_ZOOM = 16;
/** Max distance (metres) between a click and the graph node it snaps to. */
export const SNAP_LIMIT_METRES = 75;

/* ------------------------------------------------------------------ */
/* Public component contract                                           */
/* ------------------------------------------------------------------ */

export type SelectionMode = "start" | "end" | null;
export type RouteKey = "recommended" | "shortest" | `alt-${number}`;

export interface AccessMapProps {
  graph: CampusGraph | null | undefined;
  startId: string | null;
  endId: string | null;
  /** Output of the routing engine. null/undefined = nothing computed yet. */
  routes: RoutingResult | null | undefined;
  /** Which route is highlighted. "alt-0" is routes.alternatives[0], etc. */
  activeRoute: RouteKey | null;
  /** When set, the next map click snaps to a node and calls onNodeSelect. */
  selectionMode: SelectionMode;
  onNodeSelect: (nodeId: string, mode: "start" | "end") => void;
  /**
   * Called once per directed edge in a clicked path segment (both directions
   * when a reverse edge exists), so the parent can set `blocked` and re-route.
   */
  onEdgeBlock?: (edgeId: string, blocked: boolean) => void;
  /** Optional: fired when the user clicks a route line to make it active. */
  onRouteSelect?: (key: RouteKey) => void;
  isLoading?: boolean;
  className?: string;
}

/* ------------------------------------------------------------------ */
/* Route styling                                                       */
/* ------------------------------------------------------------------ */

export interface RouteStyle {
  color: string;
  weight: number;
  dashArray?: string;
  label: string;
}

const ALT_STYLES = [
  { color: "#c026d3", dashArray: "1 10" }, // dotted fuchsia
  { color: "#475569", dashArray: "16 6 2 6" }, // dash-dot slate
  { color: "#0284c7", dashArray: "6 7" }, // short-dash sky
];

export function routeStyle(key: RouteKey): RouteStyle {
  if (key === "recommended")
    return { color: "#0d9488", weight: 5, label: "Recommended route" };
  if (key === "shortest")
    return { color: "#4f46e5", weight: 3.5, dashArray: "9 7", label: "Shortest feasible route" };
  const i = Number(key.slice(4));
  const alt = ALT_STYLES[i % ALT_STYLES.length];
  return { ...alt, weight: 3, label: `Alternative ${i + 1}` };
}

export interface RouteEntry {
  key: RouteKey;
  route: RouteResult;
  /** Recommended route that is identical to the shortest one. */
  alsoShortest?: boolean;
}

const sameEdges = (a: RouteResult, b: RouteResult) =>
  a.edgeIds.length === b.edgeIds.length && a.edgeIds.every((id, i) => id === b.edgeIds[i]);

/** Flatten RoutingResult into drawable entries (no duplicate geometry). */
export function routeEntries(routes: RoutingResult | null | undefined): RouteEntry[] {
  if (!routes) return [];
  const out: RouteEntry[] = [];
  routes.alternatives.forEach((route, i) => out.push({ key: `alt-${i}` as RouteKey, route }));
  const { shortest, recommended } = routes;
  const identical = !!shortest && !!recommended && sameEdges(shortest, recommended);
  if (shortest && !identical) out.push({ key: "shortest", route: shortest });
  if (recommended) out.push({ key: "recommended", route: recommended, alsoShortest: identical });
  else if (shortest && identical) out.push({ key: "shortest", route: shortest });
  return out;
}

export function resolveActiveKey(
  active: RouteKey | null,
  entries: RouteEntry[],
): RouteKey | null {
  if (active && entries.some((e) => e.key === active)) return active;
  return (
    entries.find((e) => e.key === "recommended")?.key ??
    entries.find((e) => e.key === "shortest")?.key ??
    entries[0]?.key ??
    null
  );
}

/* ------------------------------------------------------------------ */
/* Slope styling. Unknown (null) is never mapped to a "good" colour.   */
/* ------------------------------------------------------------------ */

export const SLOPE_STYLES = [
  { factor: 2, color: "#eab308", label: "Lower slope (factor 2)" },
  { factor: 4, color: "#f97316", label: "Moderate slope (factor 4)" },
  { factor: 8, color: "#dc2626", label: "Steep slope (factor 8)" },
] as const;

export function slopeStyle(factor: number | null) {
  if (factor === null) return null;
  if (factor >= 8) return SLOPE_STYLES[2];
  if (factor >= 4) return SLOPE_STYLES[1];
  return SLOPE_STYLES[0];
}

export const NETWORK_COLOURS = {
  unknown: "#64748b",
  stairs: "#7c3aed",
  blocked: "#be123c",
};

/* ------------------------------------------------------------------ */
/* Graph helpers                                                       */
/* ------------------------------------------------------------------ */

/**
 * Nodes in the largest walkable connected component. Snapping to nodes in the
 * ~26 small isolated fragments would produce selections that can never route.
 */
export function eligibleNodes(graph: CampusGraph | null | undefined): GraphNode[] {
  if (!graph) return [];
  const { mainComponent } = indexGraph(graph);
  return graph.nodes.filter((n) => mainComponent.has(n.id));
}

/** Nearest node to a point, or null if none is within `limit` metres. */
export function snapToNode(
  lat: number,
  lon: number,
  nodes: GraphNode[],
  limit = SNAP_LIMIT_METRES,
): { node: GraphNode; distance: number } | null {
  if (nodes.length === 0) return null;
  // Cheap equirectangular scan, then one precise turf distance for the winner.
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const ky = 111_320;
  let best: GraphNode | null = null;
  let bestD2 = Infinity;
  for (const n of nodes) {
    const dx = (n.lon - lon) * kx;
    const dy = (n.lat - lat) * ky;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = n;
    }
  }
  if (!best) return null;
  const distance = turf.distance([lon, lat], [best.lon, best.lat], { units: "meters" });
  return distance <= limit ? { node: best, distance } : null;
}

export interface EdgePair {
  key: string;
  edges: GraphEdge[];
  /** [lat, lon][] */
  geometry: [number, number][];
  slope: number | null;
  stairs: boolean;
  blocked: boolean;
  surface: string | null;
  wheelchair: string | null;
  distance: number;
}

/** Collapse directed edges into one drawable segment per undirected pair. */
export function groupEdges(
  edges: GraphEdge[],
  nodeById: Map<string, GraphNode>,
): EdgePair[] {
  const groups = new Map<string, GraphEdge[]>();
  for (const e of edges) {
    const key = e.from < e.to ? `${e.from}|${e.to}` : `${e.to}|${e.from}`;
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }
  const pairs: EdgePair[] = [];
  for (const [key, list] of groups) {
    let geometry = list.find((e) => e.geometry?.length >= 2)?.geometry;
    if (!geometry) {
      const a = nodeById.get(list[0].from);
      const b = nodeById.get(list[0].to);
      if (!a || !b) continue;
      geometry = [
        [a.lat, a.lon],
        [b.lat, b.lon],
      ];
    }
    const known = list.map((e) => e.slopeFactor).filter((s): s is number => s !== null);
    pairs.push({
      key,
      edges: list,
      geometry,
      // Worst known slope across directions; null only if every direction is unknown.
      slope: known.length ? Math.max(...known) : null,
      stairs: list.some((e) => e.stairs),
      blocked: list.every((e) => e.blocked),
      surface: list.find((e) => e.surface)?.surface ?? null,
      wheelchair: list.find((e) => e.wheelchair)?.wheelchair ?? null,
      distance: list[0].distance,
    });
  }
  return pairs;
}

export function describePair(p: EdgePair): string {
  const parts: string[] = [];
  if (p.blocked) parts.push("Closed");
  if (p.stairs) parts.push("Stairs");
  parts.push(p.slope === null ? "Slope not assessed" : `Slope factor ${p.slope}`);
  if (p.surface) parts.push(p.surface.replace(/_/g, " "));
  if (p.wheelchair) parts.push(`wheelchair: ${p.wheelchair}`);
  parts.push(formatDistance(p.distance));
  return parts.join(" · ");
}

/* ------------------------------------------------------------------ */
/* Misc                                                                */
/* ------------------------------------------------------------------ */

export function formatDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(2)} km`;
}

/** Length in metres of a [lat, lon][] polyline. */
export function pathDistance(coords: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += turf.distance(
      [coords[i - 1][1], coords[i - 1][0]],
      [coords[i][1], coords[i][0]],
      { units: "meters" },
    );
  }
  return total;
}

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");
