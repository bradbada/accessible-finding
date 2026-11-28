'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Footprints,
  Loader2,
  MapPinOff,
  Mountain,
  Route as RouteIcon,
  ShieldAlert,
} from 'lucide-react';
import type {
  RouteResult,
  RoutingPreferences,
  RoutingResult,
} from '@/lib/types';
import type { RouteKey } from '@/components/access-map';
import { RouteExplanation } from './route-explanation';
import { cn } from '@/lib/utils';

interface RouteComparisonProps {
  routes: RoutingResult | null;
  activeRoute: RouteKey | null;
  onSelectRoute: (key: RouteKey) => void;
  preferences: RoutingPreferences;
  hasEndpoints: boolean;
  isLoadingGraph: boolean;
}

const WALKING_SPEED_MS = 1.4;

function formatDistance(metres: number): string {
  if (metres >= 1000) return `${(metres / 1000).toFixed(2)} km`;
  return `${Math.round(metres)} m`;
}

function formatWalkTime(metres: number): string {
  const mins = Math.max(1, Math.round(metres / WALKING_SPEED_MS / 60));
  return `${mins} min`;
}

function slopeDifficultyLabel(factor: number | null): {
  text: string;
  tone: 'good' | 'moderate' | 'steep' | 'unknown';
} {
  if (factor === null) return { text: 'Unknown', tone: 'unknown' };
  if (factor <= 1.15) return { text: `${factor.toFixed(1)}× Flat`, tone: 'good' };
  if (factor < 1.5) return { text: `${factor.toFixed(1)}× Gentle`, tone: 'moderate' };
  return { text: `${factor.toFixed(1)}× Steep`, tone: 'steep' };
}

function sameEdges(a: RouteResult, b: RouteResult): boolean {
  return (
    a.edgeIds.length === b.edgeIds.length &&
    a.edgeIds.every((id, i) => id === b.edgeIds[i])
  );
}

interface CardItem {
  key: RouteKey;
  title: string;
  badge?: string;
  accentColor: string;
  route: RouteResult;
}

