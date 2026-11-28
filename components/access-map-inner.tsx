"use client";

import "leaflet/dist/leaflet.css";
import "./access-map.css";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Pane,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import type { GraphNode } from "@/lib/types";
import { MapLegend } from "./map-legend";
import {
  DEFAULT_ZOOM,
  NETWORK_COLOURS,
  SNAP_LIMIT_METRES,
  UBC_CENTER,
  cx,
  describePair,
  eligibleNodes,
  formatDistance,
  groupEdges,
  resolveActiveKey,
  routeEntries,
  routeStyle,
  slopeStyle,
  snapToNode,
  type AccessMapProps,
  type EdgePair,
  type RouteEntry,
  type RouteKey,
  type SelectionMode,
} from "./map-helpers";

/* ------------------------------------------------------------------ */
/* Marker icons                                                        */
/* ------------------------------------------------------------------ */

const pinIcon = (kind: "start" | "end") =>
  L.divIcon({
    className: "am-pin-wrap",
    html: `<div class="am-pin am-pin--${kind}"><span>${kind === "start" ? "A" : "B"}</span></div>`,
    iconSize: [34, 44],
    iconAnchor: [17, 44],
    popupAnchor: [0, -40],
  });

const START_ICON = pinIcon("start");
const END_ICON = pinIcon("end");

/* ------------------------------------------------------------------ */
/* Map-internal controllers                                            */
/* ------------------------------------------------------------------ */

function SelectionHandler({
  nodes,
  selectionMode,
  disabled,
  onSelect,
  onMiss,
  onHover,
}: {
  nodes: GraphNode[];
  selectionMode: SelectionMode;
  disabled: boolean;
  onSelect: (id: string, mode: "start" | "end") => void;
  onMiss: () => void;
  onHover: (n: GraphNode | null) => void;
}) {
  const frame = useRef<number | null>(null);

  useMapEvents({
    click(e) {
      if (!selectionMode || disabled) return;
      const hit = snapToNode(e.latlng.lat, e.latlng.lng, nodes);
      if (hit) onSelect(hit.node.id, selectionMode);
      else onMiss();
    },
    mousemove(e) {
      if (!selectionMode || disabled) return;
      const { lat, lng } = e.latlng;
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() =>
        onHover(snapToNode(lat, lng, nodes)?.node ?? null),
      );
    },
    mouseout() {
      onHover(null);
    },
  });

  useEffect(() => {
    if (!selectionMode) onHover(null);
  }, [selectionMode, onHover]);

  useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    },
    [],
  );

  return null;
}

function FitController({ points, sig }: { points: [number, number][]; sig: string }) {
  const map = useMap();
  const latest = useRef(points);
  latest.current = points;

  useEffect(() => {
    if (!sig || latest.current.length < 2) return;
    // Extra left/bottom padding keeps routes clear of the legend overlay.
    map.fitBounds(L.latLngBounds(latest.current), { paddingTopLeft: [232, 48], paddingBottomRight: [56, 48], maxZoom: 18 });
  }, [map, sig]);

  return null;
}

