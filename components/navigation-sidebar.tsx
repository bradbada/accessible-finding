'use client';

import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Compass,
  Crosshair,
  MapPin,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  CampusGraph,
  RoutingPreferences,
  RoutingResult,
} from '@/lib/types';
import type { CampusPlace } from '@/lib/data-loader';
import type { RouteKey, SelectionMode } from '@/components/access-map';
import { PreferencesPanel } from './preferences-panel';
import { RouteComparison } from './route-comparison';
import { cn } from '@/lib/utils';

export interface PlaceOption {
  nodeId: string;
  label: string;
  sublabel?: string;
}

interface NavigationSidebarProps {
  graph: CampusGraph | null;
  places: CampusPlace[];
  isDemoData: boolean;
  isLoadingGraph: boolean;
  startId: string | null;
  endId: string | null;
  onStartChange: (nodeId: string | null) => void;
  onEndChange: (nodeId: string | null) => void;
  onSwapEndpoints: () => void;
  selectionMode: SelectionMode;
  onSelectionModeChange: (mode: SelectionMode) => void;
  preferences: RoutingPreferences;
  onPreferencesChange: (next: RoutingPreferences) => void;
  routes: RoutingResult | null;
  activeRoute: RouteKey | null;
  onSelectRoute: (key: RouteKey) => void;
  blockedEdgeCount: number;
  onResetBlocked: () => void;
}

function EndpointSelector({
  id,
  badge,
  badgeClass,
  label,
  value,
  options,
  isPicking,
  onTogglePick,
  onChange,
}: {
  id: string;
  badge: 'A' | 'B';
  badgeClass: string;
  label: string;
  value: string | null;
  options: PlaceOption[];
  isPicking: boolean;
  onTogglePick: () => void;
  onChange: (nodeId: string | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const selectedOption = useMemo(
    () => options.find((o) => o.nodeId === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 40);
    return options
      .filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          o.nodeId.toLowerCase().includes(q) ||
          (o.sublabel && o.sublabel.toLowerCase().includes(q)),
      )
      .slice(0, 40);
  }, [options, query]);

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
            badgeClass,
          )}
          aria-hidden="true"
        >
          {badge}
        </span>

        <div className="relative min-w-0 flex-1">
          <label htmlFor={id} className="sr-only">
            {label}
          </label>
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 size-3.5 text-slate-500"
              aria-hidden="true"
            />
            <input
              id={id}
              type="text"
              role="combobox"
              aria-expanded={open}
              aria-controls={`${id}-listbox`}
              aria-autocomplete="list"
              placeholder={`Select ${label.toLowerCase()}…`}
              value={
                open
                  ? query
                  : selectedOption
                    ? selectedOption.label
                    : value
                      ? `Node ${value}`
                      : ''
              }
              onFocus={() => {
                setQuery('');
                setOpen(true);
              }}
              onBlur={() => {
                // Delay close so click on option fires first
                setTimeout(() => setOpen(false), 150);
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                if (!open) setOpen(true);
              }}
              className="h-8 w-full rounded-md border border-slate-800 bg-slate-950/80 pr-7 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
            />
            {value && (
              <button
                type="button"
                aria-label={`Clear ${label.toLowerCase()}`}
                onClick={() => {
                  onChange(null);
                  setQuery('');
                }}
                className="absolute right-1.5 rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {open && (
            <ul
              id={`${id}-listbox`}
              role="listbox"
              aria-label={`${label} options`}
              className="sidebar-scroll absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-md border border-slate-700 bg-slate-900 py-1 shadow-xl"
            >
              {filtered.length === 0 ? (
                <li className="px-3 py-2 text-xs text-slate-500">
                  No matching locations
                </li>
              ) : (
                filtered.map((opt) => (
                  <li
                    key={`${opt.nodeId}-${opt.label}`}
                    role="option"
                    aria-selected={opt.nodeId === value}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChange(opt.nodeId);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors hover:bg-slate-800',
                      opt.nodeId === value
                        ? 'bg-teal-500/15 text-teal-200'
                        : 'text-slate-200',
                    )}
                  >
                    <span className="truncate font-medium">{opt.label}</span>
                    {opt.sublabel && (
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {opt.sublabel}
                      </span>
                    )}
                  </li>
                ))
              )}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={onTogglePick}
          aria-pressed={isPicking}
          title={`Pick ${label.toLowerCase()} on map`}
          className={cn(
            'inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none',
            isPicking
              ? 'border-teal-400 bg-teal-500/20 text-teal-200'
              : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:bg-slate-800',
          )}
        >
          <Crosshair className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">
            {isPicking ? 'Cancel' : 'Map'}
          </span>
        </button>
      </div>
    </div>
  );
}

