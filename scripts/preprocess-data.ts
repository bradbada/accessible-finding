/**
 * AccessPath one-time data preprocessing.
 *
 *   node scripts/preprocess-data.ts          (Node >= 23.6, native TS stripping)
 *
 * Inputs  (local only, UBC GIS reuse permissions unconfirmed):
 *   data/ubc-pedestrian-network.json, data/ubc-accessibility-features.json,
 *   data/ubc-slope-barriers.geojson, data/ubc-slope-barriers-part2.geojson
 * Outputs (gitignored): data/processed/campus-graph.json, data/processed/graph-stats.json
 *
 * Conventions: distances in metres, coordinates [lat, lon], directed edges.
 * UBC Attr_Slope (2/4/8) is a relative routing cost, NOT a gradient. Unmatched => null.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-ignore -- explicit .ts extension is required by Node's native type stripping
import { haversine, makeProjector, projectOntoSegment, undirectedAngleDeg, interpolate } from "../lib/geo.ts";
import type { LatLon, XY } from "../lib/geo";
import type { CampusGraph, GraphEdge, GraphNode } from "../lib/types";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "data");
const OUT = join(DATA, "processed");

// ---------- Matching tolerances (conservative) ----------
const MAX_PERP_DIST_M = 5; // both slope endpoints within 5 m of the OSM segment line
const MAX_ANGLE_DEG = 20; // segment alignment
const MIN_COVERAGE = 0.6; // >= 60% of the slope sub-segment must overlap the matched way
const AMBIGUITY_MARGIN_M = 2.5; // a 2nd candidate way within this mean distance => reject
const MIN_SLOPE_SUBSEG_M = 1;
const SNAP_M = 2; // split points closer than this to each other / segment ends are snapped
const GRID_M = 20;

type Tags = Record<string, string>;
interface OsmNode { type: "node"; id: number; lat: number; lon: number; tags?: Tags }
interface OsmWay { type: "way"; id: number; nodes: number[]; tags?: Tags }
type OsmEl = OsmNode | OsmWay | { type: "relation"; id: number; tags?: Tags };

const readJson = (f: string) => JSON.parse(readFileSync(join(DATA, f), "utf8"));
const inc = (o: Record<string, number>, k: string, by = 1) => (o[k] = (o[k] ?? 0) + by);
const r7 = (x: number) => Math.round(x * 1e7) / 1e7;
const r2 = (x: number) => Math.round(x * 100) / 100;

// =====================================================================
// Stage 1/2: parse OSM + merge accessibility attributes by exact OSM ID
// =====================================================================
const net: OsmEl[] = readJson("ubc-pedestrian-network.json").elements;
const acc: OsmEl[] = readJson("ubc-accessibility-features.json").elements;

const osmNodes = new Map<number, OsmNode>();
const osmWays: OsmWay[] = [];
for (const e of net) {
  if (e.type === "node") osmNodes.set(e.id, { ...e, tags: { ...(e.tags ?? {}) } });
  else if (e.type === "way") osmWays.push({ ...e, tags: { ...(e.tags ?? {}) } });
}
const wayById = new Map(osmWays.map((w) => [w.id, w]));

const mergeStats = { nodesMerged: 0, waysMerged: 0, tagsAdded: 0, tagConflictsKeptNetwork: 0, accNodesNotInNetwork: 0, accWaysNotInNetwork: 0, accRelationsIgnored: 0 };
for (const e of acc) {
  if (e.type === "relation") { mergeStats.accRelationsIgnored++; continue; }
  const target = e.type === "node" ? osmNodes.get(e.id) : wayById.get(e.id);
  if (!target) { e.type === "node" ? mergeStats.accNodesNotInNetwork++ : mergeStats.accWaysNotInNetwork++; continue; }
  e.type === "node" ? mergeStats.nodesMerged++ : mergeStats.waysMerged++;
  for (const [k, v] of Object.entries(e.tags ?? {})) {
    const cur = target.tags![k];
    if (cur === undefined) { target.tags![k] = v; mergeStats.tagsAdded++; }
    else if (cur !== v) mergeStats.tagConflictsKeptNetwork++;
  }
}

// ---------- Pedestrian access rules ----------
const FOOT_ALLOWED = new Set(["yes", "designated", "permissive"]);
const FOOT_DENIED = new Set(["no", "private"]);
const ACCESS_DENIED = new Set(["no", "private"]);
const PEDESTRIAN_HIGHWAYS = new Set(["footway", "path", "pedestrian", "steps", "corridor", "cycleway", "living_street", "track", "bridleway"]);
const FOOT_ONEWAY_HIGHWAYS = new Set(["footway", "path", "pedestrian", "steps", "corridor"]);
const IMPASSABLE_BARRIERS = new Set(["wall", "fence", "hedge", "retaining_wall", "city_wall", "ditch"]);

function sidewalkSides(t: Tags): [string | undefined, string | undefined] {
  const s = t.sidewalk;
  let left = t["sidewalk:left"] ?? t["sidewalk:both"];
  let right = t["sidewalk:right"] ?? t["sidewalk:both"];
  if (s === "both" || s === "yes") { left ??= "yes"; right ??= "yes"; }
  else if (s === "no" || s === "none" || s === "separate") { left ??= s; right ??= s; }
  else if (s === "left") { left ??= "yes"; right ??= "no"; }
  else if (s === "right") { left ??= "no"; right ??= "yes"; }
  return [left, right];
}

/** Way-level pedestrian block reason, or null if pedestrians may use it. */
function wayBlockReason(t: Tags): string | null {
  const hw = t.highway ?? "";
  if (FOOT_DENIED.has(t.foot)) return `foot=${t.foot}`;
  if (hw === "construction" || hw === "proposed") return `highway=${hw}`;
  if (FOOT_ALLOWED.has(t.foot)) return null;
  if (ACCESS_DENIED.has(t.access)) return `access=${t.access}`;
  if (!PEDESTRIAN_HIGHWAYS.has(hw)) {
    const [l, r] = sidewalkSides(t);
    const off = (x?: string) => x === "separate" || x === "no" || x === "none";
    if (off(l) && off(r) && (l === "separate" || r === "separate")) return "sidewalk=separate";
  }
  return null;
}

