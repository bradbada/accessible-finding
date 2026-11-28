"use client"

import { useId } from "react"
import { cn } from "@/lib/utils"

/**
 * UI-side preference state.
 * INTEGRATION: map this to the shared preference interface in lib/types.ts
 * inside the adapter in app/page.tsx (slopeSensitivity is already 0–1).
 */
export type MobilityProfileId =
  | "standard"
  | "manual-wheelchair"
  | "power-wheelchair"
  | "walker"
  | "low-stamina"
  | "stroller"
  | "custom"

export interface RoutePreferences {
  profile: MobilityProfileId
  avoidStairs: boolean
  preferPaved: boolean
  /** 0–1. The slider shows 0–100%. */
  slopeSensitivity: number
  /** Max acceptable extra distance vs. the shortest feasible route, in percent. */
  maxDetourPercent: number
  preferDocumented: boolean
}

type PresetValues = Omit<RoutePreferences, "profile">

export const MOBILITY_PROFILES: {
  id: Exclude<MobilityProfileId, "custom">
  label: string
  hint: string
  values: PresetValues
}[] = [
  {
    id: "standard",
    label: "Standard",
    hint: "No special restrictions",
    values: { avoidStairs: false, preferPaved: false, slopeSensitivity: 0.2, maxDetourPercent: 15, preferDocumented: false },
  },
  {
    id: "manual-wheelchair",
    label: "Manual wheelchair",
    hint: "No stairs, paved, low slopes",
    values: { avoidStairs: true, preferPaved: true, slopeSensitivity: 0.85, maxDetourPercent: 40, preferDocumented: true },
  },
  {
    id: "power-wheelchair",
    label: "Power wheelchair",
    hint: "No stairs, paved, some slope",
    values: { avoidStairs: true, preferPaved: true, slopeSensitivity: 0.6, maxDetourPercent: 50, preferDocumented: true },
  },
  {
    id: "walker",
    label: "Walker or cane",
    hint: "No stairs, gentle slopes",
    values: { avoidStairs: true, preferPaved: true, slopeSensitivity: 0.7, maxDetourPercent: 30, preferDocumented: false },
  },
  {
    id: "low-stamina",
    label: "Low stamina",
    hint: "Avoid steep, tiring climbs",
    values: { avoidStairs: true, preferPaved: false, slopeSensitivity: 0.65, maxDetourPercent: 25, preferDocumented: false },
  },
  {
    id: "stroller",
    label: "Stroller",
    hint: "No stairs, smooth surfaces",
    values: { avoidStairs: true, preferPaved: true, slopeSensitivity: 0.5, maxDetourPercent: 30, preferDocumented: false },
  },
]

export const DEFAULT_PREFERENCES: RoutePreferences = {
  profile: "manual-wheelchair",
  ...MOBILITY_PROFILES[1].values,
}

/** Slider percentage (0–100) → internal 0–1. */
export const percentToUnit = (p: number) => Math.min(1, Math.max(0, p / 100))
/** Internal 0–1 → slider percentage. */
export const unitToPercent = (u: number) => Math.round(Math.min(1, Math.max(0, u)) * 100)

function slopeLabel(unit: number) {
  if (unit < 0.01) return "Ignore slope"
  if (unit < 0.34) return "Low sensitivity"
  if (unit < 0.67) return "Moderate sensitivity"
  return "High sensitivity"
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p id={`${id}-l`} className="text-sm font-medium text-slate-100">
          {label}
        </p>
        <p id={`${id}-d`} className="mt-0.5 text-xs leading-snug text-slate-400">
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={`${id}-d`}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors",
          checked ? "border-emerald-400 bg-emerald-500" : "border-slate-600 bg-slate-800",
          focusRing,
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-0.5 rounded-full bg-white shadow transition-transform",
            "h-[18px] w-[18px]",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  )
}

