// Builds the demo's regions: plain geometry on an integer grid, with no
// Delaunay32 calls. The result is passed to fillRegion() in ../triangulate.ts.

import type { PolygonDomain } from "delaunay32";
import logoGeometryJson from "./delaunay32_logo.json";
import type { Region } from "../triangulate.js";
import type { ViewBounds } from "../view/rendering.js";

interface RawLogoGeometry {
  points: Array<[number, number]>;
  polygons: Array<{ outer: number[]; holes: number[][] }>;
}

export type Pair = [number, number];
export type Ring = ReadonlyArray<readonly [number, number]>;
/** Outer ring followed by its holes, as used by polygon-clipping. */
export type ShapePolygon = Pair[][];

/** One region to triangulate inside the full-viewport frame. */
export interface Scene extends Region {
  boundaryPointCount: number;
  /** Rings drawn as outlines; the frame edge coincides with the canvas border. */
  outlineRings: Uint32Array[];
  bounds: ViewBounds;
}

export interface SceneLayout {
  /** Frame size in logo units. */
  width: number;
  height: number;
  /** Logo centre in frame coordinates. */
  centerX: number;
  centerY: number;
}

const LOGO_WIDTH_FRACTION = 0.72;
const LOGO_HEIGHT_FRACTION = 0.6;
// Boundary edges are subdivided to a multiple of the sample spacing. Every
// boundary edge adds to the sampler's inside test, so this trades a little
// sliver-ness along the edges for faster sampling at high point counts.
export const FRAME_EDGE_FACTOR = 2;
export const SHAPE_EDGE_FACTOR = 3;

const source = logoGeometryJson as RawLogoGeometry;
const logoBounds = ringBounds(source.points);
export const LOGO_WIDTH = logoBounds.maxX - logoBounds.minX;
export const LOGO_HEIGHT = logoBounds.maxY - logoBounds.minY;

// Glyph outlines run counter-clockwise and their counters (the inside of "D",
// "e", "a", ...) clockwise, centred on the origin.
const GLYPHS = source.polygons.map((polygon) => ({
  outer: polygon.outer.map((index) => centered(source.points[index] as Pair)),
  holes: polygon.holes.map((hole) =>
    hole.map((index) => centered(source.points[index] as Pair)),
  ),
}));
export const GLYPH_COUNT = GLYPHS.length;

/** Frame dimensions that fill a canvas of the given aspect ratio. */
export function frameLayout(aspect: number, previous?: SceneLayout): SceneLayout {
  let width = LOGO_WIDTH / LOGO_WIDTH_FRACTION;
  let height = width / aspect;
  if (height < LOGO_HEIGHT / LOGO_HEIGHT_FRACTION) {
    height = LOGO_HEIGHT / LOGO_HEIGHT_FRACTION;
    width = height * aspect;
  }
  width = Math.round(width);
  height = Math.round(height);
  const layout = { width, height, centerX: width / 2, centerY: height / 2 };
  if (previous !== undefined) {
    layout.centerX = previous.centerX * (width / previous.width);
    layout.centerY = previous.centerY * (height / previous.height);
  }
  return clampLayout(layout);
}

/** Keeps the whole logo inside the frame with a small margin. */
export function clampLayout(layout: SceneLayout): SceneLayout {
  const marginX = Math.max(0, layout.width - LOGO_WIDTH) * 0.06 + LOGO_WIDTH / 2;
  const marginY = Math.max(0, layout.height - LOGO_HEIGHT) * 0.06 + LOGO_HEIGHT / 2;
  return {
    ...layout,
    centerX: clamp(layout.centerX, marginX, layout.width - marginX),
    centerY: clamp(layout.centerY, marginY, layout.height - marginY),
  };
}

/** Average distance between samples when `points` fill the whole frame. */
export function sampleSpacing(layout: SceneLayout, points: number): number {
  return Math.sqrt((layout.width * layout.height) / Math.max(1, points));
}

/**
 * The logo's glyphs centred on the layout centre. `offsets` moves individual
 * glyphs, in frame units, for the playground.
 */
export function logoPolygons(
  layout: SceneLayout,
  offsets?: readonly Pair[],
): ShapePolygon[] {
  return GLYPHS.map((glyph, index) => {
    const [ox, oy] = offsets?.[index] ?? [0, 0];
    const dx = Math.round(layout.centerX + ox);
    const dy = Math.round(layout.centerY + oy);
    const move = (ring: Pair[]): Pair[] => ring.map(([x, y]) => [x + dx, y + dy]);
    return [move(glyph.outer), ...glyph.holes.map(move)];
  });
}

/** Index of the topmost glyph whose outline contains the point, if any. */
export function glyphAt(
  layout: SceneLayout,
  offsets: readonly Pair[],
  x: number,
  y: number,
): number | undefined {
  for (let index = GLYPHS.length - 1; index >= 0; index -= 1) {
    const [ox, oy] = offsets[index] ?? [0, 0];
    const localX = x - layout.centerX - ox;
    const localY = y - layout.centerY - oy;
    if (ringContains((GLYPHS[index] as { outer: Pair[] }).outer, localX, localY)) {
      return index;
    }
  }
  return undefined;
}

