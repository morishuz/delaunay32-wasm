# Vite demo

This is the readable source for the interactive Delaunay32 demo. Only two
files use the library; everything else prepares polygons or draws the result.

## How to use Delaunay32 (start here)

1. [`main.ts`](main.ts) creates the worker:

   ```ts
   const worker = await createDelaunay32Worker();
   ```

2. [`triangulate.ts`](triangulate.ts) is the whole library call. It passes
   boundary points and polygons (an outer ring plus optional holes, as indices
   into the points), asks for a number of sampled points, and gets back
   `points` and `triangles`:

   ```ts
   const result = await worker.sampleAndTriangulate({
     boundaryPoints, // Float64Array [x0, y0, x1, y1, ...]
     polygons,       // [{ outerRing: Uint32Array, holes: [Uint32Array, ...] }]
     sampling: { mode: "jittered-grid", pointCount: 20_000, seed: 1 },
     quantization: { mode: "fixed-scale", originX: 0, originY: 0, scale: 1 },
   });
   // result.points: Int32Array, boundary vertices first, then sampled points
   // result.triangles: Uint32Array, three point indices per triangle
   ```

## Preparing polygons (`shapes/`)

Plain geometry, with no Delaunay32 calls. Each function returns a `Region`
(boundary points and polygons) that `triangulate.ts` accepts.

- [`shapes/scene.ts`](shapes/scene.ts): the plain rectangle and the frame with
  the logo cut out as holes. Long edges are subdivided to match the sample
  spacing.
- [`shapes/playground.ts`](shapes/playground.ts): merges the playground's rings
  and letters with [polygon-clipping](https://github.com/mfogel/polygon-clipping).
  Delaunay32 does not accept overlapping polygons, so overlaps are joined here
  first, giving one region for the merged shape and one for the rest of the
  frame.

## Drawing (`view/`)

- [`view/renderer.ts`](view/renderer.ts): draws one or more meshes and their
  outlines.
- [`view/webgl-mesh.ts`](view/webgl-mesh.ts): the WebGL code that draws 100,000
  points without expanding indexed triangles in JavaScript.
- [`view/svg-export.ts`](view/svg-export.ts): the Save SVG download.
- [`view/rendering.ts`](view/rendering.ts): colours and shared types.

## The page

- [`demo.ts`](demo.ts): controls, dragging, and the timing card. It picks a
  shape, calls `fillRegion()` from `triangulate.ts` once per region, and hands
  the results to the renderer.
- [`file-main.ts`](file-main.ts): used only for the self-contained `file://`
  build.

From the repository root:

```sh
npm run build
npm run example
```

`npm run example:file` regenerates the root `index.html`. Edit this directory,
not that generated file.
