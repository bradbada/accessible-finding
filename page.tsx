"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { NavigationSidebar, type LocationOption, type PickMode } from "@/components/navigation-sidebar"
import { DEFAULT_PREFERENCES, type RoutePreferences } from "@/components/preferences-panel"
import type { RouteResultState, RouteSummary } from "@/components/route-comparison"
import { cn } from "@/lib/utils"

/* ────────────────────────────────────────────────────────────────────────────
 * INTEGRATION GUIDE (replace the MOCK sections below; nothing else changes)
 *
 *  1. Data loader (Person 1): load campus data in a useEffect, derive
 *     `locations` (id, name, lat, lng) from it instead of MOCK_LOCATIONS.
 *  2. calculateRoutes (Person 2): replace `mockCalculateRoutes` with
 *     `calculateRoutes(graph, start, destination, toEnginePreferences(prefs))`
 *     and convert its output with `toRouteSummary` (adapter below).
 *     Preferences are already normalised: slopeSensitivity is 0–1.
 *  3. AccessMap (Person 3): replace <MapPlaceholder /> with <AccessMap />,
 *     passing startId / destinationId / routes / selectedRouteId and wiring its
 *     select callback to `handleMapSelect`.
 *
 *  lib/types.ts could not be read while building this UI, so the view-model
 *  types live in the component files. The adapter is the only place that needs
 *  to know the shared interfaces.
 * ──────────────────────────────────────────────────────────────────────────── */

/* ───────────────────────────── MOCK DATA (replace) ───────────────────────── */

interface MockLocation extends LocationOption {
  lat: number
  lng: number
}

// Approximate coordinates, for development only.
const MOCK_LOCATIONS: MockLocation[] = [
  { id: "nest", name: "AMS Student Nest", lat: 49.2664, lng: -123.2499 },
  { id: "ikb", name: "Irving K. Barber Learning Centre", lat: 49.2677, lng: -123.2527 },
  { id: "koerner", name: "Koerner Library", lat: 49.2665, lng: -123.2554 },
  { id: "lsc", name: "Life Sciences Centre", lat: 49.2639, lng: -123.2449 },
  { id: "sauder", name: "Sauder School of Business", lat: 49.2648, lng: -123.2531 },
  { id: "bookstore", name: "UBC Bookstore", lat: 49.2671, lng: -123.2503 },
  { id: "moa", name: "Museum of Anthropology", lat: 49.2699, lng: -123.2594 },
  { id: "gage", name: "Walter Gage Residence", lat: 49.2662, lng: -123.2471 },
]

