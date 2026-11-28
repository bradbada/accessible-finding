"use client"

import { AlertTriangle, ChevronsUp, Layers, Mountain, RefreshCw, RouteOff } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * UI-side route summary.
 * INTEGRATION: build these from the calculateRoutes output in app/page.tsx.
 *
 * slopeCostIndex is a RELATIVE cost factor (shortest route = 100).
 * It is NOT a gradient percentage and must never be labelled as one.
 */
export type RouteKind = "shortest" | "recommended" | "alternate"
export type SlopeDifficulty = "low" | "moderate" | "high"

export interface RouteSummary {
  id: string
  kind: RouteKind
  label: string
  distanceM: number
  walkMinutes: number
  /** Known stairs only. null when stair data is unavailable. */
  knownStairCount: number | null
  pavedPct: number
  unpavedPct: number
  unknownSurfacePct: number
  slopeCostIndex: number
  slopeDifficulty: SlopeDifficulty
  /** Share of route length with no slope data (0–100). */
  unknownSlopePct: number
  /** Share of route length with documented accessibility info (0–100). */
  documentedPct: number
}

export type RouteResultState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; routes: RouteSummary[] }
  | { status: "no-route"; message?: string }
  | { status: "error"; message?: string }

export const UNKNOWN_SLOPE_WARNING_PCT = 15

const KIND_LABEL: Record<RouteKind, string> = {
  shortest: "Shortest feasible",
  recommended: "Recommended",
  alternate: "Alternate",
}

const DIFFICULTY_LABEL: Record<SlopeDifficulty, string> = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
}

