import { expect, test } from "@playwright/test";

// Delaunay32 0.8 skips invalid polygons and reports them; strict mode throws.
for (const worker of [false, true]) {
  const mode = worker ? "worker" : "sync";

  test(`invalid polygons are skipped and reported (${mode})`, async ({ page }) => {
    await page.goto("/tests/browser/fixture.html");
    const output = await page.evaluate(async (worker) => {
      const url = "/dist/index.js";
      const { createDelaunay32, createDelaunay32Worker } = await import(url);
      const api = await (worker ? createDelaunay32Worker() : createDelaunay32());
      try {
        // Polygon 0 is a valid square; polygon 1 is a self-intersecting bowtie
        // whose points are listed by no other polygon.
        const points = new Int32Array([
          0, 0, 10, 0, 10, 10, 0, 10,
          20, 0, 30, 10, 30, 0, 20, 10,
        ]);
        const skipped = await api.triangulate({
          points,
          polygons: [
            { outerRing: new Uint32Array([0, 1, 2, 3]) },
            { outerRing: new Uint32Array([4, 5, 6, 7]) },
          ],
          resultDetail: "full",
        });
        const short = await api.triangulate({
          points,
          polygons: [
            { outerRing: new Uint32Array([0, 1, 2, 3]) },
            { outerRing: new Uint32Array([4, 5]) },
          ],
        });
        let strict: { code: string; message: string; polygonErrors: unknown[] | undefined } | undefined;
        try {
          await api.triangulate({
            points,
            polygons: [
              { outerRing: new Uint32Array([0, 1, 2, 3]) },
              { outerRing: new Uint32Array([4, 5, 6, 7]) },
              { outerRing: new Uint32Array([4, 99, 6]) },
            ],
            strictPolygons: true,
          });
        } catch (error) {
          const e = error as { code: string; message: string; polygonErrors?: unknown[] };
          strict = { code: e.code, message: e.message, polygonErrors: e.polygonErrors };
        }
        // Touching domains that share a wall are accepted since 0.8.
        const touching = await api.triangulate({
          points: new Int32Array([0, 0, 10, 0, 10, 10, 0, 10, 20, 0, 20, 10]),
          polygons: [
            { outerRing: new Uint32Array([0, 1, 2, 3]) },
            { outerRing: new Uint32Array([1, 4, 5, 2]) },
          ],
          strictPolygons: true,
        });
        const clean = await api.triangulate({ points: new Int32Array([0, 0, 10, 0, 0, 10]) });
        return {
          skippedTriangles: [...skipped.triangles],
          hull: [...skipped.hull],
          skippedErrors: skipped.polygonErrors,
          shortErrors: short.polygonErrors.map((e: { kind: string }) => e.kind),
          strict,
          touchingTriangles: touching.triangles.length / 3,
          touchingErrors: touching.polygonErrors.length,
          cleanErrors: clean.polygonErrors,
        };
      } finally {
        if (worker) api.terminate(); else api.dispose();
      }
    }, worker);

    expect(output.skippedTriangles).toHaveLength(6);
    expect(output.skippedTriangles.every((index: number) => index < 4)).toBe(true);
    expect(output.hull.every((index: number) => index < 4)).toBe(true);
    expect(output.skippedErrors).toHaveLength(1);
    const [bowtie] = output.skippedErrors;
    expect(bowtie.kind).toBe("self-intersection");
    expect(bowtie.at.polygon).toBe(1);
    expect(bowtie.at.ring).toBe(0);
    expect(bowtie.location).toEqual({ x: 25, y: 5 });
    expect(bowtie.message).toContain("polygon 1, ring 0");
    expect(output.shortErrors).toEqual(["too-few-vertices"]);
    expect(output.strict?.code).toBe("invalid-input");
    expect(output.strict?.message).toContain("invalid polygons: 2");
    expect(output.strict?.polygonErrors).toHaveLength(2);
    expect(
      (output.strict?.polygonErrors as Array<{ kind: string; location?: unknown }>)[1],
    ).toMatchObject({ kind: "index-out-of-range", at: { polygon: 2 } });
    expect(output.touchingTriangles).toBe(4);
    expect(output.touchingErrors).toBe(0);
    expect(output.cleanErrors).toEqual([]);
  });

  test(`sampled triangulation reports and enforces polygon errors (${mode})`, async ({ page }) => {
    await page.goto("/tests/browser/fixture.html");
    const output = await page.evaluate(async (worker) => {
      const url = "/dist/index.js";
      const { createDelaunay32, createDelaunay32Worker } = await import(url);
      const api = await (worker ? createDelaunay32Worker() : createDelaunay32());
      const input = {
        boundaryPoints: new Float64Array([
          0, 0, 100, 0, 100, 100, 0, 100,
          50, 50, 50, 50,
        ]),
        polygons: [
          { outerRing: new Uint32Array([0, 1, 2, 3]) },
        ],
        sampling: { mode: "uniform" as const, pointCount: 200, seed: 7 },
        quantization: { mode: "fixed-scale" as const, originX: 0, originY: 0, scale: 1 },
      };
      try {
        const result = await api.sampleAndTriangulate(input);
        let strictCode = "accepted";
        try {
          await api.sampleAndTriangulate({ ...input, strictPolygons: "yes" });
        } catch (error) {
          strictCode = (error as { code: string }).code;
        }
        return { triangles: result.triangles.length / 3, errors: result.polygonErrors, strictCode };
      } finally {
        if (worker) api.terminate(); else api.dispose();
      }
    }, worker);
    expect(output.triangles).toBeGreaterThan(100);
    expect(output.errors).toEqual([]);
    expect(output.strictCode).toBe("invalid-input");
  });
}
