/**
 * Routing engine tests – synthetic campus graph + real processed UBC graph.
 *
 * Synthetic topology (every segment is a directed -f/-r pair, as the data
 * pipeline emits; slope factors use the real UBC classes 2/4/8 or null):
 *
 *   A ──100m,f2,paved── B ──100m,f2,paved── C
 *   |                    |                   |
 *   150m,f8,paved       120m,null,paved     80m,STAIRS,f2,paved
 *   |                    |                   |
 *   D ──100m,f2,paved── E ──100m,f2,paved── F
 *    \___160m,null,gravel_____________________/   (D─F)
 *                        |
 *                       60m,BLOCKED
 *                        |
 *                        G
 *   H  (disconnected island – no edges)
 *
 * Routes A→F with stairs avoided:
 *   A→D→F    = 310 m  (factor-8 A→D)  ← shortest feasible
 *   A→B→E→F  = 320 m  (only factor 2 + unknown) ← gentler by known slope
 *   A→D→E→F  = 350 m
 * With stairs allowed: A→B→C→F = 280 m.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { calculateRoutes, edgeCost } from '../lib/routing';
import { compareRoutes } from '../lib/route-stats';
import { MinPriorityQueue } from '../lib/priority-queue';
import type { CampusGraph, GraphNode, GraphEdge, RoutingPreferences, RouteResult } from '../lib/types';

// ── Helpers ─────────────────────────────────────────────────

const N: Record<string, GraphNode> = {
  A: { id: 'A', lat: 49.26, lon: -123.25 },
  B: { id: 'B', lat: 49.26, lon: -123.249 },
  C: { id: 'C', lat: 49.26, lon: -123.248 },
  D: { id: 'D', lat: 49.259, lon: -123.25 },
  E: { id: 'E', lat: 49.259, lon: -123.249 },
  F: { id: 'F', lat: 49.259, lon: -123.248 },
  G: { id: 'G', lat: 49.258, lon: -123.249 },
  H: { id: 'H', lat: 49.265, lon: -123.245 },
};

/** Directed edge pair, like the data pipeline: `${id}-f` (a→b) and `${id}-r` (b→a). */
function pair(id: string, a: string, b: string, distance: number, opts: Partial<GraphEdge> = {}): GraphEdge[] {
  const base = { distance, stairs: false, slopeFactor: 2 as number | null, surface: 'paved' as string | null, wheelchair: null, blocked: false, slopeSource: null, ...opts };
  const ga: [number, number] = [N[a].lat, N[a].lon], gb: [number, number] = [N[b].lat, N[b].lon];
  return [
    { id: `${id}-f`, from: a, to: b, geometry: [ga, gb], ...base },
    { id: `${id}-r`, from: b, to: a, geometry: [gb, ga], ...base },
  ];
}

function createTestGraph(): CampusGraph {
  return {
    nodes: Object.values(N),
    edges: [
      ...pair('e1', 'A', 'B', 100),
      ...pair('e2', 'B', 'C', 100),
      ...pair('e3', 'C', 'F', 80, { stairs: true }),
      ...pair('e4', 'A', 'D', 150, { slopeFactor: 8 }),
      ...pair('e5', 'D', 'E', 100),
      ...pair('e6', 'B', 'E', 120, { slopeFactor: null }),
      ...pair('e7', 'E', 'F', 100),
      ...pair('e8', 'E', 'G', 60, { blocked: true }),
      ...pair('e9', 'D', 'F', 160, { slopeFactor: null, surface: 'gravel' }),
    ],
  };
}

function defaultPrefs(overrides?: Partial<RoutingPreferences>): RoutingPreferences {
  return { avoidStairs: true, preferPaved: true, slopeSensitivity: 1, maxDetourPercent: 30, penalizeUnknown: true, ...overrides };
}

