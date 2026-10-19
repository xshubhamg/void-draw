#!/usr/bin/env bun
/**
 * Repeatable geometry / state benchmark suite.
 *
 *   bun run bench            # measure and compare against bench/baseline.json
 *   bun run bench:update     # measure and rewrite the baseline
 *   bun run bench:quick      # fewer samples, for a fast smoke test
 *
 * Numbers are machine-normalised (see bench/harness.ts) so they are meaningful
 * on machines other than the one the baseline was recorded on.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildBaseline,
  burnIn,
  calibrationWorkload,
  formatTable,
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
const DEFAULT_TOLERANCE = 0.5;

const args = new Set(process.argv.slice(2));
const quick = args.has("--quick");
const update = args.has("--update");

const profile: MeasureProfile = quick ? QUICK_PROFILE : FULL_PROFILE;

function loadBaseline(): BaselineFile | null {
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as BaselineFile;
  } catch {
    return null;
  }
}

function main(): void {
  console.log(
    `\nvoid-draw benchmarks — bun ${Bun.version} — profile: ${profile.name}\n`,
  );

  burnIn(quick ? 250 : 1200);
  const calibrationHz = measureBest(
    "calibration/scan",
    calibrationWorkload,
    profile,
    quick ? 1 : 3,
  ).hz;
  const results = normalize(
    buildCases().map((c) => measureBest(c.name, c.fn, profile, quick ? 1 : 2)),
    calibrationHz,
  );

  console.log(`calibration: ${calibrationHz.toFixed(0)} ops/sec\n`);
  console.log(formatTable(results));

  reportSpeedup(results);

  if (update) {
    const baseline = buildBaseline(results, calibrationHz, DEFAULT_TOLERANCE, profile);
    writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, 2)}\n`);
    console.log(`\nwrote baseline -> ${BASELINE_PATH}`);
    return;
  }

  compareWithBaseline(results);
}

function reportSpeedup(results: readonly BenchResult[]): void {
  const sizes = ["100", "1_000", "10_000"];
  const lines: string[] = [];
  for (const size of sizes) {
    const optimized = results.find((r) => r.name === `getShapeBounds/pen/n=${size}`);
    const reference = results.find(
      (r) => r.name === `reference/getShapeBounds/pen/n=${size}`,
    );
    if (!optimized || !reference || reference.hz === 0) continue;
    lines.push(
      `  n=${size.padEnd(6)} ${(optimized.hz / reference.hz).toFixed(2)}x`,
    );
  }
  if (lines.length > 0) {
    console.log(
      "\noptimization: single-pass getShapeBounds vs pre-optimization path",
    );
    console.log(lines.join("\n"));
  }
}

function compareWithBaseline(results: readonly BenchResult[]): void {
  const baseline = loadBaseline();
  if (!baseline) {
    console.log("\nno baseline.json yet — run `bun run bench:update` to create one");
    return;
  }

  if (baseline.profile !== profile.name) {
    console.log(
      `\nbaseline was recorded with the "${baseline.profile}" profile — ` +
        `skipping comparison (this run used "${profile.name}")`,
    );
    return;
  }

  const tolerance = Number(process.env.PERF_TOLERANCE ?? baseline.tolerance ?? DEFAULT_TOLERANCE);
  console.log(
    `\nvs baseline (${baseline.runtime}, ${baseline.generatedAt}) — fail below ${(tolerance * 100).toFixed(0)}%`,
  );

  const regressions: string[] = [];
  let ungated = 0;
  for (const result of results) {
    const base = baseline.cases[result.name];
    if (!base) continue;
    if (!shouldGate(base)) {
      ungated++;
      continue;
    }
    const r = result.normalized / base.normalized;
    const pct = (r * 100).toFixed(0);
    const flag = r < tolerance ? "  REGRESSION" : r < 0.9 ? "  slower" : "";
    console.log(`  ${result.name.padEnd(38)} ${pct.padStart(4)}%${flag}`);
    if (r < tolerance) regressions.push(result.name);
  }

  if (ungated > 0) {
    console.log(`  (${ungated} ultra-fast case(s) reported but not gated)`);
  }

  if (regressions.length > 0) {
    console.log(`\n${regressions.length} regression(s) vs baseline.`);
    process.exitCode = 1;
  } else {
    console.log("\nall cases within tolerance.");
  }
}

function run(): void {
  try {
    main();
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  run();
}
