"use client"

import { AlertTriangle, CheckCircle2, Info, Route as RouteIcon } from "lucide-react"
import type { RouteResult, RoutingPreferences, RoutingResult } from "@/lib/types"
import { compareRoutes, type RouteTradeoff } from "@/lib/route-stats"
import { routeStyle } from "@/components/map-helpers"
import { cn } from "@/lib/utils"

const m = (x: number) => (x >= 10000 ? `${(x / 1000).toFixed(1)} km` : `${Math.round(x).toLocaleString("en-CA")} m`)
const share = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : 0)
/** Estimate only: distance at a typical 1.2 m/s walking pace, not a personalized travel time. */
const estMinutes = (metres: number) => Math.max(1, Math.round(metres / 1.2 / 60))

/** Plain-language explanation built only from calculated statistics. */
export function explainRecommendation(s: RouteResult, r: RouteResult, t: RouteTradeoff, prefs: RoutingPreferences): string {
  if (r === s) {
    if (prefs.slopeSensitivity === 0) return "Slope sensitivity is off, so the shortest feasible route is recommended."
    return s.steepDistance === 0
      ? "The shortest feasible route has no known steeper segments, so it is also your best match."
      : `No route within your +${prefs.maxDetourPercent}% limit scores better for you, so the shortest feasible route is recommended.`
  }
  const parts: string[] = [`Walk ${m(t.extraDistance)} farther (+${t.extraDistancePercent.toFixed(1)}%)`]
  if (t.steepDistanceAvoided > 0) parts.push(`to avoid ${m(t.steepDistanceAvoided)} of known steeper segments`)
  else parts.push("for a lower known slope cost")
  if (t.stairsAvoided > 0) parts.push(`and ${t.stairsAvoided} stair segment${t.stairsAvoided > 1 ? "s" : ""}`)
  return parts.join(" ") + "."
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" | "muted" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-slate-300">{label}</dt>
      <dd className={cn("truncate text-sm font-medium", tone === "good" && "text-emerald-300", tone === "warn" && "text-amber-300", tone === "muted" && "text-slate-200", !tone && "text-white")}>
        {value}
      </dd>
    </div>
  )
}

function Swatch({ kind }: { kind: "recommended" | "shortest" }) {
  const s = routeStyle(kind)
  return (
    <svg width="26" height="8" aria-hidden className="shrink-0">
      <line x1="2" y1="4" x2="24" y2="4" stroke={s.color} strokeWidth={kind === "recommended" ? 4 : 3} strokeDasharray={s.dashArray ? "6 4" : undefined} strokeLinecap="round" />
    </svg>
  )
}

function RouteCard({ kind, route, shortest }: { kind: "shortest" | "recommended"; route: RouteResult; shortest: RouteResult }) {
  const isRec = kind === "recommended"
  const extra = route.distance - shortest.distance
  return (
    <article className={cn("rounded-lg border p-3", isRec ? "border-teal-500/60 bg-teal-500/10" : "border-slate-700 bg-slate-900/70")}>
      <header className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Swatch kind={kind} />
          <h3 className="text-sm font-semibold text-white">{isRec ? "Recommended for you" : "Shortest feasible"}</h3>
        </div>
        {isRec && (
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/20 px-2 py-0.5 text-[11px] font-medium text-teal-100">
            <CheckCircle2 className="size-3" /> Best match
          </span>
        )}
      </header>
      <p className="mb-2 flex items-baseline gap-2">
        <span className="text-xl font-semibold tabular-nums text-white">{m(route.distance)}</span>
        <span className="text-xs text-slate-300" title="Estimated at a typical 1.2 m/s walking pace; not adjusted for your preferences">
          est. {estMinutes(route.distance)} min at typical pace
        </span>
      </p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        <Stat label="Extra distance" value={isRec && extra > 0.5 ? `+${m(extra)} (+${((100 * extra) / shortest.distance).toFixed(1)}%)` : "—"} tone={isRec && extra > 0.5 ? undefined : "muted"} />
        <Stat label="Known steeper" value={route.steepDistance > 0 ? m(route.steepDistance) : "None known"} tone={route.steepDistance > 0 ? "warn" : "good"} />
        <Stat label="Stairs" value={route.stairsCount > 0 ? `${route.stairsCount} segment${route.stairsCount > 1 ? "s" : ""}` : "None"} tone={route.stairsCount > 0 ? "warn" : "good"} />
        <Stat label="No slope data" value={`${share(route.unknownSlopeDistance, route.distance)}% of route`} tone="muted" />
      </dl>
    </article>
  )
}

export function RouteComparison({ routes, prefs, loading }: { routes: RoutingResult | null; prefs: RoutingPreferences; loading: boolean }) {
  if (loading) {
    return <div className="space-y-2" aria-busy>{[0, 1].map((i) => <div key={i} className="h-32 animate-pulse rounded-lg bg-slate-900" />)}</div>
  }
  if (!routes) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-dashed border-slate-600 p-3 text-sm text-slate-300">
        <RouteIcon className="size-4 shrink-0" /> Choose a start and destination to compare routes.
      </p>
    )
  }
  const s = routes.shortest, r = routes.recommended
  if (!s || !r) {
    return (
      <div role="status" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-medium">No route meets your requirements</p>
          <p className="mt-1 text-amber-100/90">Every connection uses stairs, a closed path or a path marked not wheelchair-accessible. Limits are never relaxed automatically: try another location, reopen closed paths, or allow stairs.</p>
        </div>
      </div>
    )
  }
  if (s.distance === 0) return <p className="rounded-lg border border-slate-700 p-3 text-sm text-slate-300">Start and destination are the same point.</p>

  const t = compareRoutes(s, r)
  const same = r === s
  return (
    <div className="space-y-2">
      <p className="rounded-lg bg-slate-800/70 px-3 py-2 text-sm leading-snug text-slate-100">{explainRecommendation(s, r, t, prefs)}</p>
      <RouteCard kind="recommended" route={r} shortest={s} />
      {!same && <RouteCard kind="shortest" route={s} shortest={s} />}
      {!same && t.moreUnknownSlope && (
        <p className="flex items-start gap-1.5 text-xs leading-snug text-amber-100/90">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          More of this route has no slope data ({Math.round(t.recommendedUnknownSlopePercent)}% vs {Math.round(t.shortestUnknownSlopePercent)}%), so it is not confirmed to be gentler overall.
        </p>
      )}
    </div>
  )
}
