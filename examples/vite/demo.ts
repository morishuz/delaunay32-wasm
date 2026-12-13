import type {
  Delaunay32Worker,
  SampledTriangulationResult,
  SamplingOptions,
} from "delaunay32";
import {
  MAX_RING_RADIUS,
  MIN_RING_RADIUS,
  buildPlaygroundScenes,
  initialPlayground,
  playgroundTarget,
  type PlaygroundTarget,
  type RingShape,
} from "./playground.js";
import { SceneRenderer, type OutlineLayer } from "./renderer.js";
import {
  DEMO_STYLE,
  INSIDE_STYLE,
  type MeshLayer,
  type MeshPalette,
  type RenderOptions,
  type ViewBounds,
} from "./rendering.js";
import {
  buildLogoScene,
  buildRectangleScene,
  clamp,
  clampLayout,
  frameLayout,
  type Pair,
  type Scene,
  type SceneLayout,
} from "./scene.js";
import { createDemoSvg, downloadSvg } from "./svg-export.js";

type SamplingMode = SamplingOptions["mode"];
type ShapeMode = "rectangle" | "logo" | "playground";

interface DisplayInputs {
  fill: HTMLInputElement;
  triangleEdges: HTMLInputElement;
  nodes: HTMLInputElement;
  polygonNodes: HTMLInputElement;
  polygonOutline: HTMLInputElement;
}

interface DemoElements {
  stage: HTMLElement;
  meshCanvas: HTMLCanvasElement;
  outlineCanvas: HTMLCanvasElement;
  pointInput: HTMLInputElement;
  pointCountOutput: HTMLOutputElement;
  samplingInputs: HTMLInputElement[];
  shapeInputs: HTMLInputElement[];
  hintOutput: HTMLElement;
  displayInputs: DisplayInputs;
  resampleButton: HTMLButtonElement;
  saveButton: HTMLButtonElement;
  faceOutput: HTMLElement;
  durationOutput: HTMLElement;
  coreOutput: HTMLElement;
  samplingOutput: HTMLElement;
  mergeOutput: HTMLElement;
  mergeRow: HTMLElement;
  otherOutput: HTMLElement;
  rateOutput: HTMLElement;
  bars: {
    triangulation: HTMLElement;
    sampling: HTMLElement;
    merge: HTMLElement;
    other: HTMLElement;
  };
}

/** One worker call: a boundary, its share of the points, and its colours. */
interface Job {
  scene: Scene;
  pointCount: number;
  palette: MeshPalette;
}

interface Snapshot {
  bounds: ViewBounds;
  layers: MeshLayer[];
  outlines: OutlineLayer[];
}

type DragTarget =
  | { kind: "logo"; layout: SceneLayout }
  | { kind: "ring"; index: number; start: RingShape }
  | { kind: "glyph"; index: number; start: Pair }
  | { kind: "empty" };

interface Drag {
  pointerId: number;
  x: number;
  y: number;
  moved: boolean;
  target: DragTarget;
}

const NEW_RING: Omit<RingShape, "x" | "y"> = { radius: 0.07, thickness: 0.45 };

