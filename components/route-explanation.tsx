'use client';

import { Info, AlertTriangle } from 'lucide-react';
import type { RouteResult, RoutingPreferences } from '@/lib/types';

interface RouteExplanationProps {
  recommended: RouteResult;
  shortest: RouteResult | null;
  preferences: RoutingPreferences;
}

function formatMetres(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m)} m`;
}

export function RouteExplanation({
  recommended,
  shortest,
  preferences,
}: RouteExplanationProps) {
  const isSameAsShortest =
    shortest !== null &&
    recommended.edgeIds.length === shortest.edgeIds.length &&
    recommended.edgeIds.every((id, i) => id === shortest.edgeIds[i]);

  const reasons: string[] = [];

  if (isSameAsShortest) {
    reasons.push(
      `The shortest feasible route (${formatMetres(recommended.distance)}) already provides the best match for your accessibility preferences within your +${preferences.maxDetourPercent}% detour budget.`,
    );
  } else if (shortest) {
    const extraMetres = Math.max(0, recommended.distance - shortest.distance);
    const extraPct =
      shortest.distance > 0
        ? Math.round((extraMetres / shortest.distance) * 100)
        : 0;

    reasons.push(
      `Adds ${formatMetres(extraMetres)} (+${extraPct}%, within your +${preferences.maxDetourPercent}% limit) compared to the shortest feasible path.`,
    );

    if (shortest.stairsCount > recommended.stairsCount) {
      const avoided = shortest.stairsCount - recommended.stairsCount;
      reasons.push(
        `Avoids ${avoided} stair segment${avoided > 1 ? 's' : ''} present on the shortest path.`,
      );
    }

    if (shortest.steepDistance > recommended.steepDistance) {
      const reduced = shortest.steepDistance - recommended.steepDistance;
      reasons.push(
        `Reduces steep-slope segments by ${formatMetres(reduced)} (${formatMetres(recommended.steepDistance)} vs ${formatMetres(shortest.steepDistance)}).`,
      );
    }

    if (
      recommended.maxKnownSlopeFactor !== null &&
      shortest.maxKnownSlopeFactor !== null &&
      recommended.maxKnownSlopeFactor < shortest.maxKnownSlopeFactor
    ) {
      reasons.push(
        `Lowers peak relative slope cost factor from ${shortest.maxKnownSlopeFactor.toFixed(1)}× to ${recommended.maxKnownSlopeFactor.toFixed(1)}×.`,
      );
    }

    const recPavedPct =
      recommended.distance > 0
        ? Math.round((recommended.pavedDistance / recommended.distance) * 100)
        : 0;
    const shortPavedPct =
      shortest.distance > 0
        ? Math.round((shortest.pavedDistance / shortest.distance) * 100)
        : 0;
    if (recPavedPct > shortPavedPct) {
      reasons.push(
        `Increases paved surface coverage from ${shortPavedPct}% to ${recPavedPct}%.`,
      );
    }

    if (
      preferences.penalizeUnknown &&
      recommended.unknownSlopeDistance < shortest.unknownSlopeDistance
    ) {
      reasons.push(
        `Reduces unverified-slope segments from ${formatMetres(shortest.unknownSlopeDistance)} to ${formatMetres(recommended.unknownSlopeDistance)}.`,
      );
    }
  }

  // Fallback summary if no comparative deltas triggered
  if (reasons.length === 1 && !isSameAsShortest) {
    const recPavedPct =
      recommended.distance > 0
        ? Math.round((recommended.pavedDistance / recommended.distance) * 100)
        : 0;
    reasons.push(
      `Offers ${recPavedPct}% paved coverage and ${recommended.stairsCount === 0 ? 'zero stairs' : `${recommended.stairsCount} stair segment(s)`}.`,
    );
  }

  const unknownPct =
    recommended.distance > 0
      ? Math.round((recommended.unknownSlopeDistance / recommended.distance) * 100)
      : 0;

  return (
    <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
      <div className="flex items-start gap-2">
        <Info className="mt-0.5 size-3.5 shrink-0 text-teal-400" aria-hidden="true" />
        <div className="space-y-1 text-slate-300">
          <p className="font-medium text-slate-100">Why this route was recommended</p>
          <ul className="space-y-1 text-[11px] leading-relaxed text-slate-300">
            {reasons.map((r, idx) => (
              <li key={idx}>{r}</li>
            ))}
          </ul>
        </div>
      </div>

      {recommended.unknownSlopeDistance > 0 && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200"
        >
          <AlertTriangle
            className="mt-0.5 size-3.5 shrink-0 text-amber-400"
            aria-hidden="true"
          />
          <span>
            <strong>Unknown slope coverage:</strong>{' '}
            {formatMetres(recommended.unknownSlopeDistance)} ({unknownPct}%) of
            this route lacks elevation/slope data.
          </span>
        </div>
      )}
    </div>
  );
}
