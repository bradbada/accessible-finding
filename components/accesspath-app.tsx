"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowUpDown, Info, MapPin, RotateCcw, Sparkles } from "lucide-react"
import type { CampusGraph, RoutingPreferences, RoutingResult } from "@/lib/types"
import { loadCampusGraph, loadCampusPlaces, type CampusPlace } from "@/lib/data-loader"
import { calculateRoutes } from "@/lib/routing"
import { AccessMap, type RouteKey, type SelectionMode } from "@/components/access-map"
import { LocationPicker } from "@/components/location-picker"
import { RouteComparison } from "@/components/route-comparison"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

/** Strongest validated real-data demonstration (see CLAUDE.md). */
const DEMO = { start: "n12674021417", end: "n1149427664" }
const DEMO_PREFS: RoutingPreferences = { avoidStairs: true, preferPaved: false, penalizeUnknown: false, slopeSensitivity: 1, maxDetourPercent: 30 }
const DEFAULT_PREFS: RoutingPreferences = { ...DEMO_PREFS, slopeSensitivity: 0.6 }

function sensitivityLabel(s: number) {
  if (s === 0) return "Off: shortest distance only"
  if (s < 0.35) return "Low: slight preference for gentler paths"
  if (s < 0.75) return "Medium: balance distance and known slopes"
  return "High: strongly avoid known steeper segments"
}

function SectionTitle({ id, children, action }: { id: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h2 id={id} className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">{children}</h2>
      {action}
    </div>
  )
}

// Slider: teal filled range and consistent white handle with a teal ring.
const SLIDER = "[&_[data-slot=slider-range]]:bg-teal-500 [&_[data-slot=slider-track]]:bg-slate-700 [&_[data-slot=slider-thumb]]:border-teal-400 [&_[data-slot=slider-thumb]]:bg-white [&_[data-slot=slider-thumb]]:size-4"

