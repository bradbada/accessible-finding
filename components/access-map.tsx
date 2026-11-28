"use client";

import dynamic from "next/dynamic";
import type { AccessMapProps } from "./map-helpers";

export type { AccessMapProps, RouteKey, SelectionMode } from "./map-helpers";

/**
 * Leaflet touches `window` on import, so the real map is loaded client-side only.
 * The parent must give this component a height (it fills 100% of its parent).
 */
const AccessMapInner = dynamic(() => import("./access-map-inner"), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="grid h-full w-full animate-pulse place-items-center bg-muted text-sm text-muted-foreground"
    >
      Loading map…
    </div>
  ),
});

export function AccessMap(props: AccessMapProps) {
  return <AccessMapInner {...props} />;
}

export default AccessMap;
