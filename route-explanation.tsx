"use client"

import { Info } from "lucide-react"
import { formatDistance, UNKNOWN_SLOPE_WARNING_PCT, type RouteSummary } from "@/components/route-comparison"
import type { RoutePreferences } from "@/components/preferences-panel"

/**
 * Builds plain-language reasons from calculated route statistics only.
 * Slope is always described as a relative cost, never as a gradient percentage.
 */
export function buildExplanation(
  recommended: RouteSummary,
  shortest: RouteSummary | undefined,
  prefs: RoutePreferences,
): { reasons: string[]; cautions: string[] } {
  const reasons: string[] = []
  const cautions: string[] = []

  if (!shortest || shortest.id === recommended.id) {
    reasons.push("The shortest feasible route already fits your preferences, so no detour was needed.")
  } else {
    const extraM = recommended.distanceM - shortest.distanceM
    const extraPct = shortest.distanceM > 0 ? (extraM / shortest.distanceM) * 100 : 0
    reasons.push(
      extraM > 0
        ? `It is ${formatDistance(extraM)} (${extraPct.toFixed(0)}%) longer than the shortest route, within your ${prefs.maxDetourPercent}% detour limit.`
        : `It is ${formatDistance(Math.abs(extraM))} shorter than the shortest feasible route.`,
    )

    if (shortest.slopeCostIndex > 0) {
      const cut = Math.round((1 - recommended.slopeCostIndex / shortest.slopeCostIndex) * 100)
      if (cut > 0) reasons.push(`Its relative slope cost is ${cut}% lower (${Math.round(recommended.slopeCostIndex)} vs. ${Math.round(shortest.slopeCostIndex)}).`)
      else if (cut < 0) cautions.push(`Its relative slope cost is ${Math.abs(cut)}% higher than the shortest route.`)
    }

    if (shortest.knownStairCount && shortest.knownStairCount > 0 && recommended.knownStairCount === 0) {
      reasons.push(`It avoids ${shortest.knownStairCount} known stair${shortest.knownStairCount === 1 ? "" : "s"} on the shortest route.`)
    }

    const pavedGain = Math.round(recommended.pavedPct - shortest.pavedPct)
    if (pavedGain > 0) reasons.push(`It is ${Math.round(recommended.pavedPct)}% paved, up ${pavedGain} points from the shortest route.`)

    const docGain = Math.round(recommended.documentedPct - shortest.documentedPct)
    if (prefs.preferDocumented && docGain > 0) {
      reasons.push(`${Math.round(recommended.documentedPct)}% of it has documented accessibility info (+${docGain} points).`)
    }
  }

  if (recommended.knownStairCount && recommended.knownStairCount > 0) {
    cautions.push(
      prefs.avoidStairs
        ? `It still includes ${recommended.knownStairCount} known stair${recommended.knownStairCount === 1 ? "" : "s"}, because no step-free route fit your limits.`
        : `It includes ${recommended.knownStairCount} known stair${recommended.knownStairCount === 1 ? "" : "s"}.`,
    )
  }
  if (recommended.unknownSlopePct >= UNKNOWN_SLOPE_WARNING_PCT) {
    cautions.push(`Slope is unknown for ${Math.round(recommended.unknownSlopePct)}% of it, so its slope cost is incomplete.`)
  }
  if (recommended.unknownSurfacePct >= UNKNOWN_SLOPE_WARNING_PCT) {
    cautions.push(`Surface type is unknown for ${Math.round(recommended.unknownSurfacePct)}% of it.`)
  }

  return { reasons, cautions }
}

export function RouteExplanation({
  recommended,
  shortest,
  preferences,
}: {
  recommended: RouteSummary | undefined
  shortest: RouteSummary | undefined
  preferences: RoutePreferences
}) {
  if (!recommended) return null
  const { reasons, cautions } = buildExplanation(recommended, shortest, preferences)

  return (
    <section aria-labelledby="why-recommended" className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
      <h2 id="why-recommended" className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
        <Info className="size-4" aria-hidden="true" />
        Why this route
      </h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-slate-200 marker:text-emerald-400">
        {reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {cautions.length > 0 && (
        <>
          <h3 className="mt-3 text-xs font-semibold text-amber-200">Keep in mind</h3>
          <ul className="mt-1.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-amber-100/90 marker:text-amber-400">
            {cautions.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