/** Keeps Leaflet in sync when the parent (e.g. a collapsing sidebar) resizes. */
function ResizeWatcher() {
  const map = useMap();
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

function pairStyle(p: EdgePair, blockMode: boolean): L.PathOptions {
  const base = { lineCap: "round" as const, interactive: false };
  if (p.blocked)
    return { ...base, color: NETWORK_COLOURS.blocked, weight: 5, dashArray: "3 7", opacity: 0.95 };
  if (p.stairs)
    return { ...base, color: NETWORK_COLOURS.stairs, weight: 5, dashArray: "2 6", opacity: 0.9 };
  const s = slopeStyle(p.slope);
  if (s) return { ...base, color: s.color, weight: 5, opacity: 0.85 };
  // Unknown slope: neutral and dotted, deliberately not a "good" colour.
  return {
    ...base,
    color: NETWORK_COLOURS.unknown,
    weight: blockMode ? 3 : 2,
    dashArray: "1 6",
    opacity: 0.65,
  };
}

function NetworkLayer({
  pairs,
  slopeOverlay,
  blockMode,
  onEdgeBlock,
  userClosed,
  onUserClosedChange,
}: {
  pairs: EdgePair[];
  slopeOverlay: boolean;
  blockMode: boolean;
  onEdgeBlock?: (edgeId: string, blocked: boolean) => void;
  userClosed: Set<string>;
  onUserClosedChange: (key: string, closed: boolean) => void;
}) {
  const map = useMap();
  const showAll = slopeOverlay || blockMode;
  // Paths the user closed are always shown: hiding them would hide why a route changed.
  // Restrictions from the data (~830 private roads / roads with separately mapped
  // sidewalks) are only drawn with the overlay; drawing them always made much of
  // campus look "closed".
  const visible = pairs.filter((p) => showAll || (p.blocked && userClosed.has(p.key)));

  return (
    <Pane name="network" style={{ zIndex: 410 }}>
      {visible.map((p) => (
        <Fragment key={p.key}>
          <Polyline positions={p.geometry} pathOptions={pairStyle(p, blockMode)} />
          {showAll && (
            <Polyline
              positions={p.geometry}
              pathOptions={{ color: "#000", opacity: 0.01, weight: 16, interactive: true }}
              bubblingMouseEvents
            >
              <Tooltip sticky>{describePair(p)}</Tooltip>
              {blockMode && onEdgeBlock && (
                <Popup>
                  <div className="am-popup">
                    <p className="am-popup__title">{p.blocked ? "Closed path" : "Path segment"}</p>
                    <p>{describePair(p)}</p>
                    <button
                      type="button"
                      className={cx("am-popup__btn", p.blocked && "am-popup__btn--reopen")}
                      onClick={() => {
                        p.edges.forEach((e) => onEdgeBlock(e.id, !p.blocked));
                        onUserClosedChange(p.key, !p.blocked);
                        map.closePopup();
                      }}
                    >
                      {p.blocked ? "Reopen this path" : "Block this path"}
                    </button>
                  </div>
                </Popup>
              )}
            </Polyline>
          )}
        </Fragment>
      ))}
    </Pane>
  );
}

function RouteLayer({
  entries,
  activeKey,
  onSelect,
}: {
  entries: RouteEntry[];
  activeKey: RouteKey | null;
  onSelect?: (key: RouteKey) => void;
}) {
  const drawable = entries.filter((e) => e.route.coordinates.length >= 2);
  const inactive = drawable.filter((e) => e.key !== activeKey);
  const active = drawable.find((e) => e.key === activeKey);

  const line = (e: RouteEntry, isActive: boolean) => {
    const s = routeStyle(e.key);
    const label = e.alsoShortest ? `${s.label} (also the shortest)` : s.label;
    const extras = [
      formatDistance(e.route.distance),
      e.route.stairsCount > 0 ? `${e.route.stairsCount} stairs` : null,
      e.route.unknownSlopeDistance > 0
        ? `${formatDistance(e.route.unknownSlopeDistance)} slope unknown`
        : null,
    ].filter(Boolean);

    return (
      <Polyline
        key={`${e.key}-line-${isActive}`}
        positions={e.route.coordinates}
        pathOptions={{
          color: s.color,
          weight: isActive ? s.weight + 1 : s.weight,
          dashArray: s.dashArray,
          opacity: isActive ? 1 : 0.75,
          lineCap: "round",
          lineJoin: "round",
          interactive: true,
        }}
        eventHandlers={{ click: () => onSelect?.(e.key) }}
      >
        <Tooltip sticky>
          {label} · {extras.join(" · ")}
        </Tooltip>
      </Polyline>
    );
  };

  const casing = (e: RouteEntry, isActive: boolean) => (
    <Polyline
      key={`${e.key}-casing-${isActive}`}
      positions={e.route.coordinates}
      pathOptions={{
        color: "#ffffff",
        weight: routeStyle(e.key).weight + (isActive ? 4 : 3),
        opacity: 0.92,
        lineCap: "round",
        lineJoin: "round",
        interactive: false,
      }}
    />
  );

  return (
    <>
      <Pane name="route-casing" style={{ zIndex: 415 }}>
        {inactive.map((e) => casing(e, false))}
      </Pane>
      <Pane name="route-inactive" style={{ zIndex: 420 }}>
        {inactive.map((e) => line(e, false))}
      </Pane>
      <Pane name="route-active-casing" style={{ zIndex: 425 }}>
        {active && casing(active, true)}
      </Pane>
      <Pane name="route-active" style={{ zIndex: 430 }}>
        {active && line(active, true)}
      </Pane>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function AccessMapInner({
  graph,
  startId,
  endId,
  routes,
  activeRoute,
  selectionMode,
  onNodeSelect,
  onEdgeBlock,
  onRouteSelect,
  isLoading = false,
  className,
}: AccessMapProps) {
  const [slopeOverlay, setSlopeOverlay] = useState(false);
  const [blockMode, setBlockMode] = useState(false);
  const [hoverNode, setHoverNode] = useState<GraphNode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [userClosed, setUserClosed] = useState<Set<string>>(() => new Set());
  const onUserClosedChange = (key: string, closed: boolean) =>
    setUserClosed((prev) => {
      const next = new Set(prev);
      if (closed) next.add(key);
      else next.delete(key);
      return next;
    });

  const canBlock = typeof onEdgeBlock === "function";
  const blocking = canBlock && blockMode;

  const nodeById = useMemo(() => new Map((graph?.nodes ?? []).map((n) => [n.id, n])), [graph]);
  const eligible = useMemo(() => eligibleNodes(graph), [graph]);
  const pairs = useMemo(() => groupEdges(graph?.edges ?? [], nodeById), [graph, nodeById]);
  const entries = useMemo(() => routeEntries(routes), [routes]);
  const activeKey = resolveActiveKey(activeRoute, entries);
  const active = entries.find((e) => e.key === activeKey) ?? null;

  const start = startId ? (nodeById.get(startId) ?? null) : null;
  const end = endId ? (nodeById.get(endId) ?? null) : null;

  // Fit both primary routes (recommended + shortest) and both markers.
  const primary = entries.filter((e) => e.key === "recommended" || e.key === "shortest");
  const fitPoints: [number, number][] = [
    ...primary.flatMap((e) => e.route.coordinates),
    ...(start ? [[start.lat, start.lon] as [number, number]] : []),
    ...(end ? [[end.lat, end.lon] as [number, number]] : []),
  ];
  const fitSig = start && end ? `${start.id}:${end.id}:${primary.map((e) => e.route.edgeIds.length + ":" + e.route.distance.toFixed(0)).join("|")}` : "";

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const isEmpty = !isLoading && (!graph || graph.nodes.length === 0);
  const noRoute =
    !isLoading && !!routes && !!startId && !!endId && !routes.recommended && !routes.shortest;

  const pill =
    "pointer-events-none absolute left-1/2 z-[1100] -translate-x-1/2 rounded-full px-4 py-2 text-sm font-medium shadow-lg";

  return (
    <div
      className={cx("access-map relative h-full w-full overflow-hidden", className)}
      data-selecting={selectionMode ?? undefined}
      aria-busy={isLoading}
    >
      <MapContainer
        center={UBC_CENTER}
        zoom={DEFAULT_ZOOM}
        minZoom={13}
        maxZoom={19}
        zoomControl={false}
        preferCanvas
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <ZoomControl position="topright" />
        <ResizeWatcher />
        <FitController points={fitPoints} sig={fitSig} />
        <SelectionHandler
          nodes={eligible}
          selectionMode={selectionMode}
          disabled={blocking}
          onSelect={onNodeSelect}
          onMiss={() =>
            eligible.length > 0 &&
            setNotice(`No open path within ${SNAP_LIMIT_METRES} m of that spot. Click closer to a path.`)
          }
          onHover={setHoverNode}
        />

        <NetworkLayer
          pairs={pairs}
          slopeOverlay={slopeOverlay}
          blockMode={blocking}
          onEdgeBlock={onEdgeBlock}
          userClosed={userClosed}
          onUserClosedChange={onUserClosedChange}
        />
        <RouteLayer
          entries={entries}
          activeKey={activeKey}
          onSelect={selectionMode ? undefined : onRouteSelect}
        />

        {hoverNode && selectionMode && (
          <CircleMarker
            center={[hoverNode.lat, hoverNode.lon]}
            radius={12}
            pathOptions={{
              color: selectionMode === "start" ? "#0f766e" : "#be123c",
              weight: 3,
              dashArray: "4 4",
              fillOpacity: 0.12,
              interactive: false,
            }}
          />
        )}
        {start && (
          <Marker
            position={[start.lat, start.lon]}
            icon={START_ICON}
            title="Start"
            zIndexOffset={1000}
          />
        )}
        {end && (
          <Marker
            position={[end.lat, end.lon]}
            icon={END_ICON}
            title="Destination"
            zIndexOffset={1000}
          />
        )}
      </MapContainer>

      {/* Overlays live outside the Leaflet container so clicks never reach the map */}
      {selectionMode && (
        <div
          role="status"
          className={cx(
            pill,
            "top-3 text-white",
            selectionMode === "start" ? "bg-teal-700" : "bg-rose-700",
          )}
        >
          {selectionMode === "start"
            ? "Click a path to set the start"
            : "Click a path to set the destination"}
        </div>
      )}
      {notice && (
        <div role="alert" className={cx(pill, "top-14 bg-foreground text-background")}>
          {notice}
        </div>
      )}
      {noRoute && (
        <div
          role="status"
          className={cx(pill, "top-3 max-w-[90%] bg-amber-100 text-center text-amber-950")}
        >
          No route found between these points. Try relaxing your preferences or reopening a
          closed path.
        </div>
      )}

      <MapLegend
        className="absolute bottom-6 left-3 z-[1100]"
        routeKinds={{
          recommended: entries.some((e) => e.key === "recommended"),
          shortest: entries.some((e) => e.key === "shortest" || e.alsoShortest),
          alternatives: entries.filter((e) => e.key.startsWith("alt-")).length,
        }}
        slopeOverlay={slopeOverlay}
        onSlopeOverlayChange={setSlopeOverlay}
        canBlock={canBlock}
        blockMode={blocking}
        onBlockModeChange={setBlockMode}
        hasBlocked={pairs.some((p) => p.blocked && userClosed.has(p.key))}
      />

      {isLoading && (
        <div className="absolute inset-0 z-[1200] grid place-items-center bg-background/70 backdrop-blur-sm">
          <div className="flex items-center gap-3 rounded-lg border border-border bg-background px-4 py-3 text-sm shadow-lg">
            <span
              aria-hidden
              className="h-4 w-4 animate-spin rounded-full border-2 border-teal-600 border-t-transparent"
            />
            Loading campus paths…
          </div>
        </div>
      )}

      {isEmpty && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-[1100] mx-auto w-fit max-w-[90%] rounded-lg border border-border bg-background/95 px-4 py-3 text-center text-sm shadow-lg">
          <p className="font-medium">No path network loaded</p>
          <p className="text-muted-foreground">
            The base map is showing, but picking a start and destination needs the campus path data.
          </p>
        </div>
      )}
    </div>
  );
}
