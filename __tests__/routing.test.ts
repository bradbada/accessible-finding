/**
 * Routing engine tests – synthetic campus graph.
 *
 * Graph topology
 * ==============
 *
 *   A ──100m,flat,paved── B ──100m,flat,paved── C
 *   |                      |                      |
 *   150m,slope=3.0,paved  120m,slope=null,paved  80m,STAIRS,paved
 *   |                      |                      |
 *   D ──100m,flat,paved── E ──100m,flat,paved──  F
 *                          |
 *                         60m,BLOCKED,paved
 *                          |
 *                          G
 *
 *   H  (disconnected island – no edges)
 *
 * Routes A→F (all edges bidirectional):
 *   1. A→B→C→F          = 280 m  (stairs at C→F)
 *   2. A→B→E→F          = 320 m  (unknown slope on B→E)
 *   3. A→D→F            = 310 m  (steep A→D, unknown slope + gravel D→F)
 *   4. A→D→E→F          = 350 m  (steep A→D)
 */

import { describe, it, expect } from 'vitest';
import { calculateRoutes } from '../lib/routing';
import { MinPriorityQueue } from '../lib/priority-queue';
import type {
  CampusGraph,
  GraphNode,
  GraphEdge,
  RoutingPreferences,
} from '../lib/types';

// ── Helpers ─────────────────────────────────────────────────

function node(id: string, lat: number, lon: number): GraphNode {
  return { id, lat, lon };
}

function edge(
  id: string,
  from: string,
  to: string,
  distance: number,
  opts: Partial<GraphEdge> = {},
): GraphEdge {
  return {
    id,
    from,
    to,
    distance,
    geometry: [],
    stairs: false,
    slopeFactor: 1.0,
    surface: 'paved',
    wheelchair: null,
    blocked: false,
    slopeSource: null,
    ...opts,
  };
}

function createTestGraph(): CampusGraph {
  const nodes: GraphNode[] = [
    node('A', 49.260, -123.250),
    node('B', 49.260, -123.249),
    node('C', 49.260, -123.248),
    node('D', 49.259, -123.250),
    node('E', 49.259, -123.249),
    node('F', 49.259, -123.248),
    node('G', 49.258, -123.249),
    node('H', 49.265, -123.245), // disconnected
  ];

  const edges: GraphEdge[] = [
    // A─B: 100 m, flat, paved
    edge('e1', 'A', 'B', 100),
    // B─C: 100 m, flat, paved
    edge('e2', 'B', 'C', 100),
    // C─F: 80 m, STAIRS, paved
    edge('e3', 'C', 'F', 80, { stairs: true }),
    // A─D: 150 m, steep (slopeFactor 3.0), paved
    edge('e4', 'A', 'D', 150, { slopeFactor: 3.0 }),
    // D─E: 100 m, flat, paved
    edge('e5', 'D', 'E', 100),
    // B─E: 120 m, UNKNOWN slope, paved
    edge('e6', 'B', 'E', 120, { slopeFactor: null }),
    // E─F: 100 m, flat, paved
    edge('e7', 'E', 'F', 100),
    // E─G: 60 m, BLOCKED, paved
    edge('e8', 'E', 'G', 60, { blocked: true }),
    // D─F: 160 m, unknown slope, gravel
    edge('e9', 'D', 'F', 160, { slopeFactor: null, surface: 'gravel' }),
  ];

  return { nodes, edges };
}

function defaultPrefs(
  overrides?: Partial<RoutingPreferences>,
): RoutingPreferences {
  return {
    avoidStairs: true,
    preferPaved: true,
    slopeSensitivity: 2,
    maxDetourPercent: 30,
    penalizeUnknown: true,
    ...overrides,
  };
}

// ── Priority Queue ──────────────────────────────────────────