/** Pedestrian direction restriction: "fwd" (only along way), "rev", or null (both). */
function footOneway(t: Tags): "fwd" | "rev" | null {
  const of = t["oneway:foot"];
  if (of === "no") return null;
  if (of === "yes") return "fwd";
  if (of === "-1") return "rev";
  // Plain oneway applies to pedestrians only on pedestrian-specific ways; never on roads.
  if (FOOT_ONEWAY_HIGHWAYS.has(t.highway ?? "")) {
    if (t.oneway === "yes") return "fwd";
    if (t.oneway === "-1") return "rev";
  }
  return null;
}

function nodeBlocked(n: OsmNode): string | null {
  const t = n.tags!;
  if (!t.barrier) return null;
  if (IMPASSABLE_BARRIERS.has(t.barrier)) return `barrier=${t.barrier}`;
  if (t.locked === "yes") return `barrier=${t.barrier};locked`;
  if (FOOT_DENIED.has(t.foot)) return `barrier=${t.barrier};foot=${t.foot}`;
  if (!FOOT_ALLOWED.has(t.foot) && ACCESS_DENIED.has(t.access)) return `barrier=${t.barrier};access=${t.access}`;
  return null;
}

function flipIncline(v?: string): string | undefined {
  if (v === undefined) return undefined;
  if (v === "up") return "down";
  if (v === "down") return "up";
  const m = /^(-?)(\d+(?:\.\d+)?\s*(?:%|°))$/.exec(v.trim());
  if (m) return m[1] ? m[2] : `-${m[2]}`;
  return v;
}

// ---------- Base segments: consecutive OSM node pairs ----------
interface BaseSeg {
  id: string; way: OsmWay; a: OsmNode; b: OsmNode; len: number;
  blockReason: string | null; dir: "fwd" | "rev" | null;
  aXY: XY; bXY: XY;
}
let lat0 = 0, lon0 = 0;
for (const n of osmNodes.values()) { lat0 += n.lat; lon0 += n.lon; }
const proj = makeProjector([lat0 / osmNodes.size, lon0 / osmNodes.size]);

