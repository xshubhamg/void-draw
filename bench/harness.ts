/**
 * A tiny, dependency-free benchmark harness.
 *
 * Why not a library? Repeatability matters more than features here. Every run:
 *
 *  1. **Warms up** the JIT for a fixed wall-clock budget so the first samples
 *     are not polluted by compilation.
 *  2. **Self-calibrates** the inner iteration count so each sampling round lasts
 *     ~`roundMs`. This keeps fast and slow cases on equal statistical footing.
 *  3. Reports the **median** ops/sec (robust to GC spikes) plus min/max and the
 *     relative margin of error, so a noisy run is visible rather than hidden.
 *  4. Divides by a **calibration workload** measured in the same process, giving
 *     a machine-normalised number that can be compared across machines.
 */

const now = () => performance.now();

/** Absorbs benchmark return values so the JIT cannot dead-code-eliminate work. */
let dceSink = 0;
export function consume(value: number): void {
  dceSink = (dceSink + value) % 1e9;
}
export function sinkValue(): number {
  return dceSink;
}

export interface MeasureOptions {
  /** Target wall-clock duration of one sampling round, in ms. */
  roundMs?: number;
  /** Number of sampling rounds. */
  samples?: number;
  /** Warm-up budget in ms. */
  warmupMs?: number;
}

/** A named measurement profile. Baselines are only comparable within a profile. */
export interface MeasureProfile extends MeasureOptions {
  name: string;
}

export const FULL_PROFILE: MeasureProfile = {
  name: "full",
  samples: 25,
  warmupMs: 200,
  roundMs: 5,
};

export const QUICK_PROFILE: MeasureProfile = {
  name: "quick",
  samples: 7,
  warmupMs: 50,
  roundMs: 3,
};

export interface BenchStats {
  name: string;
  /** Median ops/sec across the sampling rounds. */
  hz: number;
  meanHz: number;
  minHz: number;
  maxHz: number;
  /** Relative margin of error of the mean, in percent. */
  rme: number;
  samples: number;
  innerIterations: number;
}

export interface BenchResult extends BenchStats {
  /** `hz` divided by the calibration workload's `hz`. */
  normalized: number;
}

export interface BaselineCase {
  hz: number;
  normalized: number;
}

/**
 * Cases faster than this are allocation/JIT microbenchmarks: throughput is
 * bimodal depending on whether the JIT scalar-replaces the returned bounds
 * object. They are still reported, but excluded from the baseline gate.
 */
export const BASELINE_GATE_MAX_HZ = 50_000_000;

export function shouldGate(base: BaselineCase | undefined): boolean {
  return !!base && base.normalized > 0 && base.hz <= BASELINE_GATE_MAX_HZ;
}

