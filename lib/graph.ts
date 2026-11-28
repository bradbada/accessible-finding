// Lightweight runtime helpers over CampusGraph for routing / map developers.
import type { CampusGraph, GraphEdge, GraphNode } from "./types";
import { haversine } from "./geo";

export interface GraphIndex {
  nodeById: Map<string, GraphNode>;
  edgeById: Map<string, GraphEdge>;
  /** Outgoing walkable (blocked === false) edges per node id. */
  outgoing: Map<string, GraphEdge[]>;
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
  return { nodeById, edgeById, outgoing };
}

/** Nearest node that has at least one walkable outgoing edge. Linear scan (~10k nodes, <1 ms). */
export function nearestWalkableNode(index: GraphIndex, lat: number, lon: number): GraphNode | null {
  let best: GraphNode | null = null;
  let bestD = Infinity;
  for (const id of index.outgoing.keys()) {
    const n = index.nodeById.get(id)!;
    const d = haversine([lat, lon], [n.lat, n.lon]);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}
