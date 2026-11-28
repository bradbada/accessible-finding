/**
 * Route statistics computation and geometry reconstruction.
 *
 * Operates on the shared types from lib/types.ts.
 */

import type { GraphEdge, GraphNode, RouteResult } from './types';

/** Average pedestrian walking speed (m/s ≈ 5 km/h). */
const WALKING_SPEED_MS = 1.4;

/** Surfaces that are considered "paved" for statistics. */
const PAVED_SURFACES = new Set([
  'paved',
  'asphalt',
  'concrete',
  'paving_stones',
  'sett',
]);

/** Surfaces that are rough / inaccessible. */
const UNPAVED_SURFACES = new Set([
  'gravel',
  'dirt',
  'grass',
  'sand',
  'mud',
  'earth',
  'ground',
]);

/** Slope factors above this threshold count as "steep". */
const STEEP_THRESHOLD = 1.5;

/**
 * Build a fully-populated RouteResult from an ordered list of node IDs
 * and edges, plus the weighted cost from Dijkstra.
 */
export function buildRouteResult(
  nodeIds: string[],
  edges: GraphEdge[],
  nodeMap: Map<string, GraphNode>,
  weightedCost: number,
): RouteResult {
  let distance = 0;
  let stairsCount = 0;
  let steepDistance = 0;
  let unknownSlopeDistance = 0;
  let pavedDistance = 0;
  let maxKnownSlopeFactor: number | null = null;

  const coordinates: [number, number][] = [];

  for (let i = 0; i < nodeIds.length; i++) {
    // Add node position
    const node = nodeMap.get(nodeIds[i]);
    if (i === 0 && node) {
      coordinates.push([node.lat, node.lon]);
    }

    if (i < edges.length) {
      const edge = edges[i];
      distance += edge.distance;

      if (edge.stairs) stairsCount++;

      if (edge.slopeFactor !== null) {
        if (maxKnownSlopeFactor === null || edge.slopeFactor > maxKnownSlopeFactor) {
          maxKnownSlopeFactor = edge.slopeFactor;
        }
        if (edge.slopeFactor >= STEEP_THRESHOLD) {
          steepDistance += edge.distance;
        }
      } else {
        unknownSlopeDistance += edge.distance;
      }

      if (edge.surface !== null && PAVED_SURFACES.has(edge.surface)) {
        pavedDistance += edge.distance;
      }

      // Add edge intermediate geometry
      const isForward = edge.from === nodeIds[i];
      const geomPoints = isForward
        ? edge.geometry
        : [...edge.geometry].reverse();
      for (const pt of geomPoints) {
        coordinates.push(pt);
      }

      // Add end-of-edge node
      const endNode = nodeMap.get(nodeIds[i + 1]);
      if (endNode) {
        coordinates.push([endNode.lat, endNode.lon]);
      }
    }
  }

  return {
    nodeIds,
    edgeIds: edges.map((e) => e.id),
    coordinates,
    distance,
    weightedCost,
    stairsCount,
    steepDistance,
    unknownSlopeDistance,
    pavedDistance,
    maxKnownSlopeFactor,
  };
}

/**
 * Heuristic accessibility score (0–100, higher = more accessible).
 * Used internally to rank candidate routes; not part of the shared contract.
 */
export function accessibilityScore(r: RouteResult): number {
  if (r.distance === 0) return 100;

  let score = 100;

  // Stair penalty
  score -= r.stairsCount * 15;

  // Steep-slope penalty
  if (r.maxKnownSlopeFactor !== null && r.maxKnownSlopeFactor > STEEP_THRESHOLD) {
    score -= Math.min(30, (r.maxKnownSlopeFactor - STEEP_THRESHOLD) * 20);
  }

  // Unpaved-fraction penalty
  const pavedFraction = r.distance > 0 ? r.pavedDistance / r.distance : 1;
  score -= (1 - pavedFraction) * 20;

  // Unknown-slope penalty
  if (r.unknownSlopeDistance > 0) score -= 5;

  return Math.max(0, Math.min(100, Math.round(score)));
}