export function NavigationSidebar({
  graph,
  places,
  isDemoData,
  isLoadingGraph,
  startId,
  endId,
  onStartChange,
  onEndChange,
  onSwapEndpoints,
  selectionMode,
  onSelectionModeChange,
  preferences,
  onPreferencesChange,
  routes,
  activeRoute,
  onSelectRoute,
  blockedEdgeCount,
  onResetBlocked,
}: NavigationSidebarProps) {
  const options = useMemo<PlaceOption[]>(() => {
    if (places.length > 0) {
      // Deduplicate by nodeId+name, sort buildings first then alphabetically
      const seen = new Set<string>();
      const out: PlaceOption[] = [];
      for (const p of places) {
        const key = `${p.nodeId}:${p.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          nodeId: p.nodeId,
          label: p.name,
          sublabel: p.kind.replace(/_/g, ' '),
        });
      }
      return out.sort((a, b) => a.label.localeCompare(b.label));
    }
    if (!graph) return [];
    return graph.nodes.map((n) => ({
      nodeId: n.id,
      label: `Waypoint ${n.id}`,
      sublabel: `${n.lat.toFixed(4)}, ${n.lon.toFixed(4)}`,
    }));
  }, [places, graph]);

  return (
    <aside
      aria-label="Navigation controls and route details"
      className="flex h-full w-full flex-col border-r border-slate-800 bg-slate-950 text-slate-100 md:w-[400px] lg:w-[420px]"
    >
      {/* Compact Header */}
      <header className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-teal-500/15 text-teal-400 ring-1 ring-teal-500/30">
            <Compass className="size-4.5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-slate-50">
                AccessPath
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-teal-300">
                <MapPin className="size-2.5" aria-hidden="true" />
                UBC Vancouver
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Accessibility-aware campus routing
            </p>
          </div>
        </div>

        {isDemoData && (
          <span
            title="Using sample campus graph because processed OSM data is not loaded"
            className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"
          >
            Demo data
          </span>
        )}
      </header>

      {/* Scrollable Body */}
      <div className="sidebar-scroll flex-1 space-y-3 overflow-y-auto p-3.5">
        {/* Route Endpoints */}
        <section
          aria-label="Start and destination"
          className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/70 p-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
              Route Endpoints
            </h2>
            <button
              type="button"
              onClick={onSwapEndpoints}
              disabled={!startId && !endId}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200 disabled:pointer-events-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none"
            >
              <ArrowUpDown className="size-3" aria-hidden="true" />
              <span>Swap</span>
            </button>
          </div>

          <EndpointSelector
            id="start-selector"
            badge="A"
            badgeClass="bg-teal-500/20 text-teal-300 ring-1 ring-teal-500/40"
            label="Start location"
            value={startId}
            options={options}
            isPicking={selectionMode === 'start'}
            onTogglePick={() =>
              onSelectionModeChange(selectionMode === 'start' ? null : 'start')
            }
            onChange={onStartChange}
          />

          <EndpointSelector
            id="end-selector"
            badge="B"
            badgeClass="bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40"
            label="Destination"
            value={endId}
            options={options}
            isPicking={selectionMode === 'end'}
            onTogglePick={() =>
              onSelectionModeChange(selectionMode === 'end' ? null : 'end')
            }
            onChange={onEndChange}
          />

          {selectionMode && (
            <p
              role="status"
              className="rounded bg-teal-500/10 px-2.5 py-1.5 text-[11px] text-teal-200"
            >
              Click any walkable path node on the map to set{' '}
              <strong>
                {selectionMode === 'start' ? 'Start (A)' : 'Destination (B)'}
              </strong>
              .
            </p>
          )}

          {blockedEdgeCount > 0 && (
            <div className="flex items-center justify-between rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="size-3.5 text-amber-400" aria-hidden="true" />
                {blockedEdgeCount} blocked segment{blockedEdgeCount > 1 ? 's' : ''}
              </span>
              <button
                type="button"
                onClick={onResetBlocked}
                className="inline-flex items-center gap-1 font-medium text-amber-300 underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Reset
              </button>
            </div>
          )}
        </section>

        {/* Preferences */}
        <PreferencesPanel
          preferences={preferences}
          onChange={onPreferencesChange}
        />

        {/* Route Comparison & Explanation */}
        <RouteComparison
          routes={routes}
          activeRoute={activeRoute}
          onSelectRoute={onSelectRoute}
          preferences={preferences}
          hasEndpoints={Boolean(startId && endId)}
          isLoadingGraph={isLoadingGraph}
        />
      </div>

      {/* Discreet Hackathon Prototype Notice */}
      <footer className="shrink-0 border-t border-slate-800/80 bg-slate-950 px-4 py-2 text-[10px] leading-snug text-slate-500">
        Hackathon prototype — routes are for demonstration only and are not
        certified accessible. Slope factors reflect relative cost, not physical
        grade %.
      </footer>
    </aside>
  );
}
