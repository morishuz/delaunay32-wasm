import type { PolygonError } from "./types.js";

export type Delaunay32ErrorCode =
  | "invalid-input"
  | "out-of-memory"
  | "disposed"
  | "worker-terminated"
  | "internal";

export interface Delaunay32ErrorOptions extends ErrorOptions {
  polygonErrors?: readonly PolygonError[];
}

export class Delaunay32Error extends Error {
  readonly code: Delaunay32ErrorCode;
  /** Every invalid polygon, set when `strictPolygons` rejected the input. */
  readonly polygonErrors?: readonly PolygonError[];

  constructor(
    code: Delaunay32ErrorCode,
    message: string,
    options?: Delaunay32ErrorOptions,
  ) {
    super(message, options);
    this.name = "Delaunay32Error";
    this.code = code;
    if (options?.polygonErrors !== undefined) {
      this.polygonErrors = options.polygonErrors;
    }
  }
}