export function RouteComparison({
  routes,
  activeRoute,
  onSelectRoute,
  preferences,
  hasEndpoints,
  isLoadingGraph,
}: RouteComparisonProps) {
  if (isLoadingGraph) {
    return (
      <div
        role="status"
        className="flex flex-col items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/50 p-6 text-center text-xs text-slate-400"
      >
        <Loader2 className="size-5 animate-spin text-teal-400" aria-hidden="true" />
        <p>Loading UBC Vancouver pedestrian network…</p>
      </div>
    );
  }

  if (!hasEndpoints) {
    return (
      <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/30 p-4 text-center text-xs text-slate-400">
        <RouteIcon className="mx-auto mb-2 size-5 text-slate-500" aria-hidden="true" />
        <p className="font-medium text-slate-300">Select start and destination</p>
        <p className="mt-1 text-[11px] text-slate-500">
          Choose campus locations above or click{' '}
          <span className="text-teal-400">Pick on map</span> to calculate
          accessible routes.
        </p>
      </div>
    );
  }

  if (!routes || (!routes.recommended && !routes.shortest)) {
    return (
      <div
        role="alert"
        className="space-y-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200"
      >
        <div className="flex items-start gap-2">
          <MapPinOff className="mt-0.5 size-4 shrink-0 text-rose-400" aria-hidden="true" />
          <div>
            <p className="font-semibold text-rose-100">No accessible route found</p>
            <p className="mt-1 text-[11px] leading-relaxed text-rose-200/80">
              No path satisfies your current hard constraints between these
              locations. Try:
            </p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-rose-200/80">
              {preferences.avoidStairs && (
                <li>Temporarily disabling &ldquo;Avoid stairs&rdquo;</li>
              )}
              <li>Increasing the maximum acceptable detour</li>
              <li>Unblocking any manually blocked path segments on the map</li>
            </ul>
          </div>
        </div>
      </div>
    );
  }

  const cards: CardItem[] = [];
  const { recommended, shortest, alternatives } = routes;
  const identical = !!recommended && !!shortest && sameEdges(recommended, shortest);

  if (recommended) {
    cards.push({
      key: 'recommended',
      title: 'Recommended Route',
      badge: identical ? 'Also shortest' : 'Best match',
      accentColor: '#0d9488',
      route: recommended,
    });
  }

  if (shortest && !identical) {
    cards.push({
      key: 'shortest',
      title: 'Shortest Feasible',
      badge: 'Baseline',
      accentColor: '#4338ca',
      route: shortest,
    });
  }

  alternatives.forEach((alt, idx) => {
    const altColors = ['#c026d3', '#475569', '#0284c7'];
    cards.push({
      key: `alt-${idx}` as RouteKey,
      title: `Alternative ${idx + 1}`,
      accentColor: altColors[idx % altColors.length],
      route: alt,
    });
  });

  const baselineDistance = shortest?.distance ?? recommended?.distance ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
          Route Comparison ({cards.length})
        </h2>
        <span className="text-[10px] text-slate-500">Click a card to focus</span>
      </div>

      <div className="space-y-2" role="list" aria-label="Calculated routes">
        {cards.map((card) => {
          const isActive =
            activeRoute === card.key ||
            (activeRoute === null && card.key === 'recommended');
          const r = card.route;
          const deltaM = r.distance - baselineDistance;
          const deltaPct =
            baselineDistance > 0 ? Math.round((deltaM / baselineDistance) * 100) : 0;
          const pavedPct =
            r.distance > 0 ? Math.round((r.pavedDistance / r.distance) * 100) : 0;
          const slopeInfo = slopeDifficultyLabel(r.maxKnownSlopeFactor);

          return (
            <button
              key={card.key}
              type="button"
              role="listitem"
              aria-pressed={isActive}
              onClick={() => onSelectRoute(card.key)}
              className={cn(
                'w-full rounded-lg border p-3 text-left transition-all focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none',
                isActive
                  ? 'border-teal-500/80 bg-slate-900 shadow-sm shadow-teal-950/50'
                  : 'border-slate-800 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-900/70',
              )}
            >
              {/* Top row: color bar + title + distance */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block h-3 w-1.5 rounded-full"
                    style={{ backgroundColor: card.accentColor }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-slate-100">
                    {card.title}
                  </span>
                  {card.badge && (
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 text-[10px] font-medium',
                        card.key === 'recommended'
                          ? 'bg-teal-500/15 text-teal-300'
                          : 'bg-indigo-500/20 text-indigo-300',
                      )}
                    >
                      {card.badge}
                    </span>
                  )}
                </div>

                <div className="text-right">
                  <div className="font-mono text-xs font-semibold text-slate-100">
                    {formatDistance(r.distance)}
                  </div>
                  <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400">
                    <Clock className="size-2.5" aria-hidden="true" />
                    <span>{formatWalkTime(r.distance)}</span>
                    {card.key !== 'shortest' && deltaM > 1 && (
                      <span className="text-slate-500">
                        (+{formatDistance(deltaM)}, +{deltaPct}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Metrics grid */}
              <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-slate-800/80 pt-2 text-[11px]">
                {/* Slope difficulty (relative factor, NOT gradient %) */}
                <div className="rounded bg-slate-950/60 px-2 py-1">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500">
                    <Mountain className="size-2.5" aria-hidden="true" />
                    <span>Slope factor</span>
                  </div>
                  <div
                    className={cn(
                      'mt-0.5 font-medium',
                      slopeInfo.tone === 'good' && 'text-emerald-400',
                      slopeInfo.tone === 'moderate' && 'text-amber-300',
                      slopeInfo.tone === 'steep' && 'text-rose-400',
                      slopeInfo.tone === 'unknown' && 'text-slate-400',
                    )}
                  >
                    {slopeInfo.text}
                  </div>
                </div>

                {/* Stairs */}
                <div className="rounded bg-slate-950/60 px-2 py-1">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500">
                    <Footprints className="size-2.5" aria-hidden="true" />
                    <span>Stairs</span>
                  </div>
                  <div
                    className={cn(
                      'mt-0.5 font-medium',
                      r.stairsCount === 0 ? 'text-emerald-400' : 'text-amber-300',
                    )}
                  >
                    {r.stairsCount === 0
                      ? 'None'
                      : `${r.stairsCount} seg${r.stairsCount > 1 ? 's' : ''}`}
                  </div>
                </div>

                {/* Surface */}
                <div className="rounded bg-slate-950/60 px-2 py-1">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500">
                    <CheckCircle2 className="size-2.5" aria-hidden="true" />
                    <span>Paved</span>
                  </div>
                  <div className="mt-0.5 font-medium text-slate-200">
                    {pavedPct}%
                  </div>
                </div>
              </div>

              {/* Warnings row */}
              {(r.unknownSlopeDistance > 0 || r.steepDistance > 0) && (
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                  {r.steepDistance > 0 && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
                      <ShieldAlert className="size-2.5" aria-hidden="true" />
                      {formatDistance(r.steepDistance)} steep
                    </span>
                  )}
                  {r.unknownSlopeDistance > 0 && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                      <AlertTriangle className="size-2.5" aria-hidden="true" />
                      {formatDistance(r.unknownSlopeDistance)} unknown slope
                    </span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {recommended && (
        <RouteExplanation
          recommended={recommended}
          shortest={shortest}
          preferences={preferences}
        />
      )}
    </div>
  );
}