let missingNodeRefs = 0, degenerateSegments = 0;
const segs: BaseSeg[] = [];
const highwayCounts: Record<string, number> = {};
const wayBlockCounts: Record<string, number> = {};
const onewayCounts: Record<string, number> = {};
for (const w of osmWays) {
  const t = w.tags!;
  inc(highwayCounts, t.highway ?? "(none)");
  const blockReason = wayBlockReason(t);
  if (blockReason) inc(wayBlockCounts, blockReason);
  const dir = footOneway(t);
  if (dir) inc(onewayCounts, `${t.highway}:${dir}`);
  for (let i = 0; i < w.nodes.length - 1; i++) {
    const a = osmNodes.get(w.nodes[i]);
    const b = osmNodes.get(w.nodes[i + 1]);
    if (!a || !b) { missingNodeRefs++; continue; }
    if (a.id === b.id) { degenerateSegments++; continue; }
    const len = haversine([a.lat, a.lon], [b.lat, b.lon]);
    if (len === 0) { degenerateSegments++; continue; }
    segs.push({ id: `w${w.id}-${i}`, way: w, a, b, len, blockReason, dir, aXY: proj.toXY([a.lat, a.lon]), bXY: proj.toXY([b.lat, b.lon]) });
  }
}

// =====================================================================
// Stage 3: slope enrichment (UBC GIS) via grid-indexed spatial matching
// =====================================================================
interface SlopeRec { objectId: number; factor: number; coords: LatLon[] }
const slopeRaw = [
  ...readJson("ubc-slope-barriers.geojson").features,
  ...readJson("ubc-slope-barriers-part2.geojson").features,
];
const slopeById = new Map<number, SlopeRec>();
const slopeStats = { recordsRead: slopeRaw.length, duplicatesDropped: 0, invalid: 0, unique: 0, matched: 0, rejectedAmbiguous: 0, rejectedNoCandidate: 0, partiallyMatched: 0, subSegments: 0, subSegmentsMatched: 0 };
for (const f of slopeRaw) {
  const id = f.properties?.OBJECTID;
  const factor = f.properties?.Attr_Slope;
  if (typeof id !== "number" || ![2, 4, 8].includes(factor) || f.geometry?.type !== "LineString") { slopeStats.invalid++; continue; }
  if (slopeById.has(id)) { slopeStats.duplicatesDropped++; continue; }
  slopeById.set(id, { objectId: id, factor, coords: f.geometry.coordinates.map((c: number[]) => [c[1], c[0]] as LatLon) });
}
slopeStats.unique = slopeById.size;

// Grid index over walkable base segments (blocked ways are not candidates).
const grid = new Map<string, number[]>();
const cellKey = (cx: number, cy: number) => `${cx},${cy}`;
segs.forEach((s, idx) => {
  if (s.blockReason) return;
  const pad = MAX_PERP_DIST_M;
  const x0 = Math.floor((Math.min(s.aXY[0], s.bXY[0]) - pad) / GRID_M), x1 = Math.floor((Math.max(s.aXY[0], s.bXY[0]) + pad) / GRID_M);
  const y0 = Math.floor((Math.min(s.aXY[1], s.bXY[1]) - pad) / GRID_M), y1 = Math.floor((Math.max(s.aXY[1], s.bXY[1]) + pad) / GRID_M);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const k = cellKey(x, y);
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(idx);
  }
});

interface Interval { s0: number; s1: number; factor: number; objectId: number }
const intervalsBySeg = new Map<number, Interval[]>();
type Hit = { seg: number; s0: number; s1: number };

