import type {
  Delaunay32Worker,
  SampledTriangulationResult,
  SamplingOptions,
} from "delaunay32";
import {
  buildScene,
  clampLayout,
  frameLayout,
  type Scene,
  type SceneLayout,
} from "./scene.js";
import { SceneRenderer } from "./renderer.js";
import type { RenderOptions } from "./rendering.js";
import { createDemoSvg, downloadSvg } from "./svg-export.js";

type SamplingMode = SamplingOptions["mode"];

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
  otherOutput: HTMLElement;
  rateOutput: HTMLElement;
  bars: { triangulation: HTMLElement; sampling: HTMLElement; other: HTMLElement };
}

interface Snapshot {
  scene: Scene;
  result: SampledTriangulationResult;
}

export function startDemo(worker: Delaunay32Worker): void {
  const elements = findDemoElements();
  const renderer = new SceneRenderer(elements.meshCanvas, elements.outlineCanvas);

  let seed = 1;
  let layout = frameLayout(stageAspect(elements.stage));
  let latest: Snapshot | undefined;
  let rerunRequested = false;
  let running = false;
  let scheduledFrame: number | undefined;
  let drag: { pointerId: number; x: number; y: number; layout: SceneLayout } | undefined;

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

  // Dragging moves the logo holes through the frame; every move is a fresh
  // sample-and-triangulate call, coalesced to at most one per animation frame.
  elements.stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !logoSelected()) return;
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, layout };
    elements.stage.setPointerCapture(event.pointerId);
    elements.stage.classList.add("dragging");
  });
  elements.stage.addEventListener("pointermove", (event) => {
    if (drag === undefined || event.pointerId !== drag.pointerId) return;
    const unitsPerPixel = layout.width / Math.max(1, elements.stage.clientWidth);
    layout = clampLayout({
      ...layout,
      centerX: drag.layout.centerX + (event.clientX - drag.x) * unitsPerPixel,
      centerY: drag.layout.centerY - (event.clientY - drag.y) * unitsPerPixel,
    });
    requestTriangulation();
  });
  const endDrag = (event: PointerEvent): void => {
    if (drag === undefined || event.pointerId !== drag.pointerId) return;
    drag = undefined;
    elements.stage.classList.remove("dragging");
  };
  elements.stage.addEventListener("pointerup", endDrag);
  elements.stage.addEventListener("pointercancel", endDrag);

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
      const scene = buildScene(layout, pointCount, logoSelected());
      const result = await worker.sampleAndTriangulate({
        boundaryPoints: scene.boundaryPoints,
        polygons: scene.polygons,
        sampling: samplingOptions(
          selectedSamplingMode(elements.samplingInputs),
          pointCount,
          seed,
        ),
        // The scene is built on an integer grid, so scale 1 preserves its
        // boundary exactly while generated samples are quantized to the same grid.
        quantization: {
          mode: "fixed-scale",
          originX: 0,
          originY: 0,
          scale: 1,
        },
      });
      const elapsed = performance.now() - start;

      latest = { scene, result };
      redraw();
      showTimings(result, elapsed);
    } catch (error) {
      console.error(error);
    }
  }

  // The worker reports how long sampling and triangulation took inside
  // WebAssembly; everything else (building the boundary, rounding points to
  // the integer grid, and copying data to the worker and back) is the rest of
  // the measured round trip.
  function showTimings(result: SampledTriangulationResult, total: number): void {
    const report = result.pipelineReport;
    const triangulation = report.triangulationMilliseconds;
    const sampling = report.samplingMilliseconds;
    const other = Math.max(0, total - triangulation - sampling);
    elements.faceOutput.textContent = formatInteger(result.triangles.length / 3);
    elements.coreOutput.textContent = formatDuration(triangulation);
    elements.samplingOutput.textContent = formatDuration(sampling);
    elements.otherOutput.textContent = formatDuration(other);
    elements.durationOutput.textContent = formatDuration(total);
    elements.rateOutput.textContent = formatRate(result.points.length / 2, triangulation);
    const sum = Math.max(1e-9, triangulation + sampling + other);
    elements.bars.triangulation.style.width = `${(triangulation / sum) * 100}%`;
    elements.bars.sampling.style.width = `${(sampling / sum) * 100}%`;
    elements.bars.other.style.width = `${(other / sum) * 100}%`;
  }

  function redraw(): void {
    if (latest === undefined) return;
    renderer.draw(
      latest.scene,
      latest.result.points,
      latest.result.triangles,
      currentRenderOptions(elements.displayInputs),
    );
  }

  function saveSvg(): void {
    if (latest === undefined) return;
    downloadSvg(
      createDemoSvg({
        points: latest.result.points,
        triangles: latest.result.triangles,
        bounds: latest.scene.bounds,
        boundaryPointCount: latest.scene.boundaryPointCount,
        rings: latest.scene.logoRings,
        options: currentRenderOptions(elements.displayInputs),
      }),
    );
  }

  function logoSelected(): boolean {
    return elements.shapeInputs.some((input) => input.checked && input.value === "logo");
  }

  // The plain rectangle has four boundary edges, so the timings show the
  // triangulator itself. The logo adds about 1,100 edges that every sampled
  // candidate is tested against, and makes the stage draggable.
  function updateShapeUi(): void {
    const logo = logoSelected();
    elements.stage.classList.toggle("draggable", logo);
    elements.hintOutput.textContent = logo
      ? "drag to move the logo"
      : "single-core worker";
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
    otherOutput: element("other"),
    rateOutput: element("rate"),
    bars: {
      triangulation: element("bar-triangulation"),
      sampling: element("bar-sampling"),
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
