import {
  DEMO_STYLE,
  type MeshLayer,
  type RenderOptions,
  type ViewBounds,
} from "./rendering.js";
import { WebGLMeshRenderer } from "./webgl-mesh.js";

/** Rings to outline, indexing into one layer's points. */
export interface OutlineLayer {
  points: Int32Array;
  rings: readonly Uint32Array[];
}

/** Combines fast WebGL mesh drawing with crisp 2D shape outlines. */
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
    bounds: ViewBounds,
    layers: readonly MeshLayer[],
    outlines: readonly OutlineLayer[],
    options: RenderOptions,
  ): void {
    const pixelRatio = resizeCanvases(this.#meshCanvas, this.#outlineCanvas);
    this.#mesh.draw(layers, options, pixelRatio, bounds);
    this.#drawOutlines(bounds, outlines, options.polygonOutline, pixelRatio);
  }

  #drawOutlines(
    bounds: ViewBounds,
    outlines: readonly OutlineLayer[],
    visible: boolean,
    pixelRatio: number,
  ): void {
    const width = this.#outlineCanvas.width / pixelRatio;
    const height = this.#outlineCanvas.height / pixelRatio;
    const context = this.#outline;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (!visible) return;

    const viewWidth = bounds.maxX - bounds.minX;
    const viewHeight = bounds.maxY - bounds.minY;
    context.strokeStyle = DEMO_STYLE.polygonOutline;
    context.lineWidth = DEMO_STYLE.lineWidth * 2;
    context.lineJoin = "round";
    context.lineCap = "round";

    context.beginPath();
    for (const { points, rings } of outlines) {
      for (const ring of rings) {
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