export function startDemo(worker: Delaunay32Worker): void {
  const elements = findDemoElements();
  const renderer = new SceneRenderer(elements.meshCanvas, elements.outlineCanvas);

  let seed = 1;
  let layout = frameLayout(stageAspect(elements.stage));
  const playground = initialPlayground();
  let latest: Snapshot | undefined;
  let rerunRequested = false;
  let running = false;
  let scheduledFrame: number | undefined;
  let drag: Drag | undefined;
  let lastRingAdded = 0;

  elements.pointInput.addEventListener("input", () => {
    elements.pointCountOutput.textContent = formatInteger(
      Number(elements.pointInput.value),
    );
    requestTriangulation();
  });
  for (const input of elements.samplingInputs) {
    input.addEventListener("change", requestTriangulation);
  }
  for (const input of elements.shapeInputs) {
    input.addEventListener("change", () => {
      updateShapeUi();
      requestTriangulation();
    });
  }
  updateShapeUi();
  for (const input of Object.values(elements.displayInputs)) {
    input.addEventListener("change", redraw);
  }
  elements.resampleButton.addEventListener("click", () => {
    seed += 1;
    requestTriangulation();
  });
  elements.saveButton.addEventListener("click", saveSvg);

  // Dragging moves shapes through the frame; every move is a fresh
  // sample-and-triangulate call, coalesced to at most one per animation frame.
  elements.stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const target = dragTargetAt(event);
    if (target === undefined) return;
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false, target };
    elements.stage.setPointerCapture(event.pointerId);
    if (target.kind !== "empty") elements.stage.classList.add("dragging");
  });
  elements.stage.addEventListener("pointermove", (event) => {
    if (drag === undefined || event.pointerId !== drag.pointerId) {
      updateHoverCursor(event);
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 3) drag.moved = true;
    const unitsPerPixel = layout.width / Math.max(1, elements.stage.clientWidth);
    const target = drag.target;
    if (target.kind === "logo") {
      layout = clampLayout({
        ...layout,
        centerX: target.layout.centerX + dx * unitsPerPixel,
        centerY: target.layout.centerY - dy * unitsPerPixel,
      });
    } else if (target.kind === "ring") {
      const ring = playground.rings[target.index];
      if (ring === undefined) return;
      ring.x = clamp(target.start.x + (dx * unitsPerPixel) / layout.width, 0, 1);
      ring.y = clamp(target.start.y - (dy * unitsPerPixel) / layout.height, 0, 1);
    } else if (target.kind === "glyph") {
      playground.glyphOffsets[target.index] = [
        target.start[0] + (dx * unitsPerPixel) / layout.width,
        target.start[1] - (dy * unitsPerPixel) / layout.width,
      ];
    } else {
      return;
    }
    requestTriangulation();
  });
  const endDrag = (event: PointerEvent): void => {
    if (drag === undefined || event.pointerId !== drag.pointerId) return;
    const finished = drag;
    drag = undefined;
    elements.stage.classList.remove("dragging");
    // A click on empty space adds a ring. The time check stops the two
    // clicks of a double-click from adding two.
    if (
      event.type === "pointerup" &&
      finished.target.kind === "empty" &&
      !finished.moved &&
      performance.now() - lastRingAdded > 400
    ) {
      const [x, y] = framePoint(event);
      playground.rings.push({ x: x / layout.width, y: y / layout.height, ...NEW_RING });
      lastRingAdded = performance.now();
      requestTriangulation();
    }
  };
  elements.stage.addEventListener("pointerup", endDrag);
  elements.stage.addEventListener("pointercancel", endDrag);
  elements.stage.addEventListener("dblclick", (event) => {
    const target = playgroundTargetAt(event);
    if (target?.kind !== "ring") return;
    playground.rings.splice(target.index, 1);
    requestTriangulation();
  });
  elements.stage.addEventListener(
    "wheel",
    (event) => {
      const target = playgroundTargetAt(event);
      if (target?.kind !== "ring") return;
      event.preventDefault();
      const ring = playground.rings[target.index] as RingShape;
      ring.radius = clamp(
        ring.radius * Math.exp(-event.deltaY * 0.0015),
        MIN_RING_RADIUS,
        MAX_RING_RADIUS,
      );
      requestTriangulation();
    },
    { passive: false },
  );

  const resizeObserver = new ResizeObserver(() => {
    const next = frameLayout(stageAspect(elements.stage), layout);
    if (next.width !== layout.width || next.height !== layout.height) {
      layout = next;
      requestTriangulation();
    } else if (latest !== undefined) {
      requestAnimationFrame(redraw);
    }
  });
  resizeObserver.observe(elements.stage);
  window.addEventListener(
    "beforeunload",
    () => {
      resizeObserver.disconnect();
      worker.terminate();
    },
    { once: true },
  );

  requestTriangulation();

  // Slider and drag events can arrive faster than a worker call completes. One
  // animation frame coalesces bursts, while the loop below guarantees the
  // latest state runs.
  function requestTriangulation(): void {
    rerunRequested = true;
    if (running || scheduledFrame !== undefined) return;

    scheduledFrame = requestAnimationFrame(() => {
      scheduledFrame = undefined;
      void runRequestedTriangulations();
    });
  }

  async function runRequestedTriangulations(): Promise<void> {
    if (running) return;
    running = true;
    setBusy(true);

    try {
      do {
        rerunRequested = false;
        await triangulate();
      } while (rerunRequested);
    } finally {
      running = false;
      setBusy(false);
    }
  }

  async function triangulate(): Promise<void> {
    try {
      const pointCount = Number(elements.pointInput.value);
      const start = performance.now();
      const { jobs, mergeMilliseconds } = buildJobs(pointCount);
      const layers: MeshLayer[] = [];
      const outlines: OutlineLayer[] = [];
      const results: SampledTriangulationResult[] = [];
      for (const job of jobs) {
        if (job.scene.polygons.length === 0) continue;
        const result = await worker.sampleAndTriangulate({
          boundaryPoints: job.scene.boundaryPoints,
          polygons: job.scene.polygons,
          sampling: samplingOptions(
            selectedSamplingMode(elements.samplingInputs),
            job.pointCount,
            seed,
          ),
          // Scenes are built on an integer grid, so scale 1 preserves their
          // boundaries exactly while samples are quantized to the same grid.
          quantization: {
            mode: "fixed-scale",
            originX: 0,
            originY: 0,
            scale: 1,
          },
        });
        results.push(result);
        layers.push({
          points: result.points,
          triangles: result.triangles,
          boundaryPointCount: job.scene.boundaryPointCount,
          palette: job.palette,
        });
        outlines.push({ points: result.points, rings: job.scene.outlineRings });
      }
      const elapsed = performance.now() - start;

      latest = { bounds: jobs[0]!.scene.bounds, layers, outlines };
      redraw();
      showTimings(results, mergeMilliseconds, elapsed);
    } catch (error) {
      console.error(error);
    }
  }

  function buildJobs(pointCount: number): { jobs: Job[]; mergeMilliseconds: number } {
    const mode = selectedShape();
    if (mode === "rectangle") {
      const scene = buildRectangleScene(layout, pointCount);
      return { jobs: [{ scene, pointCount, palette: DEMO_STYLE }], mergeMilliseconds: 0 };
    }
    if (mode === "logo") {
      const scene = buildLogoScene(layout, pointCount);
      return { jobs: [{ scene, pointCount, palette: DEMO_STYLE }], mergeMilliseconds: 0 };
    }
    const scenes = buildPlaygroundScenes(playgroundLayout(), playground, pointCount);
    return {
      jobs: [
        { scene: scenes.outside, pointCount: scenes.outsidePoints, palette: DEMO_STYLE },
        { scene: scenes.inside, pointCount: scenes.insidePoints, palette: INSIDE_STYLE },
      ],
      mergeMilliseconds: scenes.mergeMilliseconds,
    };
  }

  // The worker reports how long sampling and triangulation took inside
  // WebAssembly. Merging is the JavaScript polygon union in the playground.
  // Everything else (building the boundary, rounding points to the integer
  // grid, and copying data to the worker and back) is the rest of the
  // measured round trip.
  function showTimings(
    results: readonly SampledTriangulationResult[],
    merge: number,
    total: number,
  ): void {
    let triangulation = 0;
    let sampling = 0;
    let triangles = 0;
    let points = 0;
    let skipped = 0;
    for (const result of results) {
      triangulation += result.pipelineReport.triangulationMilliseconds;
      sampling += result.pipelineReport.samplingMilliseconds;
      triangles += result.triangles.length / 3;
      points += result.points.length / 2;
      skipped += result.polygonErrors.length;
    }
    const other = Math.max(0, total - triangulation - sampling - merge);
    elements.faceOutput.textContent = formatInteger(triangles);
    elements.coreOutput.textContent = formatDuration(triangulation);
    elements.samplingOutput.textContent = formatDuration(sampling);
    elements.mergeOutput.textContent = formatDuration(merge);
    elements.otherOutput.textContent = formatDuration(other);
    elements.durationOutput.textContent = formatDuration(total);
    elements.rateOutput.textContent = formatRate(points, triangulation);
    const sum = Math.max(1e-9, triangulation + sampling + merge + other);
    elements.bars.triangulation.style.width = `${(triangulation / sum) * 100}%`;
    elements.bars.sampling.style.width = `${(sampling / sum) * 100}%`;
    elements.bars.merge.style.width = `${(merge / sum) * 100}%`;
    elements.bars.other.style.width = `${(other / sum) * 100}%`;
    updateShapeUi(skipped);
  }

  function redraw(): void {
    if (latest === undefined) return;
    renderer.draw(
      latest.bounds,
      latest.layers,
      latest.outlines,
      currentRenderOptions(elements.displayInputs),
    );
  }

  function saveSvg(): void {
    if (latest === undefined) return;
    downloadSvg(
      createDemoSvg({
        bounds: latest.bounds,
        layers: latest.layers,
        outlines: latest.outlines,
        options: currentRenderOptions(elements.displayInputs),
      }),
    );
  }

  function selectedShape(): ShapeMode {
    const value = elements.shapeInputs.find((input) => input.checked)?.value;
    return value === "logo" || value === "playground" ? value : "rectangle";
  }

  /** The playground keeps the logo centred; its glyphs move individually. */
  function playgroundLayout(): SceneLayout {
    return { ...layout, centerX: layout.width / 2, centerY: layout.height / 2 };
  }

  function framePoint(event: MouseEvent): Pair {
    const rect = elements.stage.getBoundingClientRect();
    return [
      ((event.clientX - rect.left) / Math.max(1, rect.width)) * layout.width,
      (1 - (event.clientY - rect.top) / Math.max(1, rect.height)) * layout.height,
    ];
  }

  function playgroundTargetAt(event: MouseEvent): PlaygroundTarget | undefined {
    if (selectedShape() !== "playground") return undefined;
    const [x, y] = framePoint(event);
    return playgroundTarget(playgroundLayout(), playground, x, y);
  }

  function dragTargetAt(event: MouseEvent): DragTarget | undefined {
    const mode = selectedShape();
    if (mode === "logo") return { kind: "logo", layout };
    if (mode !== "playground") return undefined;
    const target = playgroundTargetAt(event);
    if (target === undefined) return { kind: "empty" };
    if (target.kind === "ring") {
      return { kind: "ring", index: target.index, start: { ...playground.rings[target.index]! } };
    }
    const offset = playground.glyphOffsets[target.index] ?? [0, 0];
    return { kind: "glyph", index: target.index, start: [offset[0], offset[1]] };
  }

  function updateHoverCursor(event: PointerEvent): void {
    if (selectedShape() !== "playground") return;
    elements.stage.classList.toggle("over-shape", playgroundTargetAt(event) !== undefined);
  }

  // The plain rectangle has four boundary edges, so the timings show the
  // triangulator itself. The logo and playground add outlines whose edges
  // every sampled candidate is tested against.
  function updateShapeUi(skippedPolygons = 0): void {
    const mode = selectedShape();
    elements.stage.classList.toggle("draggable", mode === "logo");
    elements.stage.classList.toggle("playground", mode === "playground");
    if (mode !== "playground") elements.stage.classList.remove("over-shape");
    elements.mergeRow.hidden = mode !== "playground";
    const hints: Record<ShapeMode, string> = {
      rectangle: "single-core worker",
      logo: "drag to move the logo",
      playground: "drag rings and letters · click to add a ring · scroll to resize · double-click to remove",
    };
    const skipped = skippedPolygons > 0
      ? ` · ${skippedPolygons} invalid polygon${skippedPolygons === 1 ? "" : "s"} skipped`
      : "";
    elements.hintOutput.textContent = hints[mode] + skipped;
  }

  function setBusy(busy: boolean): void {
    elements.resampleButton.disabled = busy && drag === undefined;
    elements.saveButton.disabled = busy || latest === undefined;
  }
}

