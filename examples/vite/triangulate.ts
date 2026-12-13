// The Delaunay32 part of the demo. Everything else in this example prepares
// polygons (shapes/) or draws results (view/); this file is the whole library
// call, so start here to see how to use the package.

import type {
  Delaunay32Worker,
  PolygonDomain,
  SampledTriangulationResult,
  SamplingOptions,
} from "delaunay32";

/** A region to fill with triangles: boundary points and the polygons on them. */
export interface Region {
  /** Flat [x0, y0, x1, y1, ...] coordinates of every boundary vertex. */
  boundaryPoints: Float64Array;
  /**
   * Each polygon is an outer ring plus optional holes, given as indices into
   * `boundaryPoints`. Several polygons can be triangulated in one call.
   */
  polygons: PolygonDomain[];
}

export type SamplingMode = SamplingOptions["mode"];

/**
 * Scatters `pointCount` points inside the region and triangulates them
 * together with the boundary, in the worker so the page stays responsive.
 *
 * The result holds:
 * - `points`: the boundary vertices first, then the sampled points, as
 *   integer [x, y] pairs;
 * - `triangles`: three point indices per triangle, clipped to the polygons;
 * - `pipelineReport`: how long sampling and triangulation took;
 * - `polygonErrors`: any polygon that was invalid and skipped.
 */
export function fillRegion(
  worker: Delaunay32Worker,
  region: Region,
  mode: SamplingMode,
  pointCount: number,
  seed: number,
): Promise<SampledTriangulationResult> {
  return worker.sampleAndTriangulate({
    boundaryPoints: region.boundaryPoints,
    polygons: region.polygons,
    sampling: samplingOptions(mode, pointCount, seed),
    // The demo builds its boundaries on an integer grid, so scale 1 keeps them
    // exact and rounds the sampled points onto the same grid.
    quantization: { mode: "fixed-scale", originX: 0, originY: 0, scale: 1 },
  });
}

function samplingOptions(
  mode: SamplingMode,
  pointCount: number,
  seed: number,
): SamplingOptions {
  if (mode === "uniform") return { mode, pointCount, seed };
  if (mode === "blue-noise") {
    return { mode, pointCount, seed, candidatesPerPoint: 16 };
  }
  return { mode, pointCount, seed, jitter: 0.75 };
}