const hash = (s: string) => {
  let h = 7
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

function metersBetween(a: MockLocation, b: MockLocation) {
  const R = 6371000
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

const difficultyFor = (idx: number): RouteSummary["slopeDifficulty"] => (idx <= 60 ? "low" : idx <= 90 ? "moderate" : "high")

/** MOCK: stand-in for calculateRoutes + adapter. Replace during integration. */
async function mockCalculateRoutes(startId: string, destId: string, prefs: RoutePreferences): Promise<RouteResultState> {
  await new Promise((r) => setTimeout(r, 550))
  const a = MOCK_LOCATIONS.find((l) => l.id === startId)
  const b = MOCK_LOCATIONS.find((l) => l.id === destId)
  if (!a || !b) return { status: "no-route" }

  const seed = hash(startId + destId)
  const base = metersBetween(a, b) * 1.22
  const stairs = seed % 6
  const walk = (m: number) => Math.max(1, Math.round(m / 70))

  if (prefs.avoidStairs && stairs > 0 && prefs.maxDetourPercent < 10) {
    return {
      status: "no-route",
      message: `No step-free route fits within a +${prefs.maxDetourPercent}% detour. The shortest route has ${stairs} known stair${stairs === 1 ? "" : "s"}. Raise the detour limit or turn off Avoid stairs.`,
    }
  }

  const sens = prefs.slopeSensitivity
  const shortestIdx = 100
  const shortest: RouteSummary = {
    id: "shortest",
    kind: "shortest",
    label: "Most direct path",
    distanceM: base,
    walkMinutes: walk(base),
    knownStairCount: stairs,
    pavedPct: 74 + (seed % 10),
    unpavedPct: 8 + (seed % 5),
    unknownSurfacePct: 6 + (seed % 9),
    slopeCostIndex: shortestIdx,
    slopeDifficulty: difficultyFor(shortestIdx),
    unknownSlopePct: 14 + (seed % 14),
    documentedPct: 52 + (seed % 20),
  }

  const maxFactor = 1 + prefs.maxDetourPercent / 100
  const recFactor = Math.min(maxFactor, 1 + 0.06 + 0.14 * sens)
  const recIdx = Math.round(100 * (1 - 0.5 * sens))
  const recommended: RouteSummary = {
    id: "recommended",
    kind: "recommended",
    label: prefs.avoidStairs ? "Step-free, lower slope cost" : "Balanced route",
    distanceM: base * recFactor,
    walkMinutes: walk(base * recFactor),
    knownStairCount: prefs.avoidStairs ? 0 : Math.max(0, stairs - 1),
    pavedPct: Math.min(99, shortest.pavedPct + (prefs.preferPaved ? 18 : 4)),
    unpavedPct: prefs.preferPaved ? 2 : shortest.unpavedPct,
    unknownSurfacePct: Math.max(1, shortest.unknownSurfacePct - (prefs.preferDocumented ? 4 : 1)),
    slopeCostIndex: recIdx,
    slopeDifficulty: difficultyFor(recIdx),
    unknownSlopePct: Math.max(4, shortest.unknownSlopePct - (prefs.preferDocumented ? 10 : 2)),
    documentedPct: Math.min(98, shortest.documentedPct + (prefs.preferDocumented ? 28 : 8)),
  }
  recommended.unpavedPct = Math.max(0, Math.min(recommended.unpavedPct, 100 - recommended.pavedPct - recommended.unknownSurfacePct))

  const routes: RouteSummary[] = [shortest, recommended]

  const altFactor = 1 + 0.2 + 0.1 * sens
  if (altFactor <= maxFactor && (seed % 3 !== 0 || sens > 0.5)) {
    const altIdx = Math.round(100 * (1 - 0.65 * sens))
    routes.push({
      id: "alt-1",
      kind: "alternate",
      label: "Flatter, via main walkway",
      distanceM: base * altFactor,
      walkMinutes: walk(base * altFactor),
      knownStairCount: 0,
      pavedPct: 96,
      unpavedPct: 0,
      unknownSurfacePct: 4,
      slopeCostIndex: altIdx,
      slopeDifficulty: difficultyFor(altIdx),
      unknownSlopePct: 22 + (seed % 12),
      documentedPct: 61,
    })
  }

  return { status: "ready", routes }
}

/* ───────────────────────── MOCK MAP (replace with AccessMap) ───────────────── */

function MapPlaceholder({
  locations,
  startId,
  destinationId,
  pickMode,
  routes,
  selectedRouteId,
  onSelect,
}: {
  locations: MockLocation[]
  startId: string | null
  destinationId: string | null
  pickMode: PickMode
  routes: RouteSummary[]
  selectedRouteId: string | null
  onSelect: (id: string) => void
}) {
  const lats = locations.map((l) => l.lat)
  const lngs = locations.map((l) => l.lng)
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)]
  const pos = (l: MockLocation) => ({
    left: `${8 + ((l.lng - minLng) / (maxLng - minLng)) * 84}%`,
    top: `${8 + (1 - (l.lat - minLat) / (maxLat - minLat)) * 84}%`,
  })
  const selected = routes.find((r) => r.id === selectedRouteId)

  return (
    <div
      className={cn(
        "relative h-full w-full overflow-hidden bg-slate-800",
        "bg-[linear-gradient(rgba(148,163,184,.08)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,.08)_1px,transparent_1px)] bg-[size:48px_48px]",
        pickMode && "cursor-crosshair",
      )}
    >
      <p className="absolute top-3 left-3 rounded-md bg-slate-950/80 px-2.5 py-1.5 text-xs text-slate-300">
        Map placeholder. AccessMap replaces this during integration.
      </p>
      {selected && (
        <p className="absolute bottom-3 left-3 rounded-md bg-slate-950/80 px-2.5 py-1.5 text-xs text-slate-200" role="status">
          Showing: {selected.kind} route
        </p>
      )}
      {locations.map((l) => {
        const isStart = l.id === startId
        const isDest = l.id === destinationId
        return (
          <button
            key={l.id}
            type="button"
            style={pos(l)}
            onClick={() => onSelect(l.id)}
            aria-label={`${l.name}${isStart ? ", start" : ""}${isDest ? ", destination" : ""}${pickMode ? `. Set as ${pickMode}` : ""}`}
            className={cn(
              "group absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-800",
              isStart && "border-emerald-300 bg-slate-950",
              isDest && "border-emerald-300 bg-emerald-400",
              !isStart && !isDest && "border-slate-400 bg-slate-600 hover:border-white",
              pickMode && !isStart && !isDest && "border-emerald-400",
            )}
          >
            <span className="pointer-events-none absolute top-full left-1/2 mt-1 -translate-x-1/2 whitespace-nowrap rounded bg-slate-950/85 px-1.5 py-0.5 text-[11px] text-slate-200">
              {l.name}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/* ──────────────────────────────────── PAGE ──────────────────────────────── */

export default function Page() {
  const [startId, setStartId] = useState<string | null>("nest")
  const [destinationId, setDestinationId] = useState<string | null>("sauder")
  const [pickMode, setPickMode] = useState<PickMode>(null)
  const [preferences, setPreferences] = useState<RoutePreferences>(DEFAULT_PREFERENCES)
  const [result, setResult] = useState<RouteResultState>({ status: "idle" })
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
  const [retryKey, setRetryKey] = useState(0)
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selectedRouteId

  const locations = MOCK_LOCATIONS // INTEGRATION: from the data loader

  // Recalculate whenever start, destination or any preference changes.
  useEffect(() => {
    if (!startId || !destinationId || startId === destinationId) {
      setResult({ status: "idle" })
      setSelectedRouteId(null)
      return
    }
    let cancelled = false
    setResult({ status: "loading" })
    const timer = setTimeout(async () => {
      try {
        const next = await mockCalculateRoutes(startId, destinationId, preferences) // INTEGRATION: calculateRoutes
        if (cancelled) return
        setResult(next)
        if (next.status === "ready") {
          const keep = next.routes.find((r) => r.id === selectedRef.current)
          setSelectedRouteId((keep ?? next.routes.find((r) => r.kind === "recommended") ?? next.routes[0]).id)
        } else {
          setSelectedRouteId(null)
        }
      } catch {
        if (!cancelled) setResult({ status: "error" })
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [startId, destinationId, preferences, retryKey])

  // Map selection feeds the same state as the dropdowns.
  const handleMapSelect = useCallback(
    (id: string) => {
      if (pickMode === "start") setStartId(id)
      else if (pickMode === "destination") setDestinationId(id)
      else return
      setPickMode(null)
    },
    [pickMode],
  )

  useEffect(() => {
    if (!pickMode) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPickMode(null)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [pickMode])

  const swap = useCallback(() => {
    setStartId(destinationId)
    setDestinationId(startId)
  }, [startId, destinationId])

  const routes = useMemo(() => (result.status === "ready" ? result.routes : []), [result])

  return (
    <main className="flex h-dvh flex-col bg-slate-950 md:flex-row">
      <div className="relative h-[40dvh] shrink-0 md:order-2 md:h-auto md:flex-1" aria-label="Campus map" role="region">
        <MapPlaceholder
          locations={MOCK_LOCATIONS}
          startId={startId}
          destinationId={destinationId}
          pickMode={pickMode}
          routes={routes}
          selectedRouteId={selectedRouteId}
          onSelect={handleMapSelect}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:order-1 md:flex-none">
        <NavigationSidebar
          locations={locations}
          startId={startId}
          destinationId={destinationId}
          onStartChange={setStartId}
          onDestinationChange={setDestinationId}
          onSwap={swap}
          pickMode={pickMode}
          onPickModeChange={setPickMode}
          preferences={preferences}
          onPreferencesChange={setPreferences}
          result={result}
          selectedRouteId={selectedRouteId}
          onSelectRoute={setSelectedRouteId}
          onRetry={() => setRetryKey((k) => k + 1)}
        />
      </div>
    </main>
  )
}