function stageAspect(stage: HTMLElement): number {
  return Math.max(0.2, stage.clientWidth / Math.max(1, stage.clientHeight));
}

function findDemoElements(): DemoElements {
  return {
    stage: element("stage"),
    meshCanvas: element("mesh"),
    outlineCanvas: element("outline"),
    pointInput: element("points"),
    pointCountOutput: element("point-count"),
    samplingInputs: Array.from(
      document.querySelectorAll<HTMLInputElement>('input[name="sampling"]'),
    ),
    shapeInputs: Array.from(
      document.querySelectorAll<HTMLInputElement>('input[name="shape"]'),
    ),
    hintOutput: element("hint"),
    displayInputs: {
      fill: element("fill"),
      triangleEdges: element("triangle-edges"),
      nodes: element("nodes"),
      polygonNodes: element("polygon-nodes"),
      polygonOutline: element("polygon-outline"),
    },
    resampleButton: element("resample"),
    saveButton: element("save-svg"),
    faceOutput: element("faces"),
    durationOutput: element("duration"),
    coreOutput: element("core"),
    samplingOutput: element("sampling"),
    mergeOutput: element("merge"),
    mergeRow: element("merge-row"),
    otherOutput: element("other"),
    rateOutput: element("rate"),
    bars: {
      triangulation: element("bar-triangulation"),
      sampling: element("bar-sampling"),
      merge: element("bar-merge"),
      other: element("bar-other"),
    },
  };
}

