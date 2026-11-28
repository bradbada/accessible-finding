"use client"

import { useId, useState } from "react"
import { ArrowDownUp, ChevronDown, Crosshair, MapPin, SlidersHorizontal } from "lucide-react"
import { cn } from "@/lib/utils"
import { PreferencesPanel, type RoutePreferences } from "@/components/preferences-panel"
import { RouteComparison, type RouteResultState } from "@/components/route-comparison"
import { RouteExplanation } from "@/components/route-explanation"

export interface LocationOption {
  id: string
  name: string
  area?: string
}

export type PickMode = "start" | "destination" | null

interface NavigationSidebarProps {
  locations: LocationOption[]
  startId: string | null
  destinationId: string | null
  onStartChange: (id: string | null) => void
  onDestinationChange: (id: string | null) => void
  onSwap: () => void
  pickMode: PickMode
  onPickModeChange: (mode: PickMode) => void
  preferences: RoutePreferences
  onPreferencesChange: (next: RoutePreferences) => void
  result: RouteResultState
  selectedRouteId: string | null
  onSelectRoute: (id: string) => void
  onRetry: () => void
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"

function PlaceField({
  label,
  marker,
  value,
  options,
  onChange,
  picking,
  onTogglePick,
}: {
  label: string
  marker: "start" | "destination"
  value: string | null
  options: LocationOption[]
  onChange: (id: string | null) => void
  picking: boolean
  onTogglePick: () => void
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-300">
        {label}
      </label>
      <div className="flex gap-1.5">
        <div className="relative min-w-0 flex-1">
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute top-1/2 left-2.5 size-2.5 -translate-y-1/2 rounded-full",
              marker === "start" ? "border-2 border-emerald-400" : "bg-emerald-400",
            )}
          />
          <select
            id={id}
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value || null)}
            className={cn(
              "h-10 w-full appearance-none rounded-lg border border-slate-700 bg-slate-900 pr-8 pl-8 text-sm text-slate-100 hover:border-slate-500",
              focusRing,
            )}
          >
            <option value="">Select a place</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        </div>
        <button
          type="button"
          aria-pressed={picking}
          onClick={onTogglePick}
          title={`Select ${label.toLowerCase()} on map`}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium",
            picking ? "border-emerald-400 bg-emerald-500 text-slate-950" : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500",
            focusRing,
          )}
        >
          <Crosshair className="size-4" aria-hidden="true" />
          <span>{picking ? "Cancel" : "On map"}</span>
          <span className="sr-only"> select {label.toLowerCase()}</span>
        </button>
      </div>
    </div>
  )
}

export function NavigationSidebar(props: NavigationSidebarProps) {
  const {
    locations,
    startId,
    destinationId,
    onStartChange,
    onDestinationChange,
    onSwap,
    pickMode,
    onPickModeChange,
    preferences,
    onPreferencesChange,
    result,
    selectedRouteId,
    onSelectRoute,
    onRetry,
  } = props

  const [prefsOpen, setPrefsOpen] = useState(true)
  const prefsId = useId()

  const routes = result.status === "ready" ? result.routes : []
  const recommended = routes.find((r) => r.kind === "recommended")
  const shortest = routes.find((r) => r.kind === "shortest")

  return (
    <aside aria-label="AccessPath navigation" className="flex min-h-0 flex-1 flex-col bg-slate-950 text-slate-100 md:w-[400px] md:flex-none md:border-r md:border-slate-800">
      <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-emerald-500 text-slate-950">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="6" cy="18" r="2" />
              <circle cx="18" cy="6" r="2" />
              <path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5" />
            </svg>
          </span>
          <h1 className="text-base font-semibold tracking-tight">AccessPath</h1>
        </div>
        <p className="flex items-center gap-1.5 rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-300">
          <MapPin className="size-3 text-emerald-400" aria-hidden="true" />
          UBC Vancouver
        </p>
      </header>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <section aria-label="Trip" className="space-y-2.5">
          <PlaceField
            label="Start"
            marker="start"
            value={startId}
            options={locations}
            onChange={onStartChange}
            picking={pickMode === "start"}
            onTogglePick={() => onPickModeChange(pickMode === "start" ? null : "start")}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onSwap}
              className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-300 hover:bg-slate-800", focusRing)}
            >
              <ArrowDownUp className="size-3.5" aria-hidden="true" />
              Swap start and destination
            </button>
          </div>
          <PlaceField
            label="Destination"
            marker="destination"
            value={destinationId}
            options={locations}
            onChange={onDestinationChange}
            picking={pickMode === "destination"}
            onTogglePick={() => onPickModeChange(pickMode === "destination" ? null : "destination")}
          />
          {pickMode && (
            <p role="status" className="rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              Select the {pickMode === "start" ? "start" : "destination"} on the map. Press Esc to cancel.
            </p>
          )}
        </section>

        <section aria-label="Preferences">
          <button
            type="button"
            aria-expanded={prefsOpen}
            aria-controls={prefsId}
            onClick={() => setPrefsOpen((o) => !o)}
            className={cn("flex w-full items-center justify-between rounded-lg px-1 py-1 text-left", focusRing)}
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <SlidersHorizontal className="size-4 text-emerald-400" aria-hidden="true" />
              Preferences
            </span>
            <ChevronDown className={cn("size-4 text-slate-400 transition-transform", prefsOpen && "rotate-180")} aria-hidden="true" />
          </button>
          <div id={prefsId} hidden={!prefsOpen} className="mt-3">
            <PreferencesPanel preferences={preferences} onChange={onPreferencesChange} />
          </div>
        </section>

        <section aria-label="Routes" className="space-y-3">
          <h2 className="text-sm font-semibold">Routes</h2>
          <RouteComparison result={result} selectedRouteId={selectedRouteId} onSelectRoute={onSelectRoute} onRetry={onRetry} />
          <RouteExplanation recommended={recommended} shortest={shortest} preferences={preferences} />
        </section>
      </div>

      <footer className="border-t border-slate-800 px-4 py-2.5">
        <p className="text-[11px] leading-snug text-slate-400">
          Hackathon prototype. Routes are not certified accessible. Check conditions on site before you rely on a route.
        </p>
      </footer>
    </aside>
  )
}