/** Match one straight sub-segment of a UBC line to OSM base segments of a single way. */
function matchSubSegment(p1: XY, p2: XY, ls: number): Hit[] | "none" | "ambiguous" {
    const cand = new Set<number>();
    const cells = (p: XY) => [Math.floor(p[0] / GRID_M), Math.floor(p[1] / GRID_M)];
    const [ax, ay] = cells(p1), [bx, by] = cells(p2);
    for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++)
      for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++)
        for (const i of grid.get(cellKey(x, y)) ?? []) cand.add(i);

    // Per candidate way: overlapping portions + overlap-weighted perpendicular distance.
    const byWay = new Map<number, { overlap: number; wdist: number; hits: { seg: number; s0: number; s1: number }[] }>();
    for (const i of cand) {
      const s = segs[i];
      if (undirectedAngleDeg(p1, p2, s.aXY, s.bXY) > MAX_ANGLE_DEG) continue;
      // Perpendicular distance to the infinite segment line + unclamped parameter.
      const dx = s.bXY[0] - s.aXY[0], dy = s.bXY[1] - s.aXY[1];
      const L = Math.hypot(dx, dy);
      const along = (p: XY) => ((p[0] - s.aXY[0]) * dx + (p[1] - s.aXY[1]) * dy) / L;
      const perp = (p: XY) => Math.abs((p[0] - s.aXY[0]) * dy - (p[1] - s.aXY[1]) * dx) / L;
      const d1 = perp(p1), d2 = perp(p2);
      if (Math.max(d1, d2) > MAX_PERP_DIST_M) continue;
      const u0 = Math.max(0, Math.min(along(p1), along(p2)));
      const u1 = Math.min(L, Math.max(along(p1), along(p2)));
      if (u1 - u0 < 0.5) continue;
      // Sanity: overlap window must actually lie near the segment (guards clamped ends).
      const mid = projectOntoSegment([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], s.aXY, s.bXY);
      if (mid.dist > MAX_PERP_DIST_M + ls / 2) continue;
      const scale = s.len / L; // projected metres -> geodesic metres
      const e = byWay.get(s.way.id) ?? { overlap: 0, wdist: 0, hits: [] };
      e.overlap += u1 - u0;
      e.wdist += ((d1 + d2) / 2) * (u1 - u0);
      e.hits.push({ seg: i, s0: u0 * scale, s1: u1 * scale });
      byWay.set(s.way.id, e);
    }
    const ranked = [...byWay.entries()]
      .filter(([, e]) => e.overlap >= MIN_COVERAGE * ls)
      .map(([wayId, e]) => ({ wayId, meanDist: e.wdist / e.overlap, hits: e.hits }))
      .sort((x, y) => x.meanDist - y.meanDist);
    if (ranked.length === 0) return "none";
    if (ranked.length > 1 && ranked[1].meanDist - ranked[0].meanDist < AMBIGUITY_MARGIN_M) return "ambiguous";
    return ranked[0].hits;
}

for (const rec of slopeById.values()) {
  let anyMatched = false, anyAmbiguous = false, allMatched = true;
  for (let k = 0; k < rec.coords.length - 1; k++) {
    const p1 = proj.toXY(rec.coords[k]), p2 = proj.toXY(rec.coords[k + 1]);
    const ls = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (ls < MIN_SLOPE_SUBSEG_M) continue;
    slopeStats.subSegments++;
    const m = matchSubSegment(p1, p2, ls);
    if (m === "none") { allMatched = false; continue; }
    if (m === "ambiguous") { anyAmbiguous = true; allMatched = false; continue; }
    anyMatched = true;
    slopeStats.subSegmentsMatched++;
    for (const h of m) {
      const list = intervalsBySeg.get(h.seg) ?? [];
      list.push({ s0: h.s0, s1: h.s1, factor: rec.factor, objectId: rec.objectId });
      intervalsBySeg.set(h.seg, list);
    }
  }
  if (anyMatched) { slopeStats.matched++; if (!allMatched) slopeStats.partiallyMatched++; }
  else if (anyAmbiguous) slopeStats.rejectedAmbiguous++;
  else slopeStats.rejectedNoCandidate++;
}

