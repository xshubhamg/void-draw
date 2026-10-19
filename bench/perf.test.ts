/**
 * Performance regression tests.
 *
 * Two kinds of guard:
 *
 *  - **Machine-independent invariants** — the optimized code must beat the
 *    pre-optimization reference, and input scaling must stay linear. These hold
 *    regardless of how fast the host CPU is.
 *  - **Baseline comparison** — throughput normalised by an in-process
 *    calibration workload is compared against `bench/baseline.json`. The
 *    tolerance is intentionally generous (default: fail only below 50% of the
 *    baseline) so it catches real regressions without flaking on CI noise.
 *    Refresh it with `bun run bench:update`.
 *
 * Run with `bun test bench`.
 */
import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  burnIn,
  calibrationWorkload,
  measureBest,
  normalize,
  shouldGate,
  FULL_PROFILE,
  QUICK_PROFILE,
  type BaselineFile,
  type BenchResult,
  type MeasureProfile,
} from "./harness";
import { buildCases } from "./cases";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASELINE_PATH = join(HERE, "baseline.json");

function loadBaseline(): BaselineFile | null {
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as BaselineFile;
  } catch {
    return null;
  }
}

const baseline = loadBaseline();

// Compare like-for-like: use the same profile the baseline was recorded with.
const profile: MeasureProfile =
  baseline?.profile === QUICK_PROFILE.name ? QUICK_PROFILE : FULL_PROFILE;

let results: Map<string, BenchResult>;

function hz(name: string): number {
  const result = results.get(name);
  if (!result) throw new Error(`unknown benchmark case: ${name}`);
  return result.hz;
}

beforeAll(() => {
  burnIn(1200);
  const calibrationHz = measureBest(
    "calibration/scan",
    calibrationWorkload,
    profile,
    3,
  ).hz;
  results = new Map(
    normalize(
      buildCases().map((c) => measureBest(c.name, c.fn, profile, 2)),
      calibrationHz,
    ).map((r) => [r.name, r]),
  );
}, 120_000);

describe("performance invariants", () => {
  test("optimized pen bounds beats the pre-optimization implementation", () => {
    const optimized = hz("getShapeBounds/pen/n=1_000");
    const reference = hz("reference/getShapeBounds/pen/n=1_000");
    // Measured ~5-6x locally; 1.5x is a conservative floor that tolerates noise.
    expect(optimized).toBeGreaterThan(reference * 1.5);
  });

  test("pen bounds cost scales linearly with point count", () => {
    // 100 -> 10,000 points is 100x the work. Linear scaling drops throughput by
    // ~100x; quadratic scaling would drop it by ~10,000x. Fail well before that.
    const ratio = hz("getShapeBounds/pen/n=100") / hz("getShapeBounds/pen/n=10_000");
    expect(ratio).toBeLessThan(400);
  });

  test("hot paths stay above catastrophic-failure budgets", () => {
    expect(hz("getShapeBounds/pen/n=10_000")).toBeGreaterThan(200);
    expect(hz("hitTestShape/pen/n=1_000")).toBeGreaterThan(200);
    expect(hz("getShapeBounds/rect")).toBeGreaterThan(20_000);
    expect(hz("hitTestShape/rect")).toBeGreaterThan(20_000);
    expect(hz("canvasReducer/UNDO/n=1_000")).toBeGreaterThan(20_000);
  });
});

describe("performance baseline", () => {
  test.skipIf(baseline === null)(
    "no case regresses past the committed tolerance",
    () => {
      const tolerance = Number(
        process.env.PERF_TOLERANCE ?? baseline?.tolerance ?? 0.5,
      );

      const failures: string[] = [];
      for (const [name, result] of results) {
        const base = baseline?.cases[name];
        if (!base || !shouldGate(base)) continue;
        const relative = result.normalized / base.normalized;
        if (relative < tolerance) {
          failures.push(`${name}: ${(relative * 100).toFixed(0)}% of baseline`);
        }
      }

      expect(failures).toEqual([]);
    },
  );
});
