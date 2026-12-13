export type PointArray = Int32Array | Float32Array | Float64Array;
export type FloatingPointArray = Float32Array | Float64Array;

export type CollisionPolicy = "allow" | "reject";

interface QuantizationOptionsCommon {
  maxCoordinateError?: number;
  collisionPolicy?: CollisionPolicy;
}

export interface AutomaticQuantizationOptions
  extends QuantizationOptionsCommon {
  mode?: "automatic";
}

export interface GridStepQuantizationOptions
  extends QuantizationOptionsCommon {
  mode: "grid-step";
  gridStep: number;
}

export interface FixedScaleQuantizationOptions
  extends QuantizationOptionsCommon {
  mode: "fixed-scale";
  originX: number;
  originY: number;
  scale: number;
}

export type QuantizationOptions =
  | AutomaticQuantizationOptions
  | GridStepQuantizationOptions
  | FixedScaleQuantizationOptions;

export interface PolygonDomain {
  outerRing: Uint32Array;
  holes?: readonly Uint32Array[];
}

export interface TriangulationInput {
  points: PointArray;
  constraints?: Uint32Array;
  polygons?: readonly PolygonDomain[];
  /**
   * Throw an `invalid-input` error listing every invalid polygon instead of
   * skipping those polygons and reporting them in `polygonErrors`.
   */
  strictPolygons?: boolean;
  resultDetail?: "triangles" | "full";
  quantization?: QuantizationOptions;
}

export type PolygonErrorKind =
  /** A ring index is outside the point array. */
  | "index-out-of-range"
  /** A ring has fewer than three distinct vertices. */
  | "too-few-vertices"
  /** A ring returns to a coordinate it left. */
  | "repeated-vertex"
  /** Consecutive ring edges double back. */
  | "overlapping-edges"
  /** A ring crosses or touches itself. */
  | "self-intersection"
  /** Rings cross, share a segment, or touch from the wrong side. */
  | "rings-intersect"
  /** Ring contacts cut the interior into parts. */
  | "disconnected-interior"
  | "hole-outside-outer-ring"
  | "nested-holes"
  /** Interiors overlap an earlier polygon. */
  | "polygons-overlap"
  /** The polygon spans more than the supported coordinate range. */
  | "coordinate-range";

/** A vertex, or the edge starting there, as listed in the polygon input. */
export interface PolygonVertex {
  polygon: number;
  /** 0 is the outer ring; `holes[h]` is ring `h + 1`. */
  ring: number;
  /** Position within the ring, not a point index. */
  vertex: number;
}

/** The first defect found in one invalid polygon. */
export interface PolygonError {
  kind: PolygonErrorKind;
  at: PolygonVertex;
  /** The other side of the conflict; equals `at` when there is none. */
  other: PolygonVertex;
  /**
   * Where the defect is, in the integer triangulation grid: exact at a listed
   * vertex, rounded where two edges cross. Absent if no valid point is
   * involved. For float input, map back with `origin + coordinate / scale`
   * from the quantization report.
   */
  location?: { x: number; y: number };
  /** Human-readable description from the native library. */
  message: string;
}

interface SamplingOptionsCommon {
  pointCount: number;
  seed?: number;
}

export interface UniformSamplingOptions extends SamplingOptionsCommon {
  mode: "uniform";
  attemptsPerPoint?: number;
}

export interface BlueNoiseSamplingOptions extends SamplingOptionsCommon {
  mode: "blue-noise";
  candidatesPerPoint?: number;
  attemptsPerCandidate?: number;
}

export interface JitteredGridSamplingOptions extends SamplingOptionsCommon {
  mode: "jittered-grid";
  jitter?: number;
  attemptsPerPoint?: number;
}

export type SamplingOptions =
  | UniformSamplingOptions
  | BlueNoiseSamplingOptions
  | JitteredGridSamplingOptions;

export interface SampledTriangulationInput {
  boundaryPoints: FloatingPointArray;
  polygons: readonly PolygonDomain[];
  sampling: SamplingOptions;
  /** See `TriangulationInput.strictPolygons`. */
  strictPolygons?: boolean;
  resultDetail?: "triangles" | "full";
  quantization?: QuantizationOptions;
}

export interface TriangulationReport {
  predicateWidth: "int64" | "int128";
  actualThreadCount: number;
  inputPoints: number;
  uniquePoints: number;
  collapsedPoints: number;
}

export interface QuantizationReport {
  originX: number;
  originY: number;
  scale: number;
  gridStep: number;
  maxCoordinateError: number;
  uniquePoints: number;
  collapsedPoints: number;
}

export interface SamplingPipelineReport {
  boundaryPoints: number;
  generatedPoints: number;
  samplingMilliseconds: number;
  quantizationMilliseconds: number;
  triangulationMilliseconds: number;
}

export interface TriangleOnlyResult {
  detail: "triangles";
  triangles: Uint32Array;
  report: TriangulationReport;
  quantizationReport?: QuantizationReport;
  /**
   * One entry per skipped polygon, in input order. Points listed only by
   * skipped polygons are left out of the mesh and hull.
   */
  polygonErrors: PolygonError[];
}

export interface FullTriangulationResult {
  detail: "full";
  triangles: Uint32Array;
  halfedges: Int32Array;
  hull: Uint32Array;
  representatives: Uint32Array;
  report: TriangulationReport;
  quantizationReport?: QuantizationReport;
  /** See `TriangleOnlyResult.polygonErrors`. */
  polygonErrors: PolygonError[];
}

export type TriangulationResult =
  | TriangleOnlyResult
  | FullTriangulationResult;

interface SampledResultExtension {
  points: Int32Array;
  quantizationReport: QuantizationReport;
  pipelineReport: SamplingPipelineReport;
}

export type SampledTriangleOnlyResult = TriangleOnlyResult &
  SampledResultExtension;
export type SampledFullTriangulationResult = FullTriangulationResult &
  SampledResultExtension;
export type SampledTriangulationResult =
  | SampledTriangleOnlyResult
  | SampledFullTriangulationResult;

export interface QuantizationResult {
  points: Int32Array;
  report: QuantizationReport;
}

export interface CreateDelaunay32Options {
  wasmUrl?: string | URL;
}

export interface CreateDelaunay32WorkerOptions extends CreateDelaunay32Options {
  workerUrl?: string | URL;
}

export interface WorkerOperationOptions {
  /** Transfer and detach every input ArrayBuffer instead of cloning it. */
  transferInput?: boolean;
}