// UBC steep-route indicators (STAIRS="Steep", no factor). Recorded only as provenance
// (edge.steepSource); never converted to a slopeFactor and never treated as stairs.
const steepFeatures = readJson("ubc-steep-routes.geojson").features;
const steepBySeg = new Map<number, { s0: number; s1: number; objectId: number }[]>();
const steepStats = { records: steepFeatures.length, matched: 0, rejectedAmbiguous: 0, rejectedNoCandidate: 0, notSteep: 0 };
for (const f of steepFeatures) {
  if (f.properties?.STAIRS !== "Steep" || f.geometry?.type !== "LineString") { steepStats.notSteep++; continue; }
  const coords: LatLon[] = f.geometry.coordinates.map((c: number[]) => [c[1], c[0]] as LatLon);
  let any = false, amb = false;
  for (let k = 0; k < coords.length - 1; k++) {
    const p1 = proj.toXY(coords[k]), p2 = proj.toXY(coords[k + 1]);
    const ls = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (ls < MIN_SLOPE_SUBSEG_M) continue;
    const m = matchSubSegment(p1, p2, ls);
    if (m === "ambiguous") { amb = true; continue; }
    if (m === "none") continue;
    any = true;
    for (const h of m) {
      const list = steepBySeg.get(h.seg) ?? [];
      list.push({ s0: h.s0, s1: h.s1, objectId: f.properties.OBJECTID });
      steepBySeg.set(h.seg, list);
    }
  }
  if (any) steepStats.matched++;
  else if (amb) steepStats.rejectedAmbiguous++;
  else steepStats.rejectedNoCandidate++;
}

// =====================================================================
// Build graph: split base segments at slope interval boundaries
// =====================================================================
const nodes = new Map<string, GraphNode>();
const nodeBlockCounts: Record<string, number> = {};
const blockedOsmNode = new Map<number, string>();
for (const n of osmNodes.values()) {
  const r = nodeBlocked(n);
  if (r) { blockedOsmNode.set(n.id, r); inc(nodeBlockCounts, r); }
}
function osmGraphNode(n: OsmNode): string {
  const id = `n${n.id}`;
  if (!nodes.has(id)) {
    const g: GraphNode = { id, lat: n.lat, lon: n.lon };
    if (n.tags!.barrier) g.barrier = n.tags!.barrier;
    if (n.tags!.kerb) g.kerb = n.tags!.kerb;
    if (n.tags!.wheelchair) g.wheelchair = n.tags!.wheelchair;
    nodes.set(id, g);
  }
  return id;
}

const edges: GraphEdge[] = [];
let splitSegments = 0, conflictingFactorPieces = 0;