export function AccessPathApp() {
  const [baseGraph, setBaseGraph] = useState<CampusGraph | null>(null)
  const [places, setPlaces] = useState<CampusPlace[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    Promise.all([loadCampusGraph(), loadCampusPlaces()])
      .then(([g, p]) => { if (!cancelled) { setBaseGraph(g); setPlaces(p) } })
      .catch((e) => { if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e)) })
    return () => { cancelled = true }
  }, [attempt])

  // Path closures apply to copies of the affected edges; the loaded graph is never mutated.
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const graph = useMemo<CampusGraph | null>(() => {
    if (!baseGraph) return null
    if (!Object.keys(closed).length) return baseGraph
    return { nodes: baseGraph.nodes, edges: baseGraph.edges.map((e) => (e.id in closed ? { ...e, blocked: closed[e.id] || e.blocked } : e)) }
  }, [baseGraph, closed])
  const closedCount = Math.round(Object.values(closed).filter(Boolean).length / 2)

  const [startId, setStartId] = useState<string | null>(null)
  const [endId, setEndId] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<RoutingPreferences>(DEFAULT_PREFS)
  const [selectionMode, setSelectionMode] = useState<SelectionMode>(null)
  const [activeRoute, setActiveRoute] = useState<RouteKey | null>(null)
  const [demoActive, setDemoActive] = useState(false)
  const [showAlternatives, setShowAlternatives] = useState(false)

  const routes = useMemo(
    () => (graph && startId && endId ? calculateRoutes(graph, startId, endId, prefs) : null),
    [graph, startId, endId, prefs],
  )
  // The map shows only the two primary routes unless alternatives are requested.
  const mapRoutes = useMemo<RoutingResult | null>(
    () => (routes && !showAlternatives ? { ...routes, alternatives: [] } : routes),
    [routes, showAlternatives],
  )
  useEffect(() => setActiveRoute(null), [routes])

  const update = useCallback(<K extends keyof RoutingPreferences>(k: K, v: RoutingPreferences[K]) => setPrefs((p) => ({ ...p, [k]: v })), [])
  const loadDemo = () => {
    setStartId(DEMO.start)
    setEndId(DEMO.end)
    setPrefs(DEMO_PREFS)
    setClosed({})
    setSelectionMode(null)
    setDemoActive(true)
  }
  const loading = !baseGraph && !loadError
  const altCount = routes?.alternatives.length ?? 0

  return (
    <div className="dark flex h-dvh flex-col bg-slate-950 text-slate-100">
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-800 px-4">
        <div className="flex items-center gap-3">
          <div className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-teal-400 to-emerald-600">
            <MapPin className="size-4.5 text-white" strokeWidth={2.5} />
          </div>
          <div className="leading-tight">
            <h1 className="text-base font-semibold tracking-tight">AccessPath</h1>
            <p className="text-xs text-slate-300">Campus navigation, on your terms.</p>
          </div>
        </div>
        <p className="hidden text-sm text-slate-300 md:block">Personalized campus routes based on your mobility preferences.</p>
        <span className="shrink-0 rounded-full border border-slate-600 px-3 py-1 text-xs font-medium text-slate-200">UBC Vancouver</span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        <aside
          className="flex min-h-0 w-full shrink-0 flex-col overflow-y-auto border-slate-800 lg:w-[380px] lg:border-r"
          style={{ scrollbarWidth: "thin", scrollbarColor: "#334155 transparent" }}
        >
          <div className="space-y-5 p-4">
            {/* Demo */}
            <div className="rounded-lg border border-teal-500/40 bg-teal-500/10">
              <button type="button" onClick={loadDemo} disabled={loading} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left disabled:opacity-50">
                <Sparkles className="size-4 shrink-0 text-teal-300" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-white">Try a demo route</span>
                  <span className="block truncate text-xs text-slate-300">Brain Health Centre → Swing Space Building</span>
                </span>
              </button>
              {demoActive && startId === DEMO.start && endId === DEMO.end && (
                <div className="flex flex-wrap gap-1.5 border-t border-teal-500/20 px-3 py-2">
                  {[
                    { label: "+10% limit", on: () => update("maxDetourPercent", 10), active: prefs.maxDetourPercent === 10 },
                    { label: "+30% limit", on: () => update("maxDetourPercent", 30), active: prefs.maxDetourPercent === 30 },
                    { label: "Slope off", on: () => update("slopeSensitivity", 0), active: prefs.slopeSensitivity === 0 },
                    { label: "Slope high", on: () => update("slopeSensitivity", 1), active: prefs.slopeSensitivity === 1 },
                  ].map((b) => (
                    <button key={b.label} type="button" onClick={b.on} aria-pressed={b.active}
                      className={cn("rounded-full border px-2.5 py-0.5 text-xs", b.active ? "border-teal-400 bg-teal-500/25 text-white" : "border-slate-600 text-slate-200 hover:border-slate-400")}>
                      {b.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 1. Locations */}
            <section aria-labelledby="where">
              <SectionTitle id="where" action={
                <button type="button" onClick={() => { setStartId(endId); setEndId(startId) }} disabled={!startId && !endId}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40">
                  <ArrowUpDown className="size-3.5" /> Swap
                </button>
              }>Locations</SectionTitle>
              <div className="space-y-2">
                <LocationPicker label="Start" marker="A" places={places} value={startId} disabled={loading}
                  onChange={(id) => { setStartId(id); setDemoActive(false) }}
                  picking={selectionMode === "start"} onPickOnMap={() => setSelectionMode(selectionMode === "start" ? null : "start")} />
                <LocationPicker label="Destination" marker="B" places={places} value={endId} disabled={loading}
                  onChange={(id) => { setEndId(id); setDemoActive(false) }}
                  picking={selectionMode === "end"} onPickOnMap={() => setSelectionMode(selectionMode === "end" ? null : "end")} />
              </div>
            </section>

            {/* 2. Preferences */}
            <section aria-labelledby="prefs" className="space-y-4">
              <SectionTitle id="prefs">Preferences</SectionTitle>
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <label htmlFor="slope" className="text-sm font-medium">Slope sensitivity</label>
                  <span className="text-xs font-medium tabular-nums text-teal-300">{Math.round(prefs.slopeSensitivity * 100)}%</span>
                </div>
                <Slider id="slope" className={SLIDER} min={0} max={1} step={0.05} value={[prefs.slopeSensitivity]} onValueChange={([v]) => update("slopeSensitivity", v)} aria-label="Slope sensitivity" />
                <p className="text-xs text-slate-300">{sensitivityLabel(prefs.slopeSensitivity)}</p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <label htmlFor="detour" className="text-sm font-medium">Maximum extra distance</label>
                  <span className="text-xs font-medium tabular-nums text-teal-300">+{prefs.maxDetourPercent}%</span>
                </div>
                <Slider id="detour" className={SLIDER} min={0} max={100} step={5} value={[prefs.maxDetourPercent]} onValueChange={([v]) => update("maxDetourPercent", v)} aria-label="Maximum extra distance" />
                <p className="text-xs text-slate-300">Compared with the shortest feasible route.</p>
              </div>
              <div className="space-y-3">
                {([
                  ["avoidStairs", "Avoid stairs", "Also excludes paths tagged not wheelchair-accessible."],
                  ["preferPaved", "Prefer paved surfaces", "Favours asphalt, concrete and paving."],
                  ["penalizeUnknown", "Prefer known slope data", "Slightly favours paths with assessed slope."],
                ] as const).map(([k, title, desc]) => (
                  <div key={k} className="flex items-center justify-between gap-3">
                    <label htmlFor={k} className="min-w-0">
                      <span className="block text-sm font-medium">{title}</span>
                      <span className="block text-xs text-slate-300">{desc}</span>
                    </label>
                    <Switch id={k} checked={prefs[k]} onCheckedChange={(v) => update(k, v)} className="data-[state=checked]:bg-teal-500 data-[state=unchecked]:bg-slate-600" />
                  </div>
                ))}
              </div>
            </section>

            {/* 3. Routes */}
            <section aria-labelledby="compare" className="space-y-2">
              <SectionTitle id="compare">Routes</SectionTitle>
              <RouteComparison routes={routes} prefs={prefs} loading={loading} />
              {altCount > 0 && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="alts" className="text-sm text-slate-200">Show alternative routes ({altCount})</label>
                  <Switch id="alts" checked={showAlternatives} onCheckedChange={setShowAlternatives} className="data-[state=checked]:bg-teal-500 data-[state=unchecked]:bg-slate-600" />
                </div>
              )}
              {closedCount > 0 && (
                <p className="flex items-center justify-between rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs text-rose-100">
                  {closedCount} path segment{closedCount > 1 ? "s" : ""} closed on the map
                  <button type="button" onClick={() => setClosed({})} className="inline-flex items-center gap-1 hover:underline">
                    <RotateCcw className="size-3" /> Reopen all
                  </button>
                </p>
              )}
            </section>

            <details className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-slate-200">
                <Info className="size-3.5" /> Data sources &amp; limitations
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-4 leading-snug">
                <li>Paths, stairs, surfaces and wheelchair tags: © OpenStreetMap contributors (ODbL).</li>
                <li>Slope classes from UBC campus GIS data (local prototype use). Classes 2, 4 and 8 are relative costs, not gradients.</li>
                <li>About 94% of walkable path length has no slope assessment; it is shown as unknown, never as flat.</li>
                <li>Routes are not guaranteed gentler, safer or wheelchair-accessible. Hackathon prototype, not certified guidance.</li>
              </ul>
            </details>
          </div>
        </aside>

        <main className="relative h-[55dvh] min-h-0 flex-1 lg:h-auto">
          {loadError ? (
            <div className="grid h-full place-items-center p-6">
              <div role="alert" className="max-w-md rounded-lg border border-rose-500/40 bg-rose-500/10 p-5 text-sm">
                <p className="font-semibold text-rose-100">Campus data could not be loaded</p>
                <p className="mt-1 text-rose-100/90">{loadError}</p>
                <button type="button" onClick={() => setAttempt((a) => a + 1)} className="mt-3 rounded-md bg-rose-500/25 px-3 py-1.5 text-rose-50 hover:bg-rose-500/35">Try again</button>
              </div>
            </div>
          ) : (
            <AccessMap
              graph={graph}
              startId={startId}
              endId={endId}
              routes={mapRoutes}
              activeRoute={activeRoute}
              selectionMode={selectionMode}
              isLoading={loading}
              onNodeSelect={(id, mode) => {
                ;(mode === "start" ? setStartId : setEndId)(id)
                setSelectionMode(null)
                setDemoActive(false)
              }}
              onRouteSelect={setActiveRoute}
              onEdgeBlock={(edgeId, blocked) => setClosed((c) => ({ ...c, [edgeId]: blocked }))}
            />
          )}
        </main>
      </div>
    </div>
  )
}