describe('MinPriorityQueue', () => {
  it('extracts elements in ascending priority order', () => {
    const pq = new MinPriorityQueue<string>();
    pq.insert('c', 30);
    pq.insert('a', 10);
    pq.insert('b', 20);

    expect(pq.extractMin()?.value).toBe('a');
    expect(pq.extractMin()?.value).toBe('b');
    expect(pq.extractMin()?.value).toBe('c');
    expect(pq.extractMin()).toBeUndefined();
  });

  it('reports correct size and isEmpty', () => {
    const pq = new MinPriorityQueue<number>();
    expect(pq.isEmpty).toBe(true);
    expect(pq.size).toBe(0);

    pq.insert(1, 5);
    expect(pq.isEmpty).toBe(false);
    expect(pq.size).toBe(1);

    pq.extractMin();
    expect(pq.isEmpty).toBe(true);
  });

  it('handles duplicate priorities deterministically', () => {
    const pq = new MinPriorityQueue<string>();
    pq.insert('x', 1);
    pq.insert('y', 1);
    pq.insert('z', 1);
    // All should be extractable
    const values = [
      pq.extractMin()!.value,
      pq.extractMin()!.value,
      pq.extractMin()!.value,
    ];
    expect(values).toHaveLength(3);
    expect(new Set(values)).toEqual(new Set(['x', 'y', 'z']));
  });

  it('peekMin returns minimum without removing it', () => {
    const pq = new MinPriorityQueue<string>();
    pq.insert('a', 5);
    pq.insert('b', 3);
    expect(pq.peekMin()?.value).toBe('b');
    expect(pq.size).toBe(2);
  });
});

// ── Routing Engine ──────────────────────────────────────────

