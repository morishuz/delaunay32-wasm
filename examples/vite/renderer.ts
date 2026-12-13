import { DEMO_STYLE, type RenderOptions } from "./rendering.js";
import type { Scene } from "./scene.js";
import { WebGLMeshRenderer } from "./webgl-mesh.js";

/** Combines fast WebGL mesh drawing with a crisp 2D logo outline. */
export class SceneRenderer {
  readonly #meshCanvas: HTMLCanvasElement;
  readonly #outlineCanvas: HTMLCanvasElement;
  readonly #outline: CanvasRenderingContext2D;
  readonly #mesh: WebGLMeshRenderer;

  constructor(meshCanvas: HTMLCanvasElement, outlineCanvas: HTMLCanvasElement) {
    const outline = outlineCanvas.getContext("2d");
    if (outline === null) throw new Error("This demo requires a 2D canvas.");

    this.#meshCanvas = meshCanvas;
    this.#outlineCanvas = outlineCanvas;
    this.#outline = outline;
    this.#mesh = new WebGLMeshRenderer(meshCanvas);
  }

  draw(
    scene: Scene,
    points: Int32Array,
    triangles: Uint32Array,
    options: RenderOptions,
  ): void {
    const pixelRatio = resizeCanvases(this.#meshCanvas, this.#outlineCanvas);
    this.#mesh.draw(
      points,
      triangles,
      options,
      pixelRatio,
      scene.bounds,
      scene.boundaryPointCount,
    );
    this.#drawLogoOutline(scene, points, options.polygonOutline, pixelRatio);
  }

  #drawLogoOutline(
    scene: Scene,
    points: Int32Array,
    visible: boolean,
    pixelRatio: number,
  ): void {
    const width = this.#outlineCanvas.width / pixelRatio;
    const height = this.#outlineCanvas.height / pixelRatio;
    const context = this.#outline;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (!visible) return;

    const { bounds } = scene;
    const viewWidth = bounds.maxX - bounds.minX;
    const viewHeight = bounds.maxY - bounds.minY;
    context.strokeStyle = DEMO_STYLE.polygonOutline;
    context.lineWidth = DEMO_STYLE.lineWidth * 2;
    context.lineJoin = "round";
    context.lineCap = "round";

    context.beginPath();
    for (const ring of scene.logoRings) {
      for (let offset = 0; offset < ring.length; offset += 1) {
        const index = ring[offset] as number;
        const x = (((points[index * 2] as number) - bounds.minX) / viewWidth) * width;
        const y =
          height -
          (((points[index * 2 + 1] as number) - bounds.minY) / viewHeight) * height;
        if (offset === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
    }
    context.stroke();
  }
}

function resizeCanvases(
  meshCanvas: HTMLCanvasElement,
  outlineCanvas: HTMLCanvasElement,
): number {
  const pixelRatio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const width = Math.max(1, Math.round(meshCanvas.clientWidth * pixelRatio));
  const height = Math.max(1, Math.round(meshCanvas.clientHeight * pixelRatio));

  for (const canvas of [meshCanvas, outlineCanvas]) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }

  return pixelRatio;
}
