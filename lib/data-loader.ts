// Loads the preprocessed CampusGraph. Safe to import from client AND server code.
//
//   Server (route handlers, server components): reads data/processed/*.json via
//     process.getBuiltinModule, so no `fs` import is ever traced into client bundles.
//   Browser (client components): fetches /api/campus-graph (app/api/campus-graph/route.ts).
//
// Generate the files first:  node scripts/preprocess-data.ts
// Outputs are UBC-derived and gitignored; do not move them into public/.

import type { CampusGraph } from "./types";

/** Named OSM feature snapped to the main walkable component (data-layer export, not a shared contract). */
export interface CampusPlace {
  id: string; // "n<osmId>" | "w<osmId>" (OSM element)
  name: string;
  kind: string; // building | entrance | bus_stop | cafe | pharmacy | bench | toilets | ...
  lat: number;
  lon: number;
  nodeId: string; // nearest graph node in the main walkable component
  snapDistance: number; // metres from the feature to nodeId
  wheelchair?: string; // raw OSM value, if tagged
}

export const CAMPUS_GRAPH_API = "/api/campus-graph";
const DIR = ["data", "processed"];

let graphCache: Promise<CampusGraph> | null = null;
let placesCache: Promise<CampusPlace[]> | null = null;

/** Server only: raw JSON text of a processed file. */
export async function readProcessedFile(file: "campus-graph.json" | "campus-places.json"): Promise<string> {
  const proc = process as unknown as { getBuiltinModule?: (id: string) => unknown };
  if (typeof proc.getBuiltinModule !== "function") {
    throw new Error("loadCampusGraph: Node >= 22.3 required on the server (process.getBuiltinModule).");
  }
  const fs = proc.getBuiltinModule("node:fs/promises") as typeof import("node:fs/promises");
  const path = proc.getBuiltinModule("node:path") as typeof import("node:path");
  const full = path.join(process.cwd(), ...DIR, file);
  try {
    return await fs.readFile(full, "utf8");
  } catch (err) {
    throw new Error(`Could not read ${full}. Run \`node scripts/preprocess-data.ts\` first. (${String(err)})`);
  }
}

async function load<T>(file: "campus-graph.json" | "campus-places.json", query: string): Promise<T> {
  if (typeof window === "undefined") return JSON.parse(await readProcessedFile(file)) as T;
  const res = await fetch(`${CAMPUS_GRAPH_API}${query}`);
  if (!res.ok) throw new Error(`${CAMPUS_GRAPH_API}${query} returned ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

/** Returns the processed campus graph (memoised per runtime; retried after a failure). */
export function loadCampusGraph(): Promise<CampusGraph> {
  graphCache ??= load<CampusGraph>("campus-graph.json", "").catch((err) => {
    graphCache = null;
    throw err;
  });
  return graphCache;
}

/** Named campus places (buildings, entrances, bus stops, amenities) with their snapped graph node. */
export function loadCampusPlaces(): Promise<CampusPlace[]> {
  placesCache ??= load<CampusPlace[]>("campus-places.json", "?part=places").catch((err) => {
    placesCache = null;
    throw err;
  });
  return placesCache;
}
