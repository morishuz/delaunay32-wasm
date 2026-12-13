# Changelog

## Unreleased

- Upgrade the pinned Delaunay32 core from 0.9.0 to 0.9.2 (`d94a249`). Polygon sampling now indexes the boundary edges, so sampling in `sampleAndTriangulate()` no longer slows down with long outlines. Sampled points are identical for every seed.
- Add a Playground shape to the demo: draggable rings and individually draggable letters merge into one outline, meshed in a warm palette, with the rest of the frame meshed in the usual colours. Click empty space to add a ring, scroll over a ring to resize it, and double-click a ring to remove it. The stats card adds a "merging shapes" line for the JavaScript polygon union (polygon-clipping, a demo-only development dependency).

## Unreleased

- Redesign the demo: the mesh now fills the whole window. The default shape is a plain rectangle, which shows triangulation speed on its own (about 65 ms round trip for 100,000 points). The Logo cut-out shape removes the Delaunay32 logo as holes, with the letter counters meshed as separate island polygons; drag anywhere to move the logo, and every move re-samples and re-triangulates. A stats card breaks each run down into triangulation, point sampling, and everything else, with a bar showing the split and the total. Boundary edges are subdivided to match the sample spacing, and Save SVG exports the full view.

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