export interface BaselineFile {
  version: 1;
  generatedAt: string;
  runtime: string;
  /** Measurement profile the numbers were recorded with. */
  profile: string;
  options: Required<MeasureOptions>;
  /** Fraction of the baseline a case may drop to before it counts as a regression. */
  tolerance: number;
  calibrationHz: number;
  cases: Record<string, BaselineCase>;
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function measure(
  name: string,
  fn: () => void,
  options: MeasureOptions = {},
): BenchStats {
  const roundMs = options.roundMs ?? 5;
  const samples = Math.max(1, options.samples ?? 25);
  const warmupMs = options.warmupMs ?? 200;

  // 1. Warm up.
  const warmupEnd = now() + warmupMs;
  do {
    for (let i = 0; i < 32; i++) fn();
  } while (now() < warmupEnd);

  // 2. Self-calibrate the iteration count.
  let inner = 1;
  while (inner < 1e8) {
    const t0 = now();
    for (let i = 0; i < inner; i++) fn();
    const elapsed = now() - t0;
    if (elapsed >= roundMs) break;
    inner = elapsed <= 0 ? inner * 8 : Math.max(inner + 1, Math.ceil((inner * roundMs) / elapsed));
  }

  // 3. Sample.
  const hzs = new Array<number>(samples);
  for (let s = 0; s < samples; s++) {
    const t0 = now();
    for (let i = 0; i < inner; i++) fn();
    const elapsed = now() - t0;
    hzs[s] = elapsed > 0 ? (inner / elapsed) * 1000 : Number.POSITIVE_INFINITY;
  }

  const sorted = [...hzs].sort((a, b) => a - b);
  const mean = hzs.reduce((sum, v) => sum + v, 0) / samples;
  const variance =
    samples > 1
      ? hzs.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (samples - 1)
      : 0;
  const stddev = Math.sqrt(variance);

  return {
    name,
    hz: quantile(sorted, 0.5),
    meanHz: mean,
    minHz: sorted[0],
    maxHz: sorted[sorted.length - 1],
    rme: mean > 0 ? (stddev / Math.sqrt(samples) / mean) * 100 : 0,
    samples,
    innerIterations: inner,
  };
}

// --- Calibration -----------------------------------------------------------

const CALIBRATION_SIZE = 8192;
const CALIBRATION_DATA = new Float64Array(CALIBRATION_SIZE);
for (let i = 0; i < CALIBRATION_SIZE; i++) {
  CALIBRATION_DATA[i] = (i * 2654435761) % 1_000_003;
}

/**
 * A deterministic min/max scan over a typed array. It is deliberately close in
 * character to `getShapeBounds`: a linear pass with branches over numeric data.
 */
export function calibrationWorkload(): void {
  const data = CALIBRATION_DATA;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  consume(min + max);
}

export function measureCalibration(options?: MeasureOptions): number {
  return measure("calibration/scan", calibrationWorkload, options).hz;
}

/**
 * Spin for `ms` to bring the CPU governor and JIT to a steady state before
 * measuring. Without this, the first few cases in a run are systematically
 * slower than the rest, which makes cross-run comparisons meaningless.
 */
export function burnIn(ms = 1500): void {
  const end = now() + ms;
  let acc = 0;
  do {
    for (let i = 0; i < 100_000; i++) acc = (acc + i * 0.5) % 1e6;
  } while (now() < end);
  consume(acc);
}

/**
 * Measure a case several times and keep the best result. Transient slowdowns
 * (scheduler hiccups, GC) only ever make a run slower, so the fastest of a few
 * attempts is the most reproducible estimate of a case's real throughput.
 */
export function measureBest(
  name: string,
  fn: () => void,
  options: MeasureOptions = {},
  repeats = 3,
): BenchStats {
  let best: BenchStats | null = null;
  for (let i = 0; i < repeats; i++) {
    const result = measure(name, fn, options);
    if (!best || result.hz > best.hz) best = result;
  }
  return best!;
}

export function normalize(
  results: readonly BenchStats[],
  calibrationHz: number,
): BenchResult[] {
  return results.map((r) => ({
    ...r,
    normalized: calibrationHz > 0 ? r.hz / calibrationHz : 0,
  }));
}

// --- Baseline I/O ----------------------------------------------------------

export function buildBaseline(
  results: readonly BenchResult[],
  calibrationHz: number,
  tolerance: number,
  profile: MeasureProfile,
): BaselineFile {
  const cases: Record<string, BaselineCase> = {};
  for (const r of results) {
    cases[r.name] = { hz: r.hz, normalized: r.normalized };
  }
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    runtime: `bun ${Bun.version}`,
    profile: profile.name,
    options: {
      samples: profile.samples ?? 25,
      warmupMs: profile.warmupMs ?? 200,
      roundMs: profile.roundMs ?? 5,
    },
    tolerance,
    calibrationHz,
    cases,
  };
}

/** A compact HTML-free table for the terminal. */
export function formatTable(results: readonly BenchResult[]): string {
  const rows = results.map((r) => [
    r.name,
    formatHz(r.hz),
    r.normalized.toFixed(4),
    `±${r.rme.toFixed(1)}%`,
    `${r.samples}x${r.innerIterations}`,
  ]);

  const headers = ["case", "ops/sec (median)", "normalized", "rme", "samples"];
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((row) => row[i].length)),
  );

  const line = (cells: readonly string[]) =>
    cells
      .map((cell, i) =>
        i === 0 ? cell.padEnd(widths[i]) : cell.padStart(widths[i]),
      )
      .join("  ");

  return [
    line(headers),
    widths.map((w) => "-".repeat(w)).join("  "),
    ...rows.map(line),
  ].join("\n");
}

function formatHz(hz: number): string {
  if (!Number.isFinite(hz)) return "inf";
  if (hz >= 1_000_000) return `${(hz / 1_000_000).toFixed(2)}M`;
  if (hz >= 1_000) return `${(hz / 1_000).toFixed(2)}k`;
  return hz.toFixed(1);
}