export const formatDistance = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`)

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"

function DifficultyMeter({ level }: { level: SlopeDifficulty }) {
  const filled = level === "low" ? 1 : level === "moderate" ? 2 : 3
  const color = level === "low" ? "bg-emerald-400" : level === "moderate" ? "bg-amber-400" : "bg-rose-400"
  return (
    <span className="flex gap-0.5" aria-hidden="true">
      {[1, 2, 3].map((i) => (
        <span key={i} className={cn("h-1.5 w-5 rounded-full", i <= filled ? color : "bg-slate-700")} />
      ))}
    </span>
  )
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="mt-0.5 text-slate-500" aria-hidden="true">
        {icon}
      </span>
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0 text-slate-300">{children}</dd>
    </div>
  )
}

function RouteCard({
  route,
  shortest,
  selected,
  onSelect,
}: {
  route: RouteSummary
  shortest: RouteSummary | undefined
  selected: boolean
  onSelect: () => void
}) {
  const isShortest = route.kind === "shortest"
  const extraM = shortest ? route.distanceM - shortest.distanceM : 0
  const extraPct = shortest && shortest.distanceM > 0 ? (extraM / shortest.distanceM) * 100 : 0
  const slopeDelta = shortest && shortest.slopeCostIndex > 0 ? Math.round((1 - route.slopeCostIndex / shortest.slopeCostIndex) * 100) : 0

  return (
    <article
      aria-label={`${KIND_LABEL[route.kind]} route`}
      className={cn(
        "rounded-xl border bg-slate-900 transition-colors",
        selected ? "border-emerald-400 ring-1 ring-emerald-400/40" : "border-slate-800",
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn("flex w-full items-start justify-between gap-3 rounded-t-xl px-3.5 pt-3 pb-2 text-left", focusRing)}
      >
        <span className="min-w-0">
          <span
            className={cn(
              "inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
              route.kind === "recommended" && "bg-emerald-500 text-slate-950",
              route.kind === "shortest" && "bg-slate-700 text-slate-100",
              route.kind === "alternate" && "border border-slate-600 text-slate-200",
            )}
          >
            {KIND_LABEL[route.kind]}
          </span>
          <span className="mt-1.5 block truncate text-sm text-slate-400">{route.label}</span>
        </span>
        <span className="text-right">
          <span className="block text-xl font-semibold leading-none tabular-nums text-slate-50">{formatDistance(route.distanceM)}</span>
          <span className="mt-1 block text-xs tabular-nums text-slate-400">{route.walkMinutes} min walk</span>
        </span>
      </button>

      <div className="space-y-2.5 px-3.5 pb-3.5">
        <p className="text-xs text-slate-300">
          {isShortest || Math.abs(extraM) < 1 ? (
            <span className="text-slate-400">Baseline for comparison</span>
          ) : (
            <>
              <span className="font-semibold tabular-nums text-slate-100">
                {extraM > 0 ? "+" : "−"}
                {formatDistance(Math.abs(extraM))} ({extraM > 0 ? "+" : "−"}
                {Math.abs(extraPct).toFixed(0)}%)
              </span>{" "}
              <span className="text-slate-400">vs. shortest</span>
            </>
          )}
        </p>

        <dl className="space-y-1.5">
          <Row icon={<Mountain className="size-3.5" />} label="Slope-related difficulty">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <DifficultyMeter level={route.slopeDifficulty} />
              <span className="font-medium text-slate-100">{DIFFICULTY_LABEL[route.slopeDifficulty]} slope difficulty</span>
            </span>
            <span className="mt-0.5 block text-slate-400">
              Relative slope cost <span className="tabular-nums text-slate-300">{Math.round(route.slopeCostIndex)}</span> (shortest = 100)
              {!isShortest && slopeDelta !== 0 && (
                <span className="tabular-nums">
                  {" "}
                  · {Math.abs(slopeDelta)}% {slopeDelta > 0 ? "lower" : "higher"} than shortest
                </span>
              )}
            </span>
          </Row>

          <Row icon={<ChevronsUp className="size-3.5" />} label="Stairs">
            {route.knownStairCount === null ? (
              <span className="text-amber-300">Stair data unavailable</span>
            ) : route.knownStairCount === 0 ? (
              <span>No known stairs</span>
            ) : (
              <span className="font-medium text-rose-300">
                {route.knownStairCount} known stair{route.knownStairCount === 1 ? "" : "s"}
              </span>
            )}
          </Row>

          <Row icon={<Layers className="size-3.5" />} label="Surface">
            <span className="tabular-nums">
              {Math.round(route.pavedPct)}% paved · {Math.round(route.unpavedPct)}% unpaved · {Math.round(route.unknownSurfacePct)}% unknown
            </span>
            <span className="mt-0.5 block text-slate-400">
              <span className="tabular-nums">{Math.round(route.documentedPct)}%</span> has documented accessibility info
            </span>
          </Row>
        </dl>

        {route.unknownSlopePct >= UNKNOWN_SLOPE_WARNING_PCT && (
          <p
            role="note"
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs leading-snug text-amber-100"
          >
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Slope is unknown for <span className="font-semibold tabular-nums">{Math.round(route.unknownSlopePct)}%</span> of this route. Its slope
              difficulty may be understated.
            </span>
          </p>
        )}
      </div>
    </article>
  )
}

function DistanceComparison({ routes }: { routes: RouteSummary[] }) {
  const max = Math.max(...routes.map((r) => r.distanceM), 1)
  return (
    <figure className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
      <figcaption className="text-xs font-semibold text-slate-200">Distance comparison</figcaption>
      <ul className="mt-2 space-y-1.5">
        {routes.map((r) => (
          <li key={r.id} className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-2 text-xs">
            <span className="truncate text-slate-400">{KIND_LABEL[r.kind]}</span>
            <span className="h-2 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
              <span
                className={cn("block h-full rounded-full", r.kind === "recommended" ? "bg-emerald-400" : "bg-slate-500")}
                style={{ width: `${(r.distanceM / max) * 100}%` }}
              />
            </span>
            <span className="text-right tabular-nums text-slate-200">{formatDistance(r.distanceM)}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}

function LoadingState() {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <p className="text-sm text-slate-300">Calculating routes for your preferences…</p>
      {[0, 1].map((i) => (
        <div key={i} className="animate-pulse space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-3.5 motion-reduce:animate-none">
          <div className="flex justify-between">
            <div className="h-5 w-28 rounded bg-slate-800" />
            <div className="h-6 w-16 rounded bg-slate-800" />
          </div>
          <div className="h-3 w-3/4 rounded bg-slate-800" />
          <div className="h-3 w-1/2 rounded bg-slate-800" />
        </div>
      ))}
    </div>
  )
}

export function RouteComparison({
  result,
  selectedRouteId,
  onSelectRoute,
  onRetry,
}: {
  result: RouteResultState
  selectedRouteId: string | null
  onSelectRoute: (id: string) => void
  onRetry?: () => void
}) {
  if (result.status === "idle") {
    return (
      <div className="rounded-xl border border-dashed border-slate-700 px-4 py-6 text-center">
        <p className="text-sm font-medium text-slate-200">Choose a start and destination</p>
        <p className="mt-1 text-xs text-slate-400">Routes appear here and update as you change preferences.</p>
      </div>
    )
  }

  if (result.status === "loading") return <LoadingState />

  if (result.status === "no-route" || result.status === "error") {
    const isError = result.status === "error"
    return (
      <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-4">
        <div className="flex items-start gap-3">
          <RouteOff className="mt-0.5 size-5 shrink-0 text-rose-300" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-rose-100">{isError ? "Couldn’t calculate routes" : "No route matches these preferences"}</p>
            <p className="mt-1 text-xs leading-snug text-rose-100/80">
              {result.message ??
                (isError
                  ? "Something went wrong while calculating. Try again."
                  : "Try raising the maximum detour, turning off Avoid stairs, or choosing different points.")}
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className={cn(
                  "mt-3 inline-flex items-center gap-1.5 rounded-md border border-rose-300/50 px-2.5 py-1.5 text-xs font-medium text-rose-50 hover:bg-rose-500/20",
                  focusRing,
                )}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Recalculate
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const { routes } = result
  const shortest = routes.find((r) => r.kind === "shortest")
  const order: Record<RouteKind, number> = { recommended: 0, shortest: 1, alternate: 2 }
  const sorted = [...routes].sort((a, b) => order[a.kind] - order[b.kind])

  return (
    <div className="space-y-3">
      <div aria-live="polite" className="sr-only">
        {routes.length} routes found.
      </div>
      {sorted.map((r) => (
        <RouteCard key={r.id} route={r} shortest={shortest} selected={r.id === selectedRouteId} onSelect={() => onSelectRoute(r.id)} />
      ))}
      {routes.length > 1 && <DistanceComparison routes={sorted} />}
    </div>
  )
}
