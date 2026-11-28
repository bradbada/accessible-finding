// Shared AccessPath contracts. Agreed across data, routing, map and UI branches.
// Do not rename fields or add required fields; optional metadata only.
// Units: distances in metres. Coordinates: [latitude, longitude].

export interface GraphNode {
  id: string;
  lat: number;
  lon: number;

  // Optional metadata (data pipeline). Raw OSM tag values; absent = no data.
  barrier?: string;
  kerb?: string;
  wheelchair?: string;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  distance: number;

  geometry: [number, number][];

  stairs: boolean;
  slopeFactor: number | null;
  surface: string | null;
  wheelchair: string | null;

  blocked: boolean;
  slopeSource: string | null;

  // Optional metadata (data pipeline). Raw OSM values; absent = no data.
  wayId?: number;
  highway?: string;
  name?: string;
  incline?: string;
  stepCount?: number;
  handrail?: string;
  blockedReason?: string;
  /** UBC steep-route indicator provenance ("ubc-steep-routes:OBJECTID=…"). Not a slope factor, not stairs. */
  steepSource?: string;
}

export interface CampusGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface RoutingPreferences {
  avoidStairs: boolean;
  preferPaved: boolean;
  slopeSensitivity: number;
  maxDetourPercent: number;
  penalizeUnknown: boolean;
}

export interface RouteResult {
  nodeIds: string[];
  edgeIds: string[];
  coordinates: [number, number][];

  distance: number;
  weightedCost: number;

  stairsCount: number;
  steepDistance: number;
  unknownSlopeDistance: number;
  pavedDistance: number;

  maxKnownSlopeFactor: number | null;
}

export interface RoutingResult {
  shortest: RouteResult | null;
  recommended: RouteResult | null;
  alternatives: RouteResult[];
}