const allRoutes = (r: ReturnType<typeof calculateRoutes>) =>
  [r.shortest, r.recommended, ...r.alternatives].filter((x): x is RouteResult => x !== null);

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

  it('handles duplicate priorities', () => {
    const pq = new MinPriorityQueue<string>();
    pq.insert('x', 1);
    pq.insert('y', 1);
    pq.insert('z', 1);
    const values = [pq.extractMin()!.value, pq.extractMin()!.value, pq.extractMin()!.value];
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

// ── Routing Engine (synthetic) ──────────────────────────────

describe('calculateRoutes (synthetic graph)', () => {
  const graph = createTestGraph();

  describe('basic routing', () => {
    it('finds a route between connected nodes', () => {
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs());
      expect(r.recommended!.nodeIds[0]).toBe('A');
      expect(r.recommended!.nodeIds.at(-1)).toBe('F');
    });

    it('handles same start and end', () => {
      const r = calculateRoutes(graph, 'A', 'A', defaultPrefs());
      expect(r.shortest!.distance).toBe(0);
      expect(r.shortest!.nodeIds).toEqual(['A']);
    });

    it('returns null for nonexistent start or end node', () => {
      expect(calculateRoutes(graph, 'Z', 'F', defaultPrefs()).shortest).toBeNull();
      expect(calculateRoutes(graph, 'A', 'Z', defaultPrefs()).recommended).toBeNull();
    });

    it('edge ids, node ids and coordinates are consistent and free of duplicates', () => {
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs());
      for (const route of allRoutes(r)) {
        expect(route.edgeIds.length).toBe(route.nodeIds.length - 1);
        expect(route.coordinates.length).toBe(route.nodeIds.length);
        for (let i = 1; i < route.coordinates.length; i++) {
          expect(route.coordinates[i]).not.toEqual(route.coordinates[i - 1]);
        }
        expect(route.coordinates[0]).toEqual([N.A.lat, N.A.lon]);
        expect(route.coordinates.at(-1)).toEqual([N.F.lat, N.F.lon]);
      }
    });
  });

  describe('directed edges', () => {
    it('respects a blocked direction (no bidirectional shortcut through the open twin)', () => {
      const g: CampusGraph = { ...graph, edges: graph.edges.map((e) => (e.id === 'e1-r' ? { ...e, blocked: true } : e)) };
      const back = calculateRoutes(g, 'B', 'A', defaultPrefs({ maxDetourPercent: 100 }));
      expect(back.shortest).not.toBeNull();
      for (const route of allRoutes(back)) expect(route.edgeIds).not.toContain('e1-r');
      expect(calculateRoutes(g, 'A', 'B', defaultPrefs()).shortest!.edgeIds).toEqual(['e1-f']);
    });

    it('reports the directed edge actually traversed', () => {
      expect(calculateRoutes(graph, 'B', 'A', defaultPrefs()).shortest!.edgeIds).toEqual(['e1-r']);
    });
  });

  describe('steep vs gentle route preference', () => {
    it('recommends the longer route that avoids the factor-8 segment', () => {
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs());
      expect(r.shortest!.distance).toBe(310);
      expect(r.recommended!.distance).toBe(320);
      expect(r.recommended!.nodeIds).not.toContain('D');
      expect(r.recommended!.steepDistance).toBeLessThan(r.shortest!.steepDistance);
      expect(r.recommended!.weightedCost).toBeLessThan(r.shortest!.weightedCost);
    });

    it('zero slope sensitivity with other preferences neutral recommends the shortest route', () => {
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs({ slopeSensitivity: 0, preferPaved: false, penalizeUnknown: false }));
      expect(r.recommended).toBe(r.shortest);
      expect(r.recommended!.distance).toBe(310);
    });

    it('ranks candidates by the user\'s own cost, not by the discovery profile', () => {
      const prefs = defaultPrefs();
      const r = calculateRoutes(graph, 'A', 'F', prefs);
      for (const alt of r.alternatives) expect(alt.weightedCost).toBeGreaterThanOrEqual(r.recommended!.weightedCost);
    });

    it('clamps out-of-range slope sensitivity to [0, 1]', () => {
      const hi = calculateRoutes(graph, 'A', 'F', defaultPrefs({ slopeSensitivity: 5 }));
      const one = calculateRoutes(graph, 'A', 'F', defaultPrefs({ slopeSensitivity: 1 }));
      expect(hi.recommended!.weightedCost).toBe(one.recommended!.weightedCost);
    });
  });

  describe('maximum detour enforcement', () => {
    it('recommended route and all alternatives stay within the detour budget', () => {
      for (const pctAllowed of [0, 2, 20, 30, 100]) {
        const r = calculateRoutes(graph, 'A', 'F', defaultPrefs({ maxDetourPercent: pctAllowed }));
        const max = r.shortest!.distance * (1 + pctAllowed / 100) + 1e-6;
        for (const route of allRoutes(r)) expect(route.distance).toBeLessThanOrEqual(max);
      }
    });

    it('with a tight budget, falls back to the shortest feasible route', () => {
      // 2 %: 310 m → max 316.2 m; the 320 m alternative is excluded.
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs({ maxDetourPercent: 2 }));
      expect(r.recommended).toBe(r.shortest);
    });

    it('alternatives never repeat the shortest or recommended route', () => {
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs({ maxDetourPercent: 100 }));
      const ids = allRoutes(r).filter((x) => x !== r.shortest).map((x) => x.edgeIds.join());
      expect(new Set(ids).size).toBe(ids.length);
      for (const alt of r.alternatives) expect(alt.edgeIds.join()).not.toBe(r.shortest!.edgeIds.join());
    });
  });

  describe('hard constraints', () => {
    it('avoidStairs: no route contains stairs', () => {
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs({ maxDetourPercent: 100 }));
      for (const route of allRoutes(r)) expect(route.stairsCount).toBe(0);
    });

    it('avoidStairs=false: the shortest route may use stairs', () => {
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs({ avoidStairs: false }));
      expect(r.shortest!.distance).toBe(280);
      expect(r.shortest!.stairsCount).toBe(1);
    });

    it('avoidStairs excludes known wheelchair=no segments', () => {
      const g: CampusGraph = { ...graph, edges: graph.edges.map((e) => (e.id.startsWith('e9') ? { ...e, wheelchair: 'no' } : e)) };
      const r = calculateRoutes(g, 'D', 'F', defaultPrefs({ maxDetourPercent: 100 }));
      for (const route of allRoutes(r)) expect(route.edgeIds.some((id) => id.startsWith('e9'))).toBe(false);
    });

    it('never relaxes a hard constraint: no feasible route → null, not a stair route', () => {
      const g: CampusGraph = { ...graph, edges: graph.edges.filter((e) => !['e7', 'e9'].some((p) => e.id.startsWith(p))) };
      // F is now reachable only via the C→F stairs.
      const r = calculateRoutes(g, 'A', 'F', defaultPrefs());
      expect(r.shortest).toBeNull();
      expect(r.recommended).toBeNull();
      expect(r.alternatives).toEqual([]);
      expect(calculateRoutes(g, 'A', 'F', defaultPrefs({ avoidStairs: false })).shortest!.stairsCount).toBe(1);
    });

    it('cannot reach G (only edge is blocked)', () => {
      expect(calculateRoutes(graph, 'A', 'G', defaultPrefs()).shortest).toBeNull();
    });

    it('reroutes when an edge becomes blocked', () => {
      const g: CampusGraph = { ...graph, edges: graph.edges.map((e) => (e.id.startsWith('e4') ? { ...e, blocked: true } : e)) };
      const r = calculateRoutes(g, 'A', 'F', defaultPrefs());
      expect(r.shortest!.nodeIds).not.toContain('D');
    });
  });

  describe('unknown slope handling', () => {
    it('unknown slope is tracked separately and never counted as steep or flat-known', () => {
      const r = calculateRoutes(graph, 'B', 'E', defaultPrefs());
      expect(r.shortest!.unknownSlopeDistance).toBe(120);
      expect(r.shortest!.steepDistance).toBe(0);
      expect(r.shortest!.maxKnownSlopeFactor).toBeNull();
    });

    it('penalizeUnknown raises cost on unknown slope, scaled by sensitivity', () => {
      const e = graph.edges.find((x) => x.id === 'e6-f')!;
      expect(edgeCost(e, defaultPrefs({ penalizeUnknown: false, preferPaved: false }))).toBe(120);
      expect(edgeCost(e, defaultPrefs({ penalizeUnknown: true, preferPaved: false, slopeSensitivity: 1 }))).toBeCloseTo(150);
      expect(edgeCost(e, defaultPrefs({ penalizeUnknown: true, preferPaved: false, slopeSensitivity: 0 }))).toBe(120);
    });

    it('unknown-slope penalty stays below the mildest known class (does not push routes onto mapped slopes)', () => {
      const unknown = graph.edges.find((x) => x.id === 'e6-f')!;
      const f2 = { ...unknown, slopeFactor: 2 };
      for (const s of [0.1, 0.5, 1]) {
        const p = defaultPrefs({ slopeSensitivity: s, preferPaved: false });
        expect(edgeCost(unknown, p)).toBeLessThan(edgeCost(f2, p));
      }
    });
  });

  describe('surface preference', () => {
    it('preferPaved penalises known non-paved surfaces', () => {
      const gravel = graph.edges.find((x) => x.id === 'e9-f')!;
      const off = edgeCost(gravel, defaultPrefs({ preferPaved: false, penalizeUnknown: false }));
      const on = edgeCost(gravel, defaultPrefs({ preferPaved: true, penalizeUnknown: false }));
      expect(on).toBeGreaterThan(off);
    });

    it('reports paved distance', () => {
      expect(calculateRoutes(graph, 'A', 'B', defaultPrefs()).shortest!.pavedDistance).toBe(100);
    });
  });

  describe('route statistics', () => {
    it('steepDistance counts known factor >= 4 only', () => {
      const r = calculateRoutes(graph, 'A', 'D', defaultPrefs({ maxDetourPercent: 0 }));
      expect(r.shortest!.steepDistance).toBe(150);
      expect(r.shortest!.maxKnownSlopeFactor).toBe(8);
      const ab = calculateRoutes(graph, 'A', 'B', defaultPrefs());
      expect(ab.shortest!.steepDistance).toBe(0); // factor 2 is not "steep"
      expect(ab.shortest!.maxKnownSlopeFactor).toBe(2);
    });

    it('compareRoutes exposes the trade-off for explanations', () => {
      const r = calculateRoutes(graph, 'A', 'F', defaultPrefs());
      const t = compareRoutes(r.shortest!, r.recommended!);
      expect(t.extraDistance).toBe(10);
      expect(t.steepDistanceAvoided).toBe(150);
      expect(t.costReductionPercent).toBeGreaterThan(0);
    });
  });
});

