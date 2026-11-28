/**
 * Route statistics computation and geometry reconstruction.
 *
 * Operates on the shared types from lib/types.ts.
 */

import type { GraphEdge, GraphNode, RouteResult } from './types';

/** Surfaces treated as paved for statistics and the preferPaved penalty (raw OSM values). */
export const PAVED_SURFACES = new Set([
  'paved',
  'asphalt',
  'concrete',
  'concrete:plates',
  'concrete:lanes',
  'paving_stones',
  'sett',
]);

/**
 * `steepDistance` counts known UBC slope factors >= this value (factors 4 and 8,
 * the "high slope-cost" classes). Factor 2 is the mildest known class and is not
 * reported as steep. Factors are relative costs, not gradients.
 */
export const STEEP_THRESHOLD = 4;

/**
 * Build a fully-populated RouteResult from an ordered list of node IDs and the
 * directed edges traversed between them, plus the route's preference cost.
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
  const start = nodeMap.get(nodeIds[0]);
  if (start) coordinates.push([start.lat, start.lon]);

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    distance += edge.distance;

    if (edge.stairs) stairsCount++;

    if (edge.slopeFactor !== null) {
      if (maxKnownSlopeFactor === null || edge.slopeFactor > maxKnownSlopeFactor) {
        maxKnownSlopeFactor = edge.slopeFactor;
      }
      if (edge.slopeFactor >= STEEP_THRESHOLD) steepDistance += edge.distance;
    } else {
      unknownSlopeDistance += edge.distance;
    }

    if (edge.surface !== null && PAVED_SURFACES.has(edge.surface)) {
      pavedDistance += edge.distance;
    }

    // Edges are directed, so geometry already runs from edge.from to edge.to.
    // Skip the first point (it equals the previous end point) to avoid duplicates.
    if (edge.geometry.length >= 2) {
      for (let k = 1; k < edge.geometry.length; k++) coordinates.push(edge.geometry[k]);
    } else {
      const end = nodeMap.get(nodeIds[i + 1]);
      if (end) coordinates.push([end.lat, end.lon]);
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

/** Numbers the UI needs to explain a recommendation. All values are derived from RouteResult. */
export interface RouteTradeoff {
  extraDistance: number; // metres (recommended − shortest)
  extraDistancePercent: number;
  steepDistanceAvoided: number; // metres of known factor 4/8 avoided (negative = added)
  stairsAvoided: number;
  pavedDistanceGained: number;
  shortestUnknownSlopePercent: number;
  recommendedUnknownSlopePercent: number;
  /** True when the recommended route has more unknown-slope share: it is NOT confirmed gentler. */
  moreUnknownSlope: boolean;
  costReductionPercent: number; // by the user's preference cost
}

export function compareRoutes(shortest: RouteResult, recommended: RouteResult): RouteTradeoff {
  const pct = (part: number, whole: number) => (whole > 0 ? (100 * part) / whole : 0);
  const su = pct(shortest.unknownSlopeDistance, shortest.distance);
  const ru = pct(recommended.unknownSlopeDistance, recommended.distance);
  return {
    extraDistance: recommended.distance - shortest.distance,
    extraDistancePercent: pct(recommended.distance - shortest.distance, shortest.distance),
    steepDistanceAvoided: shortest.steepDistance - recommended.steepDistance,
    stairsAvoided: shortest.stairsCount - recommended.stairsCount,
    pavedDistanceGained: recommended.pavedDistance - shortest.pavedDistance,
    shortestUnknownSlopePercent: su,
    recommendedUnknownSlopePercent: ru,
    moreUnknownSlope: ru > su + 0.5,
    costReductionPercent: pct(shortest.weightedCost - recommended.weightedCost, shortest.weightedCost),
  };
}
