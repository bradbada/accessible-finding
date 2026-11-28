"use client";

import { useState } from "react";
import {
  NETWORK_COLOURS,
  SLOPE_STYLES,
  cx,
  routeStyle,
  type RouteKey,
} from "./map-helpers";

export interface MapLegendProps {
  routeKinds: { recommended: boolean; shortest: boolean; alternatives: number };
  slopeOverlay: boolean;
  onSlopeOverlayChange: (on: boolean) => void;
  /** Only pass when the parent supplied onEdgeBlock. */
  canBlock: boolean;
  blockMode: boolean;
  onBlockModeChange: (on: boolean) => void;
  hasBlocked: boolean;
  className?: string;
}

function LineSwatch({
  color,
  weight = 4,
  dash,
}: {
  color: string;
  weight?: number;
  dash?: string;
}) {
  return (
    <svg width="34" height="12" aria-hidden className="shrink-0">
      <line
        x1="3"
        y1="6"
        x2="31"
        y2="6"
        stroke={color}
        strokeWidth={Math.min(weight, 6)}
        strokeDasharray={dash}
        strokeLinecap="round"
      />
    </svg>
  );
}

function Row({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      {swatch}
      <span>{children}</span>
    </li>
  );
}

function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-md px-1 py-1 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
    >
      <span>{children}</span>
      <span
        className={cx(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors",
          checked ? "bg-teal-600" : "bg-slate-300 dark:bg-slate-600",
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

export function MapLegend({
  routeKinds,
  slopeOverlay,
  onSlopeOverlayChange,
  canBlock,
  blockMode,
  onBlockModeChange,
  hasBlocked,
  className,
}: MapLegendProps) {
  const [open, setOpen] = useState(true);
  const rec = routeStyle("recommended");
  const short = routeStyle("shortest");
  const hasRoutes = routeKinds.recommended || routeKinds.shortest || routeKinds.alternatives > 0;

  return (
    <section
      aria-label="Map legend"
      className={cx(
        "w-52 rounded-lg border border-border bg-background/95 text-xs text-foreground shadow-md backdrop-blur",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
      >
        Legend
        <span aria-hidden className="text-muted-foreground">
          {open ? "Hide" : "Show"}
        </span>
      </button>

      {open && (
        <div className="space-y-2 border-t border-border px-3 pb-2 pt-2">
          <div>
            <h3 className="mb-1 font-medium text-muted-foreground">Routes</h3>
            <ul className="space-y-1">
              {routeKinds.recommended && (
                <Row swatch={<LineSwatch color={rec.color} weight={rec.weight} />}>
                  {rec.label}
                </Row>
              )}
              {routeKinds.shortest && (
                <Row swatch={<LineSwatch color={short.color} dash={short.dashArray} />}>
                  {short.label}
                </Row>
              )}
              {Array.from({ length: Math.min(routeKinds.alternatives, 3) }, (_, i) => {
                const s = routeStyle(`alt-${i}` as RouteKey);
                return (
                  <Row key={i} swatch={<LineSwatch color={s.color} dash={s.dashArray} />}>
                    {s.label}
                  </Row>
                );
              })}
              {!hasRoutes && (
                <li className="text-muted-foreground">Pick a start and destination to see routes.</li>
              )}
              <Row
                swatch={
                  <span className="grid h-4 w-4 place-items-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                    A
                  </span>
                }
              >
                Start
              </Row>
              <Row
                swatch={
                  <span className="grid h-4 w-4 place-items-center rounded-full bg-rose-700 text-[10px] font-bold text-white">
                    B
                  </span>
                }
              >
                Destination
              </Row>
            </ul>
          </div>

          <div className="space-y-1">
            <h3 className="font-medium text-muted-foreground">Path network</h3>
            <Toggle checked={slopeOverlay} onChange={onSlopeOverlayChange}>
              Show slope and stairs
            </Toggle>
            {canBlock && (
              <Toggle checked={blockMode} onChange={onBlockModeChange}>
                Block paths (click a segment)
              </Toggle>
            )}
          </div>

          {(slopeOverlay || blockMode || hasBlocked) && (
            <ul className="space-y-1">
              {slopeOverlay &&
                SLOPE_STYLES.map((s) => (
                  <Row key={s.factor} swatch={<LineSwatch color={s.color} weight={5} />}>
                    {s.label}
                  </Row>
                ))}
              {slopeOverlay && (
                <Row swatch={<LineSwatch color={NETWORK_COLOURS.unknown} weight={3} dash="1 6" />}>
                  Slope not assessed
                </Row>
              )}
              {slopeOverlay && (
                <Row swatch={<LineSwatch color={NETWORK_COLOURS.stairs} weight={5} dash="2 6" />}>
                  Stairs
                </Row>
              )}
              {(hasBlocked || blockMode) && (
                <Row swatch={<LineSwatch color={NETWORK_COLOURS.blocked} weight={5} dash="3 7" />}>
                  Closed path
                </Row>
              )}
            </ul>
          )}

          {slopeOverlay && (
            <p className="text-muted-foreground">
              Slope data is incomplete. Segments marked “not assessed” may be steep and are never
              treated as flat.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export default MapLegend;
