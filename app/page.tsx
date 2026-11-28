'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessMap, type RouteKey, type SelectionMode } from '@/components/access-map';
import { mockGraph } from '@/components/access-map.mock';
import { NavigationSidebar } from '@/components/navigation-sidebar';
import { MOBILITY_PRESETS } from '@/components/preferences-panel';
import {
  loadCampusGraph,
  loadCampusPlaces,
  type CampusPlace,
} from '@/lib/data-loader';
import { calculateRoutes } from '@/lib/routing';
import type { CampusGraph, RoutingPreferences } from '@/lib/types';

export default function HomePage() {
  const [rawGraph, setRawGraph] = useState<CampusGraph | null>(null);
  const [places, setPlaces] = useState<CampusPlace[]>([]);
  const [isDemoData, setIsDemoData] = useState(false);
  const [isLoadingGraph, setIsLoadingGraph] = useState(true);

  const [startId, setStartId] = useState<string | null>(null);
  const [endId, setEndId] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>(null);
  const [activeRoute, setActiveRoute] = useState<RouteKey | null>('recommended');
  const [preferences, setPreferences] = useState<RoutingPreferences>(
    () => ({ ...MOBILITY_PRESETS[0].preferences }),
  );
  const [blockedOverrides, setBlockedOverrides] = useState<Record<string, boolean>>(
    {},
  );

  // Load processed UBC campus graph & places; fall back to mockGraph if not generated yet.
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const [loadedGraph, loadedPlaces] = await Promise.all([
          loadCampusGraph(),
          loadCampusPlaces().catch(() => [] as CampusPlace[]),
        ]);
        if (cancelled) return;
        setRawGraph(loadedGraph);
        setPlaces(loadedPlaces);
        setIsDemoData(false);

        if (loadedPlaces.length >= 2) {
          setStartId(loadedPlaces[0].nodeId);
          setEndId(loadedPlaces[1].nodeId);
        } else if (loadedGraph.nodes.length >= 2) {
          setStartId(loadedGraph.nodes[0].id);
          setEndId(loadedGraph.nodes[loadedGraph.nodes.length - 1].id);
        }
      } catch {
        if (cancelled) return;
        setRawGraph(mockGraph);
        setPlaces([]);
        setIsDemoData(true);
        setStartId('a1');
        setEndId('c3');
      } finally {
        if (!cancelled) setIsLoadingGraph(false);
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Apply user-toggled edge blocks on top of the loaded graph
  const effectiveGraph = useMemo<CampusGraph | null>(() => {
    if (!rawGraph) return null;
    const overrideKeys = Object.keys(blockedOverrides);
    if (overrideKeys.length === 0) return rawGraph;

    return {
      nodes: rawGraph.nodes,
      edges: rawGraph.edges.map((edge) =>
        edge.id in blockedOverrides
          ? { ...edge, blocked: blockedOverrides[edge.id] }
          : edge,
      ),
    };
  }, [rawGraph, blockedOverrides]);

  const blockedEdgeCount = useMemo(() => {
    if (!effectiveGraph) return 0;
    return effectiveGraph.edges.filter((e) => e.blocked).length;
  }, [effectiveGraph]);

  // Recalculate routes whenever graph, endpoints, or preferences change
  const routes = useMemo(() => {
    if (!effectiveGraph || !startId || !endId) return null;
    return calculateRoutes(effectiveGraph, startId, endId, preferences);
  }, [effectiveGraph, startId, endId, preferences]);

  const handleNodeSelect = useCallback(
    (nodeId: string, mode: 'start' | 'end') => {
      if (mode === 'start') {
        setStartId(nodeId);
      } else {
        setEndId(nodeId);
      }
      setSelectionMode(null);
      setActiveRoute('recommended');
    },
    [],
  );

  const handleEdgeBlock = useCallback((edgeId: string, blocked: boolean) => {
    setBlockedOverrides((prev) => ({ ...prev, [edgeId]: blocked }));
  }, []);

  const handleSwapEndpoints = useCallback(() => {
    setStartId(endId);
    setEndId(startId);
    setActiveRoute('recommended');
  }, [startId, endId]);

  const handlePreferencesChange = useCallback((next: RoutingPreferences) => {
    setPreferences(next);
    setActiveRoute('recommended');
  }, []);

  return (
    <main className="flex h-screen w-screen flex-col-reverse overflow-hidden bg-slate-950 md:flex-row">
      <div className="h-[55vh] min-h-0 w-full shrink-0 md:h-full md:w-auto">
        <NavigationSidebar
          graph={effectiveGraph}
          places={places}
          isDemoData={isDemoData}
          isLoadingGraph={isLoadingGraph}
          startId={startId}
          endId={endId}
          onStartChange={(id) => {
            setStartId(id);
            setActiveRoute('recommended');
          }}
          onEndChange={(id) => {
            setEndId(id);
            setActiveRoute('recommended');
          }}
          onSwapEndpoints={handleSwapEndpoints}
          selectionMode={selectionMode}
          onSelectionModeChange={setSelectionMode}
          preferences={preferences}
          onPreferencesChange={handlePreferencesChange}
          routes={routes}
          activeRoute={activeRoute}
          onSelectRoute={setActiveRoute}
          blockedEdgeCount={blockedEdgeCount}
          onResetBlocked={() => setBlockedOverrides({})}
        />
      </div>

      <section
        aria-label="Interactive UBC Vancouver campus map"
        className="relative h-[45vh] min-h-0 flex-1 md:h-full"
      >
        <AccessMap
          graph={effectiveGraph}
          startId={startId}
          endId={endId}
          routes={routes}
          activeRoute={activeRoute}
          selectionMode={selectionMode}
          onNodeSelect={handleNodeSelect}
          onEdgeBlock={handleEdgeBlock}
          onRouteSelect={setActiveRoute}
          isLoading={isLoadingGraph}
        />
      </section>
    </main>
  );
}
