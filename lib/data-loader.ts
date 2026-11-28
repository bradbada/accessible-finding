// Loads the preprocessed CampusGraph. Safe to import from client AND server code.
//
//   Server (route handlers, server components): reads data/processed/campus-graph.json
//     via process.getBuiltinModule, so no `fs` import is ever traced into client bundles.
//   Browser (client components): fetches /api/campus-graph (app/api/campus-graph/route.ts).
//
// Generate the file first:  node scripts/preprocess-data.ts
// The graph is UBC-derived and gitignored; do not move it into public/.

import type { CampusGraph } from "./types";

export const CAMPUS_GRAPH_API = "/api/campus-graph";
const GRAPH_PATH = ["data", "processed", "campus-graph.json"];

let cache: Promise<CampusGraph> | null = null;

async function readFromDisk(): Promise<CampusGraph> {
  const proc = process as unknown as { getBuiltinModule?: (id: string) => unknown };
  if (typeof proc.getBuiltinModule !== "function") {
    throw new Error("loadCampusGraph: Node >= 22.3 required on the server (process.getBuiltinModule).");
  }
  const fs = proc.getBuiltinModule("node:fs/promises") as typeof import("node:fs/promises");
  const path = proc.getBuiltinModule("node:path") as typeof import("node:path");
  const file = path.join(process.cwd(), ...GRAPH_PATH);
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as CampusGraph;
  } catch (err) {
    throw new Error(`loadCampusGraph: could not read ${file}. Run \`node scripts/preprocess-data.ts\` first. (${String(err)})`);
  }
}

async function fetchFromApi(): Promise<CampusGraph> {
  const res = await fetch(CAMPUS_GRAPH_API);
  if (!res.ok) throw new Error(`loadCampusGraph: ${CAMPUS_GRAPH_API} returned ${res.status}`);
  return (await res.json()) as CampusGraph;
}

/** Returns the processed campus graph (memoised per runtime). */
export function loadCampusGraph(): Promise<CampusGraph> {
  if (!cache) {
    cache = (typeof window === "undefined" ? readFromDisk() : fetchFromApi()).catch((err) => {
      cache = null; // allow retry after e.g. running the preprocessor
      throw err;
    });
  }
  return cache;
}