segs.forEach((s, idx) => {
  const t = s.way.tags!;
  const A: LatLon = [s.a.lat, s.a.lon], B: LatLon = [s.b.lat, s.b.lon];

  // Pieces along the segment: [start m, end m, factor|null, source|null]
  type Piece = { s0: number; s1: number; factor: number | null; source: string | null; ids: Set<number>; steep: string };
  let pieces: Piece[] = [{ s0: 0, s1: s.len, factor: null, source: null, ids: new Set(), steep: "" }];
  const ivs = intervalsBySeg.get(idx);
  const steepIvs = steepBySeg.get(idx) ?? [];
  if (ivs || steepIvs.length) {
    const raw = [0, s.len, ...(ivs ?? []).flatMap((v) => [v.s0, v.s1]), ...steepIvs.flatMap((v) => [v.s0, v.s1])].map((x) => Math.max(0, Math.min(s.len, x))).sort((a, b) => a - b);
    const bps: number[] = [0];
    for (const x of raw) if (x - bps[bps.length - 1] >= SNAP_M && s.len - x >= SNAP_M) bps.push(x);
    bps.push(s.len);
    pieces = [];
    for (let k = 0; k < bps.length - 1; k++) {
      // A factor applies to a piece only if a matched interval covers >= 50% of it
      // (pieces differ from raw intervals by at most SNAP_M due to snapping).
      const plen = bps[k + 1] - bps[k];
      const covers = <T extends { s0: number; s1: number }>(v: T) => Math.min(v.s1, bps[k + 1]) - Math.max(v.s0, bps[k]) >= 0.5 * plen;
      const cover = (ivs ?? []).filter(covers);
      const steepIds = steepIvs.filter(covers).map((v) => v.objectId);
      const steepKey = [...new Set(steepIds)].sort((a, b) => a - b).join(",");
      const factors = new Set(cover.map((v) => v.factor));
      if (factors.size > 1) conflictingFactorPieces++;
      const factor = cover.length ? Math.max(...factors) : null; // conservative: highest cost wins
      const prev = pieces[pieces.length - 1];
      if (prev && prev.factor === factor && prev.steep === steepKey) { prev.s1 = bps[k + 1]; cover.forEach((v) => prev.ids.add(v.objectId)); }
      else pieces.push({ s0: bps[k], s1: bps[k + 1], factor, source: null, ids: new Set(cover.map((v) => v.objectId)), steep: steepKey });
    }
    for (const p of pieces) if (p.ids.size) p.source = `ubc-slope-barriers:OBJECTID=${[...p.ids].sort((a, b) => a - b).join(",")}`;
    if (pieces.length > 1) splitSegments++;
  }

  const startId = osmGraphNode(s.a), endId = osmGraphNode(s.b);
  pieces.forEach((p, k) => {
    const fromId = k === 0 ? startId : `${s.id}-s${k}`;
    const toId = k === pieces.length - 1 ? endId : `${s.id}-s${k + 1}`;
    const P0 = interpolate(A, B, p.s0 / s.len), P1 = interpolate(A, B, p.s1 / s.len);
    for (const [id, pt] of [[fromId, P0], [toId, P1]] as [string, LatLon][])
      if (!nodes.has(id)) nodes.set(id, { id, lat: r7(pt[0]), lon: r7(pt[1]) });

    // Barrier nodes only exist at original OSM endpoints.
    const nodeReason =
      (k === 0 && blockedOsmNode.get(s.a.id)) || (k === pieces.length - 1 && blockedOsmNode.get(s.b.id)) || null;
    const suffix = pieces.length > 1 ? `.${k}` : "";
    const stepCount = t.step_count ? parseInt(t.step_count, 10) : NaN;
    const base = {
      distance: r2(haversine(P0, P1)),
      stairs: t.highway === "steps",
      slopeFactor: p.factor,
      surface: t.surface ?? null,
      wheelchair: t.wheelchair ?? null,
      slopeSource: p.source,
      wayId: s.way.id,
      highway: t.highway,
      ...(t.name ? { name: t.name } : {}),
      ...(Number.isFinite(stepCount) ? { stepCount } : {}),
      ...(t.handrail ? { handrail: t.handrail } : {}),
      ...(p.steep ? { steepSource: `ubc-steep-routes:OBJECTID=${p.steep}` } : {}),
    };
    for (const fwd of [true, false]) {
      const dirReason = s.dir && (s.dir === "fwd") !== fwd ? "oneway:foot" : null;
      const reason = s.blockReason ?? nodeReason ?? dirReason;
      const incline = fwd ? t.incline : flipIncline(t.incline);
      edges.push({
        id: `${s.id}${suffix}-${fwd ? "f" : "r"}`,
        from: fwd ? fromId : toId,
        to: fwd ? toId : fromId,
        geometry: fwd ? [[r7(P0[0]), r7(P0[1])], [r7(P1[0]), r7(P1[1])]] : [[r7(P1[0]), r7(P1[1])], [r7(P0[0]), r7(P0[1])]],
        ...base,
        blocked: reason !== null,
        ...(reason ? { blockedReason: reason } : {}),
        ...(incline ? { incline } : {}),
      });
    }
  });
});

// =====================================================================
// Stage 4: validation
// =====================================================================
const ids = new Set<string>();
let dupEdgeIds = 0, danglingEdgeRefs = 0;
for (const e of edges) {
  if (ids.has(e.id)) dupEdgeIds++;
  ids.add(e.id);
  if (!nodes.has(e.from) || !nodes.has(e.to)) danglingEdgeRefs++;
}