// ── Real processed UBC graph ────────────────────────────────

const GRAPH_FILE = join(process.cwd(), 'data', 'processed', 'campus-graph.json');
const hasGraph = existsSync(GRAPH_FILE);

describe.skipIf(!hasGraph)('calculateRoutes (real UBC graph — run `node scripts/preprocess-data.ts` first)', () => {
  const graph: CampusGraph = hasGraph ? JSON.parse(readFileSync(GRAPH_FILE, 'utf8')) : { nodes: [], edges: [] };
  const base: RoutingPreferences = { avoidStairs: true, preferPaved: false, penalizeUnknown: false, slopeSensitivity: 1, maxDetourPercent: 30 };
  const PAIRS: [string, string, string][] = [
    ['Brain Health Centre → Swing Space', 'n12674021417', 'n1149427664'],
    ['Frederic Wood Theatre → Millennial Time Machine', 'n677177245', 'n5470278437'],
    ['Swing Space → Tim Hortons', 'n1149427664', 'n7418077158'],
  ];
  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));

  for (const [name, a, b] of PAIRS) {
    describe(name, () => {
      it('sensitivity 1 + 30% detour recommends a longer route with less known high slope-cost distance', () => {
        const r = calculateRoutes(graph, a, b, base);
        expect(r.recommended!.distance).toBeGreaterThan(r.shortest!.distance);
        expect(r.recommended!.distance).toBeLessThanOrEqual(r.shortest!.distance * 1.3 + 1e-6);
        expect(r.recommended!.steepDistance).toBeLessThan(r.shortest!.steepDistance);
      });

      it('10% detour rejects the longer alternative', () => {
        const r30 = calculateRoutes(graph, a, b, base);
        const r10 = calculateRoutes(graph, a, b, { ...base, maxDetourPercent: 10 });
        expect(r10.recommended!.distance).toBeLessThanOrEqual(r10.shortest!.distance * 1.1 + 1e-6);
        expect(r10.recommended!.distance).toBeLessThan(r30.recommended!.distance);
      });

      it('zero sensitivity recommends the shortest feasible route', () => {
        const r = calculateRoutes(graph, a, b, { ...base, slopeSensitivity: 0 });
        expect(r.recommended).toBe(r.shortest);
      });

      it('no stairs, no blocked or wheelchair=no edges on any route; geometry matches edges', () => {
        const r = calculateRoutes(graph, a, b, base);
        for (const route of allRoutes(r)) {
          expect(route.stairsCount).toBe(0);
          for (const id of route.edgeIds) {
            const e = edgeById.get(id)!;
            expect(e.blocked || e.stairs || e.wheelchair === 'no').toBe(false);
          }
          expect(route.coordinates.length).toBe(route.nodeIds.length);
        }
      });
    });
  }

  it('performance: a full calculateRoutes call on the real graph is fast', () => {
    calculateRoutes(graph, PAIRS[0][1], PAIRS[0][2], base); // warm cache
    const t = performance.now();
    for (let i = 0; i < 5; i++) calculateRoutes(graph, PAIRS[0][1], PAIRS[0][2], { ...base, slopeSensitivity: 0.2 * i });
    expect((performance.now() - t) / 5).toBeLessThan(300);
  });
});
