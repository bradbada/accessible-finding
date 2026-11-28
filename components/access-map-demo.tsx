"use client";

import { useMemo, useState } from "react";
import { AccessMap, type RouteKey, type SelectionMode } from "./access-map";
import { mockGraph, mockRoutes } from "./access-map.mock";

/**
 * Dev harness: mount on a scratch route (e.g. app/map-demo/page.tsx) to test the map
 * on its own. Not used by the real app.
 */
export function AccessMapDemo() {
  const [graph, setGraph] = useState(mockGraph);
  const [startId, setStartId] = useState<string | null>("a1");
  const [endId, setEndId] = useState<string | null>("c3");
  const [mode, setMode] = useState<SelectionMode>(null);
  const [active, setActive] = useState<RouteKey | null>("recommended");

  // Stand-in for the routing engine: drop any route that crosses a blocked edge.
  const routes = useMemo(() => {
    if (!startId || !endId) return null;
    const blocked = new Set(graph.edges.filter((e) => e.blocked).map((e) => e.id));
    const ok = (r: typeof mockRoutes.shortest) =>
      r && !r.edgeIds.some((id) => blocked.has(id)) ? r : null;
    return {
      shortest: ok(mockRoutes.shortest),
      recommended: ok(mockRoutes.recommended),
      alternatives: mockRoutes.alternatives.filter((r) => ok(r)),
    };
  }, [graph, startId, endId]);

  return (
    <div className="flex h-screen flex-col">
      <div className="flex gap-2 border-b p-2 text-sm">
        <button className="rounded border px-3 py-1" onClick={() => setMode("start")}>
          Set start
        </button>
        <button className="rounded border px-3 py-1" onClick={() => setMode("end")}>
          Set destination
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <AccessMap
          graph={graph}
          startId={startId}
          endId={endId}
          routes={routes}
          activeRoute={active}
          selectionMode={mode}
          onNodeSelect={(id, m) => {
            (m === "start" ? setStartId : setEndId)(id);
            setMode(null);
          }}
          onEdgeBlock={(edgeId, blocked) =>
            setGraph((g) => ({
              ...g,
              edges: g.edges.map((e) => (e.id === edgeId ? { ...e, blocked } : e)),
            }))
          }
          onRouteSelect={setActive}
        />
      </div>
    </div>
  );
}

export default AccessMapDemo;
