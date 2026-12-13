import type { PolygonDomain } from "delaunay32";
import logoGeometryJson from "./delaunay32_logo.json";
import type { ViewBounds } from "./rendering.js";

interface RawLogoGeometry {
  points: Array<[number, number]>;
  polygons: Array<{ outer: number[]; holes: number[][] }>;
}

type Ring = ReadonlyArray<readonly [number, number]>;

/** One triangulation request: a full-viewport frame, optionally with the logo cut out. */
export interface Scene {
  boundaryPoints: Float64Array;
  boundaryPointCount: number;
  polygons: PolygonDomain[];
  /** Logo rings only; the frame edge coincides with the canvas border. */
  logoRings: Uint32Array[];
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
const FRAME_EDGE_FACTOR = 2;
const LOGO_EDGE_FACTOR = 3;

const source = logoGeometryJson as RawLogoGeometry;
const logoBounds = ringBounds(source.points);
const LOGO_WIDTH = logoBounds.maxX - logoBounds.minX;
const LOGO_HEIGHT = logoBounds.maxY - logoBounds.minY;

// Each glyph outline becomes a hole in the frame, and each counter (the inside
// of "D", "e", "a", ...) becomes its own small island polygon.
const GLYPHS = source.polygons.map((polygon) => ({
  outer: polygon.outer.map((index) => centered(source.points[index] as [number, number])),
  holes: polygon.holes.map((hole) =>
    hole.map((index) => centered(source.points[index] as [number, number])),
  ),
}));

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

/**
 * Builds the boundary for a given interior point count. Long boundary edges
 * are subdivided to roughly the sample spacing so the mesh stays even right up
 * to the frame and the letter outlines.
 */
export function buildScene(
  layout: SceneLayout,
  interiorPoints: number,
  withLogo = true,
): Scene {
  const spacing = Math.sqrt((layout.width * layout.height) / Math.max(1, interiorPoints));
  const offsetX = Math.round(layout.centerX);
  const offsetY = Math.round(layout.centerY);
  const coordinates: number[] = [];
  const indexOf = new Map<string, number>();

  const addRing = (ring: Ring, step: number): Uint32Array => {
    const indices: number[] = [];
    const dense = densify(ring, step);
    for (const [x, y] of dense) {
      const key = `${x},${y}`;
      let index = indexOf.get(key);
      if (index !== undefined && index === indices[indices.length - 1]) continue;
      if (index === undefined) {
        index = coordinates.length / 2;
        indexOf.set(key, index);
        coordinates.push(x, y);
      }
      indices.push(index);
    }
    if (indices.length > 1 && indices[0] === indices[indices.length - 1]) indices.pop();
    return new Uint32Array(indices);
  };

  const translate = (ring: Ring): Ring =>
    ring.map(([x, y]) => [x + offsetX, y + offsetY] as const);

  const w = layout.width;
  const h = layout.height;
  const bounds = { minX: 0, minY: 0, maxX: w, maxY: h };
  if (!withLogo) {
    // Only the corners form the ring, which keeps the sampler's inside test
    // to four edges. Extra points along the sides are not part of any ring;
    // they split the frame edges so the border triangles stay well shaped.
    const corners = addRing([[0, 0], [w, 0], [w, h], [0, h]], Number.POSITIVE_INFINITY);
    for (const [x, y] of densify([[0, 0], [w, 0], [w, h], [0, h]], spacing)) {
      if (!indexOf.has(`${x},${y}`)) coordinates.push(x, y);
    }
    return {
      boundaryPoints: new Float64Array(coordinates),
      boundaryPointCount: coordinates.length / 2,
      polygons: [{ outerRing: corners }],
      logoRings: [],
      bounds,
    };
  }
  const frame = addRing([[0, 0], [w, 0], [w, h], [0, h]], spacing * FRAME_EDGE_FACTOR);

  const logoRings: Uint32Array[] = [];
  const frameHoles: Uint32Array[] = [];
  const islands: PolygonDomain[] = [];
  for (const glyph of GLYPHS) {
    // Glyph outlines are counter-clockwise; as holes they run clockwise.
    const hole = addRing(translate(glyph.outer).slice().reverse(), spacing * LOGO_EDGE_FACTOR);
    frameHoles.push(hole);
    logoRings.push(hole);
    for (const counter of glyph.holes) {
      const island = addRing(translate(counter).slice().reverse(), spacing * LOGO_EDGE_FACTOR);
      islands.push({ outerRing: island });
      logoRings.push(island);
    }
  }

  return {
    boundaryPoints: new Float64Array(coordinates),
    boundaryPointCount: coordinates.length / 2,
    polygons: [{ outerRing: frame, holes: frameHoles }, ...islands],
    logoRings,
    bounds: { minX: 0, minY: 0, maxX: w, maxY: h },
  };
}

function densify(ring: Ring, spacing: number): Array<[number, number]> {
  const output: Array<[number, number]> = [];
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

function centered([x, y]: [number, number]): [number, number] {
  return [
    Math.round(x - logoBounds.minX - LOGO_WIDTH / 2),
    Math.round(y - logoBounds.minY - LOGO_HEIGHT / 2),
  ];
}

function ringBounds(points: readonly [number, number][]): ViewBounds {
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

function clamp(value: number, minimum: number, maximum: number): number {
  if (minimum > maximum) return (minimum + maximum) / 2;
  return Math.min(maximum, Math.max(minimum, value));
}