/** True when the frame point lies within the logo's bounding box. */
export function logoContains(layout: SceneLayout, x: number, y: number): boolean {
  return (
    Math.abs(x - layout.centerX) <= LOGO_WIDTH / 2 &&
    Math.abs(y - layout.centerY) <= LOGO_HEIGHT / 2
  );
}

export function frameRing(layout: SceneLayout): Pair[] {
  const w = layout.width;
  const h = layout.height;
  return [[0, 0], [w, 0], [w, h], [0, h]];
}

/**
 * Collects integer boundary points for one triangulation call. Rings that
 * share a coordinate share its index, and long edges are subdivided.
 */
export class BoundaryBuilder {
  readonly #coordinates: number[] = [];
  readonly #indexOf = new Map<string, number>();

  /** Adds a ring and returns its indices, or undefined if it collapsed. */
  addRing(ring: Ring, step: number): Uint32Array | undefined {
    const indices: number[] = [];
    for (const [x, y] of densify(ring, step)) {
      const index = this.#index(x, y);
      if (index !== indices[indices.length - 1]) indices.push(index);
    }
    while (indices.length > 1 && indices[0] === indices[indices.length - 1]) {
      indices.pop();
    }
    return indices.length >= 3 ? new Uint32Array(indices) : undefined;
  }

  /** Adds points that belong to no ring, such as splits along the frame. */
  addLoosePoints(ring: Ring, step: number): void {
    for (const [x, y] of densify(ring, step)) this.#index(x, y);
  }

  build(polygons: PolygonDomain[], outlineRings: Uint32Array[], layout: SceneLayout): Scene {
    return {
      boundaryPoints: new Float64Array(this.#coordinates),
      boundaryPointCount: this.#coordinates.length / 2,
      polygons,
      outlineRings,
      bounds: { minX: 0, minY: 0, maxX: layout.width, maxY: layout.height },
    };
  }

  #index(x: number, y: number): number {
    const key = `${x},${y}`;
    let index = this.#indexOf.get(key);
    if (index === undefined) {
      index = this.#coordinates.length / 2;
      this.#indexOf.set(key, index);
      this.#coordinates.push(x, y);
    }
    return index;
  }
}

/**
 * Plain rectangle. Only the corners form the ring, which keeps the sampler's
 * inside test to four edges. Extra points along the sides are not part of any
 * ring; they split the frame edges so the border triangles stay well shaped.
 */
export function buildRectangleScene(layout: SceneLayout, interiorPoints: number): Scene {
  const builder = new BoundaryBuilder();
  const corners = builder.addRing(frameRing(layout), Number.POSITIVE_INFINITY);
  builder.addLoosePoints(frameRing(layout), sampleSpacing(layout, interiorPoints));
  return builder.build(corners === undefined ? [] : [{ outerRing: corners }], [], layout);
}

/**
 * The frame with the logo cut out: each glyph outline is a hole in the frame,
 * and each counter becomes its own small island polygon.
 */
export function buildLogoScene(layout: SceneLayout, interiorPoints: number): Scene {
  const spacing = sampleSpacing(layout, interiorPoints);
  const builder = new BoundaryBuilder();
  const frame = builder.addRing(frameRing(layout), spacing * FRAME_EDGE_FACTOR);
  const outlineRings: Uint32Array[] = [];
  const frameHoles: Uint32Array[] = [];
  const islands: PolygonDomain[] = [];
  for (const [outer, ...counters] of logoPolygons(layout)) {
    // As a hole the glyph outline runs clockwise; as islands the counters
    // run counter-clockwise.
    const hole = builder.addRing((outer as Pair[]).slice().reverse(), spacing * SHAPE_EDGE_FACTOR);
    if (hole !== undefined) {
      frameHoles.push(hole);
      outlineRings.push(hole);
    }
    for (const counter of counters) {
      const island = builder.addRing(counter.slice().reverse(), spacing * SHAPE_EDGE_FACTOR);
      if (island === undefined) continue;
      islands.push({ outerRing: island });
      outlineRings.push(island);
    }
  }
  const polygons = frame === undefined ? [] : [{ outerRing: frame, holes: frameHoles }];
  return builder.build([...polygons, ...islands], outlineRings, layout);
}

export function densify(ring: Ring, spacing: number): Pair[] {
  const output: Pair[] = [];
  for (let index = 0; index < ring.length; index += 1) {
    const [x0, y0] = ring[index] as readonly [number, number];
    const [x1, y1] = ring[(index + 1) % ring.length] as readonly [number, number];
    const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / spacing));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      output.push([Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t)]);
    }
  }
  return output;
}

/** Even-odd point-in-ring test, used only for picking shapes with the mouse. */
export function ringContains(ring: Ring, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i] as readonly [number, number];
    const [xj, yj] = ring[j] as readonly [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function centered([x, y]: Pair): Pair {
  return [
    Math.round(x - logoBounds.minX - LOGO_WIDTH / 2),
    Math.round(y - logoBounds.minY - LOGO_HEIGHT / 2),
  ];
}

function ringBounds(points: readonly Pair[]): ViewBounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

export function clamp(value: number, minimum: number, maximum: number): number {
  if (minimum > maximum) return (minimum + maximum) / 2;
  return Math.min(maximum, Math.max(minimum, value));
}
