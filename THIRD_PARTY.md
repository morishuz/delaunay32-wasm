# Third-party software

The distributed package contains a WebAssembly build of
[Delaunay32](https://github.com/morishuz/delaunay32), licensed under MIT and
pinned at version 0.9.2 (commit `d94a249`). Source builds fetch this exact
revision through CMake FetchContent.

The generated WebAssembly and JavaScript loader are produced with Emscripten
6.0.6. Emscripten's compiler toolchain is not included in the npm package.
The package has no runtime JavaScript dependencies.

The demo page (`index.html` and `examples/vite`) also bundles
[polygon-clipping](https://github.com/mfogel/polygon-clipping) 0.15.7,
licensed under MIT, to merge the playground's rings and letters. It is a
development dependency only and is not part of the npm package.
