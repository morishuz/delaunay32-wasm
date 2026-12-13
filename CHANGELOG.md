# Changelog

## 0.4.0 - 2026-12-13

Built on Delaunay32 0.9.2 (`d94a249`). No API changes.

- Upgrade the pinned Delaunay32 core from 0.9.0 to 0.9.2. Polygon sampling now indexes the boundary edges, so sampling in `sampleAndTriangulate()` no longer slows down with long outlines: at 100,000 points on a 1,800-edge outline, uniform and jittered sampling drop from about 440 ms to about 20 ms. Sampled points are identical for every seed.
- Redesign the demo. The mesh now fills the whole window, and three shapes are available:
  - Logo cut-out (default): the Delaunay32 logo is cut out as holes, with the letter counters meshed as separate island polygons. Drag anywhere to move the logo; every move re-samples and re-triangulates.
  - Rectangle: a plain frame, which shows triangulation speed on its own.
  - Playground: draggable rings merge wherever they overlap. Outside the rings the mesh keeps its coloured fill; inside them it is drawn as black lines on white. Click empty space to add a ring, scroll over a ring to resize it, and double-click a ring to remove it. Overlaps are merged with polygon-clipping, a demo-only development dependency.
- The demo's stats card breaks each run into triangulation, point sampling, merging shapes (playground only), and everything else, with a bar showing the split and the total.
- Reorganise the demo source so the library usage stands alone: `triangulate.ts` holds the only Delaunay32 call, `shapes/` prepares polygons, and `view/` draws them. Save SVG exports the full view.

## 0.3.0 - 2026-12-13

- Upgrade the pinned Delaunay32 core from 0.7.0 to 0.9.0 (`96f2f67`).
- Invalid polygons no longer make `triangulate()` or `sampleAndTriangulate()` throw. They are skipped and reported in the new `polygonErrors` result field, with the error kind, the polygon, ring, and vertex involved, the conflicting vertex, a grid location, and the native description.
- Add the `strictPolygons` input option, which restores throwing. The `invalid-input` error carries every invalid polygon in `Delaunay32Error.polygonErrors`, in both the sync and worker APIs.
- Accept polygons that share corners or walls, lie in each other's holes, have rings touching at a vertex, or list a point several times in a row. Rings with fewer than three indices are now reported by the native validator instead of rejected in JavaScript.
- Include the upstream near n log n validation of rings with many long overlapping edges.
- Export the `PolygonError`, `PolygonErrorKind`, `PolygonVertex`, and `Delaunay32ErrorOptions` types. Fix the exported `version` and `coreVersion` constants, which still reported 0.1.0 and 0.6.2.
- The WebAssembly module grows from about 246 KB to 338 KB (128 KB gzip), mostly from the new polygon validator.
- Rebuild WebAssembly and regenerate the bundled demo.

## 0.2.0 - 2026-09-14

- Upgrade the pinned Delaunay32 core from 0.6.2 to 0.7.0 (`d5c10aa`).
- Include upstream polygon clipping, sampling, and quantization fixes, plus serial sorting, polygon validation, and full-result export optimizations.
- Rebuild WebAssembly and regenerate the bundled demo. The JavaScript API remains unchanged.
- Seeded sparse multi-domain samples can differ from earlier releases; reproducibility is scoped to a native library release.
- Add sync and worker browser regressions for clipping around standalone constraint loops, rejection of overflowing quantization scales, and instance reuse after errors.

Validation: 56 browser tests passed across Chromium, Firefox, and WebKit, with four intentional skips. Package asset checks and clean vanilla ESM and Vite consumer tests passed.
