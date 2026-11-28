// Serves the locally preprocessed CampusGraph to client components.
// Owned by the data branch (thin wrapper around lib/data-loader.ts).
import { loadCampusGraph } from "@/lib/data-loader"

export async function GET() {
  try {
    return Response.json(await loadCampusGraph())
  } catch (err) {
    return Response.json({ error: String(err) }, { status: 503 })
  }
}
