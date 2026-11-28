// Lightweight runtime helpers over CampusGraph for routing / map developers.
import type { CampusGraph, GraphEdge, GraphNode } from "./types";
import { haversine } from "./geo";

export interface GraphIndex {
  nodeById: Map<string, GraphNode>;
  edgeById: Map<string, GraphEdge>;
  /** Outgoing walkable (blocked === false) edges per node id. Stairs are included; filter per preferences. */
  outgoing: Map<string, GraphEdge[]>;
  /** Node ids in the largest walkable connected component (~98% of walkable nodes). */
  mainComponent: Set<string>;
}

export function indexGraph(graph: CampusGraph): GraphIndex {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
  const outgoing = new Map<string, GraphEdge[]>();
  for (const e of graph.edges) {
    if (e.blocked) continue;
    const list = outgoing.get(e.from);
    if (list) list.push(e);
    else outgoing.set(e.from, [e]);
  }
  // Largest component via BFS over walkable edges (every walkable edge has a walkable or blocked twin,
  // so treat edges as undirected for connectivity).
  const undirected = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (e.blocked) continue;
    (undirected.get(e.from) ?? undirected.set(e.from, []).get(e.from)!).push(e.to);
    (undirected.get(e.to) ?? undirected.set(e.to, []).get(e.to)!).push(e.from);
  }
  const seen = new Set<string>();
  let mainComponent = new Set<string>();
  for (const start of undirected.keys()) {
    if (seen.has(start)) continue;
    const comp = new Set<string>([start]);
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      for (const m of undirected.get(stack.pop()!) ?? []) if (!seen.has(m)) { seen.add(m); comp.add(m); stack.push(m); }
    }
    if (comp.size > mainComponent.size) mainComponent = comp;
  }
  return { nodeById, edgeById, outgoing, mainComponent };
}

/**
 * Snap a map click to the nearest walkable node. By default only nodes in the main component
 * are eligible (avoids snapping onto small isolated fragments) and clicks farther than
 * maxDistanceM return null. Linear scan over ~10k nodes (<1 ms).
 */
export function nearestWalkableNode(
  index: GraphIndex,
  lat: number,
  lon: number,
  opts: { maxDistanceM?: number; mainComponentOnly?: boolean } = {},
): { node: GraphNode; distance: number } | null {
  const { maxDistanceM = 75, mainComponentOnly = true } = opts;
  let best: GraphNode | null = null;
  let bestD = Infinity;
  for (const id of mainComponentOnly ? index.mainComponent : index.outgoing.keys()) {
    const n = index.nodeById.get(id)!;
    const d = haversine([lat, lon], [n.lat, n.lon]);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best && bestD <= maxDistanceM ? { node: best, distance: bestD } : null;
}