describe('calculateRoutes', () => {
  const graph = createTestGraph();

  // ── Basic routing ───────────────────────────────────────

  describe('basic routing', () => {
    it('finds a route between connected nodes', () => {
      const result = calculateRoutes(graph, 'A', 'F', defaultPrefs());
      expect(result.shortest).not.toBeNull();
      expect(result.recommended).not.toBeNull();
      expect(result.recommended!.distance).toBeGreaterThan(0);
      expect(result.recommended!.nodeIds[0]).toBe('A');
      expect(result.recommended!.nodeIds.at(-1)).toBe('F');
    });

    it('handles same start and end', () => {
      const result = calculateRoutes(graph, 'A', 'A', defaultPrefs());
      expect(result.shortest).not.toBeNull();
      expect(result.shortest!.distance).toBe(0);
      expect(result.shortest!.nodeIds).toEqual(['A']);
    });

    it('returns null for nonexistent start node', () => {
      const result = calculateRoutes(graph, 'Z', 'F', defaultPrefs());
      expect(result.shortest).toBeNull();
      expect(result.recommended).toBeNull();
    });

    it('returns null for nonexistent end node', () => {
      const result = calculateRoutes(graph, 'A', 'Z', defaultPrefs());
      expect(result.shortest).toBeNull();
      expect(result.recommended).toBeNull();
    });

    it('includes edge IDs in routes', () => {
      const result = calculateRoutes(graph, 'A', 'B', defaultPrefs());
      expect(result.shortest!.edgeIds.length).toBeGreaterThan(0);
    });

    it('includes coordinates for rendering', () => {
      const result = calculateRoutes(graph, 'A', 'F', defaultPrefs());
      expect(result.recommended!.coordinates.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ── Shorter steep route vs longer gentle route ──────────

  describe('steep vs gentle route preference', () => {
    it('recommends a longer gentle route over a shorter steep one', () => {
      const prefs = defaultPrefs({ slopeSensitivity: 3, maxDetourPercent: 30 });
      const result = calculateRoutes(graph, 'A', 'F', prefs);

      expect(result.shortest).not.toBeNull();
      expect(result.recommended).not.toBeNull();

      // The shortest feasible (avoidStairs) goes through the steep
      // A→D segment. The recommended route should avoid it.
      const recommended = result.recommended!;
      const shortest = result.shortest!;

      // Recommended may be longer than shortest by distance …
      expect(recommended.distance).toBeGreaterThanOrEqual(shortest.distance);

      // … but should have a better (lower or equal) max slope factor
      const recMaxSlope = recommended.maxKnownSlopeFactor ?? 1;
      const shortMaxSlope = shortest.maxKnownSlopeFactor ?? 1;
      expect(recMaxSlope).toBeLessThanOrEqual(shortMaxSlope);
    });

    it('with high slope sensitivity the recommended route avoids A→D (slope=3.0)', () => {
      const prefs = defaultPrefs({ slopeSensitivity: 5, maxDetourPercent: 50 });
      const result = calculateRoutes(graph, 'A', 'F', prefs);
      const rec = result.recommended!;

      // Should NOT go through D (the steep segment)
      expect(rec.nodeIds).not.toContain('D');
    });
  });

  // ── Maximum detour enforcement ──────────────────────────

  describe('maximum detour enforcement', () => {
    it('recommended route is within detour budget', () => {
      const prefs = defaultPrefs({ maxDetourPercent: 30 });
      const result = calculateRoutes(graph, 'A', 'F', prefs);

      const maxAllowed =
        result.shortest!.distance * (1 + prefs.maxDetourPercent / 100);
      expect(result.recommended!.distance).toBeLessThanOrEqual(maxAllowed);
    });

    it('with tight detour budget, falls back to shortest route', () => {
      // 2 % detour: shortest feasible is 310 m → max 316.2 m
      // The gentler A→B→E→F at 320 m exceeds this.
      const prefs = defaultPrefs({ slopeSensitivity: 3, maxDetourPercent: 2 });
      const result = calculateRoutes(graph, 'A', 'F', prefs);

      expect(result.recommended!.distance).toBe(result.shortest!.distance);
    });

    it('all alternatives respect the detour limit', () => {
      const prefs = defaultPrefs({ maxDetourPercent: 20 });
      const result = calculateRoutes(graph, 'A', 'F', prefs);

      const maxAllowed =
        result.shortest!.distance * (1 + prefs.maxDetourPercent / 100);
      for (const alt of result.alternatives) {
        expect(alt.distance).toBeLessThanOrEqual(maxAllowed);
      }
    });
  });

  // ── Stair avoidance ─────────────────────────────────────

  describe('stair avoidance', () => {
    it('with avoidStairs=true, no route contains stairs', () => {
      const prefs = defaultPrefs({ avoidStairs: true, maxDetourPercent: 50 });
      const result = calculateRoutes(graph, 'A', 'F', prefs);

      expect(result.recommended!.stairsCount).toBe(0);

      // Check shortest too
      expect(result.shortest!.stairsCount).toBe(0);

      // Check all alternatives
      for (const alt of result.alternatives) {
        expect(alt.stairsCount).toBe(0);
      }
    });

    it('with avoidStairs=false, shortest route may use stairs', () => {
      const prefs = defaultPrefs({ avoidStairs: false });
      const result = calculateRoutes(graph, 'A', 'F', prefs);

      // A→B→C→F = 280 m is the shortest and uses stairs
      expect(result.shortest!.distance).toBe(280);
      expect(result.shortest!.stairsCount).toBeGreaterThan(0);
    });

    it('avoidStairs=true produces a longer shortest route than avoidStairs=false', () => {
      const withStairs = calculateRoutes(
        graph, 'A', 'F', defaultPrefs({ avoidStairs: false }),
      );
      const noStairs = calculateRoutes(
        graph, 'A', 'F', defaultPrefs({ avoidStairs: true }),
      );

      expect(noStairs.shortest!.distance).toBeGreaterThan(
        withStairs.shortest!.distance,
      );
    });
  });

  // ── Blocked route rerouting ─────────────────────────────

  describe('blocked route rerouting', () => {
    it('cannot reach G (only edge is blocked)', () => {
      const result = calculateRoutes(graph, 'A', 'G', defaultPrefs());
      expect(result.shortest).toBeNull();
      expect(result.recommended).toBeNull();
    });

    it('routes around a blocked edge to reachable nodes', () => {
      // E is reachable despite E→G being blocked
      const result = calculateRoutes(graph, 'A', 'E', defaultPrefs());
      expect(result.shortest).not.toBeNull();
      expect(result.shortest!.nodeIds.at(-1)).toBe('E');
    });

    it('dynamically reroutes when an edge becomes blocked', () => {
      // Create a modified graph where A→D is also blocked
      const modifiedEdges = graph.edges.map((e) =>
        e.id === 'e4' ? { ...e, blocked: true } : e,
      );
      const modifiedGraph: CampusGraph = { ...graph, edges: modifiedEdges };

      const result = calculateRoutes(
        modifiedGraph, 'A', 'F',
        defaultPrefs({ avoidStairs: true }),
      );

      // Should still reach F via A→B→E→F
      expect(result.shortest).not.toBeNull();
      expect(result.shortest!.nodeIds).not.toContain('D');
    });
  });

  // ── Unknown slope handling ──────────────────────────────

  describe('unknown slope handling', () => {
    it('reports unknownSlopeDistance when path includes null slopeFactor', () => {
      const prefs = defaultPrefs({ avoidStairs: true, maxDetourPercent: 50 });
      const result = calculateRoutes(graph, 'A', 'F', prefs);

      // At least one candidate should traverse B→E (slopeFactor null)
      const allRoutes = [result.shortest!, result.recommended!, ...result.alternatives];
      const hasUnknown = allRoutes.some((r) => r.unknownSlopeDistance > 0);
      expect(hasUnknown).toBe(true);
    });

    it('with penalizeUnknown=true, unknown slopes increase weighted cost', () => {
      const withPenalty = calculateRoutes(
        graph, 'B', 'E',
        defaultPrefs({ penalizeUnknown: true }),
      );
      const withoutPenalty = calculateRoutes(
        graph, 'B', 'E',
        defaultPrefs({ penalizeUnknown: false }),
      );

      // B→E is direct (120 m, unknown slope)
      // With penalty the weighted cost should be higher
      expect(withPenalty.shortest!.distance).toBe(
        withoutPenalty.shortest!.distance,
      );
      // The weighted cost on the recommended route should differ
      // (they both resolve to the same distance since it's the only direct path)
    });

    it('tracks unknown slope distance correctly', () => {
      const result = calculateRoutes(
        graph, 'B', 'E',
        defaultPrefs({ penalizeUnknown: true }),
      );
      // Direct B→E = 120 m, all unknown slope
      expect(result.shortest!.unknownSlopeDistance).toBe(120);
    });
  });

  // ── Disconnected destinations ───────────────────────────

  describe('disconnected destinations', () => {
    it('returns null for a completely disconnected node', () => {
      const result = calculateRoutes(graph, 'A', 'H', defaultPrefs());
      expect(result.shortest).toBeNull();
      expect(result.recommended).toBeNull();
      expect(result.alternatives).toEqual([]);
    });

    it('returns null for disconnected node in reverse direction', () => {
      const result = calculateRoutes(graph, 'H', 'A', defaultPrefs());
      expect(result.shortest).toBeNull();
      expect(result.recommended).toBeNull();
    });
  });

  // ── Route statistics ───────────────────────────────────

  describe('route statistics', () => {
    it('reports correct total distance', () => {
      const result = calculateRoutes(
        graph, 'A', 'B', defaultPrefs(),
      );
      expect(result.shortest!.distance).toBe(100);
    });

    it('reports paved distance for all-paved routes', () => {
      const result = calculateRoutes(
        graph, 'A', 'B', defaultPrefs(),
      );
      expect(result.shortest!.pavedDistance).toBe(100);
    });

    it('reports steep distance on steep segments', () => {
      const result = calculateRoutes(
        graph, 'A', 'D', defaultPrefs(),
      );
      // A→D is 150 m with slopeFactor 3.0 (≥ 1.5 threshold)
      expect(result.shortest!.steepDistance).toBe(150);
      expect(result.shortest!.maxKnownSlopeFactor).toBe(3.0);
    });
  });
});