function SliderRow({
  label,
  description,
  value,
  min = 0,
  max = 100,
  step,
  display,
  valueText,
  onChange,
}: {
  label: string
  description: string
  value: number
  min?: number
  max?: number
  step: number
  display: string
  valueText: string
  onChange: (next: number) => void
}) {
  const id = useId()
  return (
    <div className="py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-slate-100">
          {label}
        </label>
        <output htmlFor={id} className="text-sm font-semibold tabular-nums text-emerald-300">
          {display}
        </output>
      </div>
      <p id={`${id}-d`} className="mt-0.5 text-xs leading-snug text-slate-400">
        {description}
      </p>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-describedby={`${id}-d`}
        aria-valuetext={valueText}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn("mt-2 h-2 w-full cursor-pointer accent-emerald-400", focusRing)}
      />
    </div>
  )
}

export function PreferencesPanel({
  preferences,
  onChange,
}: {
  preferences: RoutePreferences
  onChange: (next: RoutePreferences) => void
}) {
  const profileId = useId()

  /** Any individual edit switches the profile to "custom". */
  const patch = (p: Partial<PresetValues>) => onChange({ ...preferences, ...p, profile: "custom" })

  const applyProfile = (id: Exclude<MobilityProfileId, "custom">) => {
    const preset = MOBILITY_PROFILES.find((m) => m.id === id)
    if (preset) onChange({ profile: id, ...preset.values })
  }

  const slopePct = unitToPercent(preferences.slopeSensitivity)

  return (
    <section aria-labelledby={`${profileId}-h`} className="space-y-3">
      <div>
        <h2 id={`${profileId}-h`} className="text-sm font-semibold text-slate-100">
          Mobility profile
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">Pick a starting point, then fine-tune below.</p>
      </div>

      <div role="group" aria-labelledby={`${profileId}-h`} className="grid grid-cols-2 gap-1.5">
        {MOBILITY_PROFILES.map((p) => {
          const active = preferences.profile === p.id
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              onClick={() => applyProfile(p.id)}
              className={cn(
                "rounded-lg border px-2.5 py-2 text-left transition-colors",
                active
                  ? "border-emerald-400 bg-emerald-500/10 text-emerald-100"
                  : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500",
                focusRing,
              )}
            >
              <span className="block text-sm font-medium leading-tight">{p.label}</span>
              <span className="mt-0.5 block text-[11px] leading-tight text-slate-400">{p.hint}</span>
            </button>
          )
        })}
      </div>

      {preferences.profile === "custom" && (
        <p className="text-xs text-emerald-300" role="status">
          Custom profile: you changed a preset value.
        </p>
      )}

      <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-900/60 px-3">
        <ToggleRow
          label="Avoid stairs"
          description="Exclude routes that use known stairs."
          checked={preferences.avoidStairs}
          onChange={(v) => patch({ avoidStairs: v })}
        />
        <ToggleRow
          label="Prefer paved surfaces"
          description="Favor paved paths over gravel, dirt or unknown surfaces."
          checked={preferences.preferPaved}
          onChange={(v) => patch({ preferPaved: v })}
        />
        <SliderRow
          label="Slope sensitivity"
          description="Higher values weigh slope-related difficulty more heavily."
          value={slopePct}
          step={5}
          display={`${slopePct}%`}
          valueText={`${slopePct} percent, ${slopeLabel(preferences.slopeSensitivity)}`}
          onChange={(v) => patch({ slopeSensitivity: percentToUnit(v) })}
        />
        <SliderRow
          label="Maximum detour"
          description="How much longer than the shortest feasible route you accept."
          value={preferences.maxDetourPercent}
          min={0}
          max={100}
          step={5}
          display={preferences.maxDetourPercent === 0 ? "No detour" : `+${preferences.maxDetourPercent}%`}
          valueText={
            preferences.maxDetourPercent === 0
              ? "No detour allowed"
              : `Up to ${preferences.maxDetourPercent} percent longer than the shortest route`
          }
          onChange={(v) => patch({ maxDetourPercent: v })}
        />
        <ToggleRow
          label="Prefer documented accessibility info"
          description="Favor path segments with recorded slope, surface and stair data."
          checked={preferences.preferDocumented}
          onChange={(v) => patch({ preferDocumented: v })}
        />
      </div>
    </section>
  )
}