function currentRenderOptions(inputs: DisplayInputs): RenderOptions {
  return {
    fill: inputs.fill.checked,
    triangleEdges: inputs.triangleEdges.checked,
    nodes: inputs.nodes.checked,
    polygonNodes: inputs.polygonNodes.checked,
    polygonOutline: inputs.polygonOutline.checked,
  };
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

function selectedSamplingMode(inputs: readonly HTMLInputElement[]): SamplingMode {
  const value = inputs.find((input) => input.checked)?.value;
  if (isSamplingMode(value)) return value;
  return "jittered-grid";
}

function isSamplingMode(value: string | undefined): value is SamplingMode {
  return (
    value === "uniform" ||
    value === "blue-noise" ||
    value === "jittered-grid"
  );
}

function element<T extends HTMLElement>(id: string): T {
  const selected = document.getElementById(id);
  if (selected === null) throw new Error(`Missing #${id}.`);
  return selected as T;
}

function formatInteger(value: number): string {
  return value.toLocaleString("en-US");
}

function formatRate(points: number, milliseconds: number): string {
  if (milliseconds <= 0) return "—";
  const perSecond = (points / milliseconds) * 1_000;
  if (perSecond >= 1e6) return `${(perSecond / 1e6).toFixed(1)}M points/s`;
  return `${Math.round(perSecond / 1e3)}k points/s`;
}

function formatDuration(milliseconds: number): string {
  if (milliseconds < 10) return `${milliseconds.toFixed(1)} ms`;
  return `${Math.round(milliseconds)} ms`;
}
