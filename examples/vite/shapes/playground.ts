// The playground's shape logic: rings and letters merged into one outline with
// polygon-clipping. Nothing here calls Delaunay32; it only produces the two
// regions (inside and outside the merged shape) that ../triangulate.ts fills.

import type { PolygonDomain } from "delaunay32";
import polygonClipping from "polygon-clipping";
import {
  BoundaryBuilder,
  GLYPH_COUNT,
  SHAPE_EDGE_FACTOR,
  frameRing,
  glyphAt,
  logoPolygons,
  sampleSpacing,
  type Pair,
  type Scene,
  type SceneLayout,
  type ShapePolygon,
} from "./scene.js";

/**
 * A draggable ring (annulus). Positions are fractions of the frame size and
 * radii fractions of its width, so shapes keep their place when it resizes.
 */
export interface RingShape {
  x: number;
  y: number;
  radius: number;
  /** Ring width as a fraction of the radius; the rest is the hole. */
  thickness: number;
}

export interface PlaygroundState {
  rings: RingShape[];
  /** Per-glyph offsets from the centred logo, as fractions of frame width. */
  glyphOffsets: Pair[];
}

export type PlaygroundTarget =
  | { kind: "ring"; index: number }
  | { kind: "glyph"; index: number };

export interface PlaygroundScenes {
  /** The merged shapes, meshed in the second palette. */
  inside: Scene;
  /** The frame minus the merged shapes, meshed in the main palette. */
  outside: Scene;
  insidePoints: number;
  outsidePoints: number;
  /** Time spent merging the shapes in JavaScript. */
  mergeMilliseconds: number;
}

export const MIN_RING_RADIUS = 0.02;
export const MAX_RING_RADIUS = 0.3;

export function initialPlayground(): PlaygroundState {
  return {
    rings: [
      { x: 0.16, y: 0.28, radius: 0.09, thickness: 0.42 },
      { x: 0.31, y: 0.66, radius: 0.065, thickness: 0.5 },
      { x: 0.52, y: 0.72, radius: 0.105, thickness: 0.36 },
      { x: 0.69, y: 0.27, radius: 0.08, thickness: 0.48 },
      { x: 0.86, y: 0.62, radius: 0.095, thickness: 0.4 },
      { x: 0.44, y: 0.33, radius: 0.05, thickness: 0.55 },
    ],
    glyphOffsets: Array.from({ length: GLYPH_COUNT }, () => [0, 0] as Pair),
  };
}

/** The topmost ring or glyph under a frame point. */
export function playgroundTarget(
  layout: SceneLayout,
  state: PlaygroundState,
  x: number,
  y: number,
): PlaygroundTarget | undefined {
  for (let index = state.rings.length - 1; index >= 0; index -= 1) {
    const ring = state.rings[index] as RingShape;
    const distance = Math.hypot(x - ring.x * layout.width, y - ring.y * layout.height);
    if (distance <= ring.radius * layout.width) return { kind: "ring", index };
  }
  const glyph = glyphAt(layout, glyphOffsetsInUnits(layout, state), x, y);
  return glyph === undefined ? undefined : { kind: "glyph", index: glyph };
}

/**
 * Merges the glyphs and rings into one shape, clips it to the frame, and
 * builds the two triangulation inputs: the shape itself and the frame with
 * the shape cut out. Delaunay32 rejects overlapping polygons, so the union is
 * done here first; the outside is derived from the clipped union so both
 * meshes share exactly the same boundary vertices.
 */
export function buildPlaygroundScenes(
  layout: SceneLayout,
  state: PlaygroundState,
  interiorPoints: number,
): PlaygroundScenes {
  const start = performance.now();
  const shapes: ShapePolygon[] = [
    ...logoPolygons(layout, glyphOffsetsInUnits(layout, state)),
    ...state.rings.map((ring) => ringPolygon(layout, ring)),
  ];
  const frame: ShapePolygon = [frameRing(layout)];
  const [first, ...rest] = shapes;
  const merged = polygonClipping.union(first as ShapePolygon, ...rest);
  const inside = polygonClipping.intersection(merged, frame);
  const outside = polygonClipping.difference(frame, inside);
  const mergeMilliseconds = performance.now() - start;

  const frameArea = layout.width * layout.height;
  const insideArea = multiPolygonArea(inside);
  const insidePoints = Math.max(
    insideArea > 0 ? 1 : 0,
    Math.round((interiorPoints * insideArea) / frameArea),
  );
  const step = sampleSpacing(layout, interiorPoints) * SHAPE_EDGE_FACTOR;
  return {
    inside: buildScene(layout, inside, step, true),
    outside: buildScene(layout, outside, step, false),
    insidePoints,
    outsidePoints: Math.max(1, interiorPoints - insidePoints),
    mergeMilliseconds,
  };
}

function buildScene(
  layout: SceneLayout,
  shape: ShapePolygon[],
  step: number,
  outline: boolean,
): Scene {
  const builder = new BoundaryBuilder();
  const polygons: PolygonDomain[] = [];
  const outlineRings: Uint32Array[] = [];
  for (const [outer, ...holes] of shape) {
    // Outer rings counter-clockwise and holes clockwise, as in the logo data.
    const outerRing = builder.addRing(oriented(outer as Pair[], true), step);
    if (outerRing === undefined) continue;
    const holeRings: Uint32Array[] = [];
    for (const hole of holes) {
      const ring = builder.addRing(oriented(hole, false), step);
      if (ring !== undefined) holeRings.push(ring);
    }
    polygons.push({ outerRing, holes: holeRings });
    if (outline) outlineRings.push(outerRing, ...holeRings);
  }
  return builder.build(polygons, outlineRings, layout);
}

function ringPolygon(layout: SceneLayout, ring: RingShape): ShapePolygon {
  const cx = ring.x * layout.width;
  const cy = ring.y * layout.height;
  const outer = ring.radius * layout.width;
  const inner = outer * (1 - ring.thickness);
  const segments = Math.min(120, Math.max(24, Math.ceil((2 * Math.PI * outer) / (layout.width / 120))));
  const circle = (radius: number, clockwise: boolean): Pair[] =>
    Array.from({ length: segments }, (_, index) => {
      const angle = ((clockwise ? -index : index) / segments) * Math.PI * 2;
      return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
    });
  return [circle(outer, false), circle(inner, true)];
}

function glyphOffsetsInUnits(layout: SceneLayout, state: PlaygroundState): Pair[] {
  return state.glyphOffsets.map(([x, y]) => [x * layout.width, y * layout.width]);
}

/** Drops the closing duplicate, rounds to the integer grid, and orients. */
function oriented(ring: Pair[], counterClockwise: boolean): Pair[] {
  const open = ring.length > 1 &&
    ring[0]![0] === ring[ring.length - 1]![0] &&
    ring[0]![1] === ring[ring.length - 1]![1]
    ? ring.slice(0, -1)
    : ring.slice();
  const rounded = open.map(([x, y]) => [Math.round(x), Math.round(y)] as Pair);
  return (signedArea(rounded) > 0) === counterClockwise ? rounded : rounded.reverse();
}

function signedArea(ring: readonly Pair[]): number {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    area += ring[j]![0] * ring[i]![1] - ring[i]![0] * ring[j]![1];
  }
  return area / 2;
}

function multiPolygonArea(shape: ShapePolygon[]): number {
  let area = 0;
  for (const [outer, ...holes] of shape) {
    area += Math.abs(signedArea(outer as Pair[]));
    for (const hole of holes) area -= Math.abs(signedArea(hole));
  }
  return Math.max(0, area);
}