// Connected components (undirected, walkable edges only)
const parent = new Map<string, string>();
const find = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; let c = x; while (parent.get(c) !== r) { const nx = parent.get(c)!; parent.set(c, r); c = nx; } return r; };
const walkable = edges.filter((e) => !e.blocked);
for (const e of walkable) { if (!parent.has(e.from)) parent.set(e.from, e.from); if (!parent.has(e.to)) parent.set(e.to, e.to); }
for (const e of walkable) { const a = find(e.from), b = find(e.to); if (a !== b) parent.set(a, b); }
const compSizes: Record<string, number> = {};
for (const n of parent.keys()) inc(compSizes, find(n));
const sizes = Object.values(compSizes).sort((a, b) => b - a);
const fwdEdges = edges.filter((e) => e.id.endsWith("-f")); // one per physical piece
const mainRoot = Object.entries(compSizes).sort((a, b) => b[1] - a[1])[0]?.[0];
const mainComponent = [...parent.keys()].filter((n) => find(n) === mainRoot).map((id) => nodes.get(id)!);

// ---------- Named places (accessibility file) snapped to the main walkable component ----------
// Observed OSM features only: named buildings/amenities/bus stops and tagged entrances.
const MAX_PLACE_SNAP_M = 150;
interface PlaceOut { id: string; name: string; kind: string; lat: number; lon: number; nodeId: string; snapDistance: number; wheelchair?: string }
const places: PlaceOut[] = [];
let placesTooFar = 0;
for (const e of acc as (OsmEl & { lat?: number; lon?: number; geometry?: { lat: number; lon: number }[] })[]) {
  const t = e.tags ?? {};
  const kind = t.entrance ? "entrance" : t.building ? "building" : t.amenity ? t.amenity : t.highway === "bus_stop" ? "bus_stop" : null;
  if (!kind || (!t.name && kind !== "entrance")) continue;
  let lat: number, lon: number;
  if (e.type === "node" && e.lat !== undefined && e.lon !== undefined) { lat = e.lat; lon = e.lon; }
  else if (e.type === "way" && e.geometry?.length) {
    lat = e.geometry.reduce((s, p) => s + p.lat, 0) / e.geometry.length;
    lon = e.geometry.reduce((s, p) => s + p.lon, 0) / e.geometry.length;
  } else continue;
  let best: GraphNode | null = null, bestD = Infinity;
  for (const n of mainComponent) { const d = haversine([lat, lon], [n.lat, n.lon]); if (d < bestD) { bestD = d; best = n; } }
  if (!best || bestD > MAX_PLACE_SNAP_M) { placesTooFar++; continue; }
  const name = t.name ?? `${t.ref ? `${t.ref} ` : ""}Entrance${t.wheelchair ? ` (wheelchair=${t.wheelchair})` : ""}`;
  places.push({ id: `${e.type[0]}${e.id}`, name, kind, lat: r7(lat), lon: r7(lon), nodeId: best.id, snapDistance: r2(bestD), ...(t.wheelchair ? { wheelchair: t.wheelchair } : {}) });
}
places.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));

// ---------- Accessibility edge-case audit (informs routing hard constraints) ----------
const walkableNodeIds = new Set(parent.keys());
const audit = {
  raisedKerbWalkableNodes: [...nodes.values()].filter((n) => n.kerb === "raised" && walkableNodeIds.has(n.id)).length,
  kerbNodesByValue: [...nodes.values()].reduce((o, n) => (n.kerb && inc(o, n.kerb), o), {} as Record<string, number>),
  wheelchairNoWalkablePieces: fwdEdges.filter((e) => e.wheelchair === "no" && !e.blocked).length,
  stairPiecesWithStepCount: fwdEdges.filter((e) => e.stairs && e.stepCount !== undefined).length,
  stairPiecesWithHandrail: fwdEdges.filter((e) => e.stairs && e.handrail).length,
  pedestrianAreaWays: osmWays.filter((w) => w.tags!.area === "yes").length,
  longestPieceM: Math.max(...fwdEdges.map((e) => e.distance)),
  piecesOver100m: fwdEdges.filter((e) => e.distance > 100).length,
  slopeOnStairPieces: fwdEdges.filter((e) => e.stairs && e.slopeFactor !== null).length,
  slopeOnBlockedPieces: fwdEdges.filter((e) => e.blocked && e.slopeFactor !== null).length,
};

