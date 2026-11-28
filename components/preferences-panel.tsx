'use client';

import { useState } from 'react';
import {
  Accessibility,
  ChevronDown,
  ChevronUp,
  Footprints,
  SlidersHorizontal,
} from 'lucide-react';
import type { RoutingPreferences } from '@/lib/types';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export interface MobilityPreset {
  id: 'wheelchair' | 'limited-mobility' | 'stroller' | 'pedestrian';
  label: string;
  shortDesc: string;
  preferences: RoutingPreferences;
}

export const MOBILITY_PRESETS: MobilityPreset[] = [
  {
    id: 'wheelchair',
    label: 'Wheelchair',
    shortDesc: 'No stairs, paved, gentle slopes',
    preferences: {
      avoidStairs: true,
      preferPaved: true,
      slopeSensitivity: 0.85,
      maxDetourPercent: 40,
      penalizeUnknown: true,
    },
  },
  {
    id: 'limited-mobility',
    label: 'Assisted',
    shortDesc: 'Avoid stairs, moderate slope caution',
    preferences: {
      avoidStairs: true,
      preferPaved: true,
      slopeSensitivity: 0.65,
      maxDetourPercent: 30,
      penalizeUnknown: true,
    },
  },
  {
    id: 'stroller',
    label: 'Rolling / Cart',
    shortDesc: 'No stairs, smoother surfaces',
    preferences: {
      avoidStairs: true,
      preferPaved: true,
      slopeSensitivity: 0.5,
      maxDetourPercent: 25,
      penalizeUnknown: false,
    },
  },
  {
    id: 'pedestrian',
    label: 'Standard',
    shortDesc: 'Shortest balanced walking path',
    preferences: {
      avoidStairs: false,
      preferPaved: false,
      slopeSensitivity: 0.2,
      maxDetourPercent: 20,
      penalizeUnknown: false,
    },
  },
];

function matchesPreset(a: RoutingPreferences, b: RoutingPreferences): boolean {
  return (
    a.avoidStairs === b.avoidStairs &&
    a.preferPaved === b.preferPaved &&
    Math.abs(a.slopeSensitivity - b.slopeSensitivity) < 0.005 &&
    a.maxDetourPercent === b.maxDetourPercent &&
    a.penalizeUnknown === b.penalizeUnknown
  );
}

interface PreferencesPanelProps {
  preferences: RoutingPreferences;
  onChange: (next: RoutingPreferences) => void;
}

export function PreferencesPanel({
  preferences,
  onChange,
}: PreferencesPanelProps) {
  const [expanded, setExpanded] = useState(true);

  const activePreset = MOBILITY_PRESETS.find((p) =>
    matchesPreset(preferences, p.preferences),
  );

  const slopePercent = Math.round(preferences.slopeSensitivity * 100);

  return (
    <section
      aria-label="Mobility preferences"
      className="rounded-lg border border-slate-800 bg-slate-900/70 p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Accessibility className="size-4 text-teal-400" aria-hidden="true" />
          <h2 className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
            Mobility Profile
          </h2>
          {!activePreset && (
            <span className="rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-medium text-teal-300">
              Custom
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none"
        >
          <SlidersHorizontal className="size-3" aria-hidden="true" />
          <span>{expanded ? 'Hide' : 'Tune'}</span>
          {expanded ? (
            <ChevronUp className="size-3" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-3" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Presets grid */}
      <div
        role="group"
        aria-label="Mobility presets"
        className="mt-2.5 grid grid-cols-2 gap-1.5"
      >
        {MOBILITY_PRESETS.map((preset) => {
          const isSelected = activePreset?.id === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChange({ ...preset.preferences })}
              className={cn(
                'flex flex-col items-start rounded-md border px-2.5 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none',
                isSelected
                  ? 'border-teal-500/70 bg-teal-500/15 text-teal-100'
                  : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60',
              )}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium">
                {preset.id === 'pedestrian' && (
                  <Footprints className="size-3 text-slate-400" aria-hidden="true" />
                )}
                {preset.label}
              </span>
              <span className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">
                {preset.shortDesc}
              </span>
            </button>
          );
        })}
      </div>

      {/* Individual controls */}
      {expanded && (
        <div className="mt-3 space-y-3 border-t border-slate-800/80 pt-3">
          {/* Toggles */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <Label
                htmlFor="pref-avoid-stairs"
                className="cursor-pointer text-xs font-normal text-slate-200"
              >
                Avoid stairs
              </Label>
              <Switch
                id="pref-avoid-stairs"
                checked={preferences.avoidStairs}
                onCheckedChange={(checked) =>
                  onChange({ ...preferences, avoidStairs: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <Label
                htmlFor="pref-prefer-paved"
                className="cursor-pointer text-xs font-normal text-slate-200"
              >
                Prefer paved surfaces
              </Label>
              <Switch
                id="pref-prefer-paved"
                checked={preferences.preferPaved}
                onCheckedChange={(checked) =>
                  onChange({ ...preferences, preferPaved: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <Label
                  htmlFor="pref-penalize-unknown"
                  className="cursor-pointer text-xs font-normal text-slate-200"
                >
                  Prefer documented accessibility info
                </Label>
                <p className="text-[10px] text-slate-400">
                  Penalizes paths missing slope or surface data
                </p>
              </div>
              <Switch
                id="pref-penalize-unknown"
                checked={preferences.penalizeUnknown}
                onCheckedChange={(checked) =>
                  onChange({ ...preferences, penalizeUnknown: checked })
                }
              />
            </div>
          </div>

          {/* Slope sensitivity slider (0–100% -> 0–1) */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <Label
                htmlFor="pref-slope-sensitivity"
                className="font-normal text-slate-200"
              >
                Slope sensitivity
              </Label>
              <span className="font-mono text-[11px] text-teal-300">
                {slopePercent}%
              </span>
            </div>
            <Slider
              id="pref-slope-sensitivity"
              aria-label="Slope sensitivity"
              min={0}
              max={100}
              step={5}
              value={[slopePercent]}
              onValueChange={([val]) =>
                onChange({ ...preferences, slopeSensitivity: val / 100 })
              }
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Ignore slopes</span>
              <span>Stronger slope avoidance</span>
            </div>
          </div>

          {/* Max detour slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label
                htmlFor="pref-max-detour"
                className="font-normal text-slate-200"
              >
                Max acceptable detour
              </Label>
              <span className="font-mono text-[11px] text-teal-300">
                +{preferences.maxDetourPercent}%
              </span>
            </div>
            <Slider
              id="pref-max-detour"
              aria-label="Maximum acceptable detour"
              min={0}
              max={100}
              step={5}
              value={[preferences.maxDetourPercent]}
              onValueChange={([val]) =>
                onChange({ ...preferences, maxDetourPercent: val })
              }
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>0% (shortest only)</span>
              <span>+100%</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
