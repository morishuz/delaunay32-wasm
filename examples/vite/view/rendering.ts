export const DEMO_STYLE = {
  trianglePalette: ["#ffefc4", "#aee3ff", "#58d5d5", "#6599af", "#4d466e"],
  triangleEdge: "#35566a",
  polygonOutline: "#34464b",
  point: "#163f52",
  pointOpacity: 0.88,
  lineWidth: 0.55,
  svgLineWidth: 0.12,
} as const;

/**
 * The playground draws outlines only: white triangles with coloured edges,
 * cool outside the rings and warm inside.
 */
export const PLAYGROUND_OUTSIDE_STYLE = {
  trianglePalette: ["#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff"],
  triangleEdge: "#5a9bb3",
} as const;

export const PLAYGROUND_INSIDE_STYLE = {
  trianglePalette: ["#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff"],
  triangleEdge: "#e8644f",
} as const;

export interface MeshPalette {
  trianglePalette: readonly string[];
  triangleEdge: string;
}

/** One triangulation result drawn with its own colours. */
export interface MeshLayer {
  points: Int32Array;
  triangles: Uint32Array;
  boundaryPointCount: number;
  palette: MeshPalette;
}

export interface ViewBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface RenderOptions {
  fill: boolean;
  triangleEdges: boolean;
  nodes: boolean;
  polygonNodes: boolean;
  polygonOutline: boolean;
}