const sum = (xs: GraphEdge[]) => r2(xs.reduce((d, e) => d + e.distance, 0));
const slopeDist: Record<string, { pieces: number; lengthM: number }> = {};
for (const e of fwdEdges) {
  const k = e.slopeFactor === null ? "unknown" : String(e.slopeFactor);
  slopeDist[k] ??= { pieces: 0, lengthM: 0 };
  slopeDist[k].pieces++;
  slopeDist[k].lengthM = r2(slopeDist[k].lengthM + e.distance);
}

const stats = {
  generatedAt: new Date().toISOString(),
  input: { osmNodes: osmNodes.size, osmWays: osmWays.length, highwayCounts },
  accessibilityMerge: mergeStats,
  graph: {
    nodes: nodes.size,
    directedEdges: edges.length,
    physicalPieces: fwdEdges.length,
    blockedDirectedEdges: edges.length - walkable.length,
    totalLengthM: sum(fwdEdges),
    missingNodeRefs,
    degenerateSegments,
    duplicateEdgeIds: dupEdgeIds,
    danglingEdgeRefs,
  },
  restrictions: { waysBlocked: wayBlockCounts, barrierNodesBlocking: nodeBlockCounts, footOnewayWays: onewayCounts },
  stairs: { stairPieces: fwdEdges.filter((e) => e.stairs).length, stairDirectedEdges: edges.filter((e) => e.stairs).length, stairLengthM: sum(fwdEdges.filter((e) => e.stairs)) },
  surface: { piecesWithSurface: fwdEdges.filter((e) => e.surface).length, piecesWithoutSurface: fwdEdges.filter((e) => !e.surface).length },
  wheelchairTag: fwdEdges.reduce((o, e) => (inc(o, e.wheelchair ?? "unknown"), o), {} as Record<string, number>),
  slope: {
    ...slopeStats,
    tolerances: { MAX_PERP_DIST_M, MAX_ANGLE_DEG, MIN_COVERAGE, AMBIGUITY_MARGIN_M, SNAP_M },
    matchedPieces: fwdEdges.filter((e) => e.slopeFactor !== null).length,
    matchedLengthM: sum(fwdEdges.filter((e) => e.slopeFactor !== null)),
    unknownPieces: fwdEdges.filter((e) => e.slopeFactor === null).length,
    unknownDirectedEdges: edges.filter((e) => e.slopeFactor === null).length,
    segmentsSplit: splitSegments,
    conflictingFactorPieces,
    distributionByFactor: slopeDist,
  },
  steepRoutes: {
    ...steepStats,
    flaggedPieces: fwdEdges.filter((e) => e.steepSource).length,
    flaggedLengthM: sum(fwdEdges.filter((e) => e.steepSource)),
    flaggedWithKnownFactor: fwdEdges.filter((e) => e.steepSource && e.slopeFactor !== null).length,
  },
  connectivity: {
    walkableNodes: parent.size,
    components: sizes.length,
    largestComponentNodes: sizes[0] ?? 0,
    largestComponentShare: r2((sizes[0] ?? 0) / Math.max(1, parent.size)),
    componentsOfSize1to5: sizes.filter((x) => x <= 5).length,
    top5Sizes: sizes.slice(0, 5),
  },
  places: { exported: places.length, droppedOverSnapLimit: placesTooFar, byKind: places.reduce((o, p) => (inc(o, p.kind), o), {} as Record<string, number>) },
  audit,
};

const graph: CampusGraph = { nodes: [...nodes.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), edges };
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "campus-graph.json"), JSON.stringify(graph));
writeFileSync(join(OUT, "graph-stats.json"), JSON.stringify(stats, null, 2));
writeFileSync(join(OUT, "campus-places.json"), JSON.stringify(places));
console.log(JSON.stringify(stats, null, 2));
if (dupEdgeIds || danglingEdgeRefs) { console.error("VALIDATION FAILED"); process.exit(1); }
