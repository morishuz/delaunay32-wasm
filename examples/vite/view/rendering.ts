export const DEMO_STYLE = {
  trianglePalette: ["#ffefc4", "#aee3ff", "#58d5d5", "#6599af", "#4d466e"],
  triangleEdge: "#35566a",
  polygonOutline: "#34464b",
  point: "#163f52",
  pointOpacity: 0.88,
  lineWidth: 0.55,
  svgLineWidth: 0.12,
} as const;

/** Warm counterpart used for the merged shapes in the playground. */
export const INSIDE_STYLE = {
  trianglePalette: ["#ffe3c7", "#ffb38c", "#f27b6a", "#b4566e", "#5d3a5e"],
  triangleEdge: "#6a3546",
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
