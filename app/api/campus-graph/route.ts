// Serves the locally preprocessed CampusGraph (or ?part=places) to client components.
// Owned by the data branch. The file text is served as-is (no re-serialisation) and cached in memory.
import { readProcessedFile } from "@/lib/data-loader"

const cache = new Map<string, Promise<string>>()

export async function GET(request: Request) {
  const file = new URL(request.url).searchParams.get("part") === "places" ? "campus-places.json" : "campus-graph.json"
  try {
    if (!cache.has(file)) cache.set(file, readProcessedFile(file).catch((e) => (cache.delete(file), Promise.reject(e))))
    return new Response(await cache.get(file), {
      headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=300" },
    })
  } catch (err) {
    return Response.json({ error: String(err) }, { status: 503 })
  }
}
