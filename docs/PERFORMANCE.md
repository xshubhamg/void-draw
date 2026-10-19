# Performance & Benchmarking

This document records how Void Draw measures the cost of its geometry hot paths,
what was optimized, and how regressions are caught. The short version:

```bash
bun test          # geometry + reducer unit tests (fast, deterministic)
bun test bench    # performance regression suite (~15-20s)
bun run bench     # full benchmark run, compared to the committed baseline
bun run bench:update  # re-record bench/baseline.json
```

## Why these benchmarks exist

`Canvas.tsx` calls geometry code on almost every interaction:

- `getShapeBounds` runs for every rendered shape (to compute the rotation pivot),
  for selection handles, for move/resize, and for PDF export.
- `hitTestShape` runs on every pointer move for eraser and for click selection.
- `renderShape` runs for every shape on every repaint.

A freehand stroke can contain thousands of points, so these functions are on the
critical path of the drawing loop. The benchmark suite keeps their cost visible.

## Suite layout

| Path | Purpose |
| --- | --- |
| `src/canvas/shapeUtils.test.ts` | Geometry correctness: bounds for every shape type, degenerate/empty cases, large strokes, hit-test padding, rotation, rotation invariance. |
| `src/canvas/canvasReducer.test.ts` | Undo/redo history, redo-branch truncation, delete/clear/reset. |
| `bench/harness.ts` | Repeatable measurement core: warm-up, calibration, normalisation, baseline I/O. |
| `bench/cases.ts` | Deterministic (seeded) workloads shared by the runner and tests. |
| `bench/reference.ts` | Verbatim pre-optimization `getShapeBounds` implementation, used to prove the optimization still holds. |
| `bench/geometry.bench.ts` | Benchmark runner and baseline comparison. |
| `bench/baseline.json` | Committed, machine-normalised baseline. |
| `bench/perf.test.ts` | Performance regression tests. |

## Benchmark methodology

Naive microbenchmarks are noisy enough to be useless. The harness applies four
things that make runs comparable:

1. **Burn-in** (`burnIn`, 1.2s) before measuring. Without it, the first cases in a
   run are systematically 2-3x slower than later ones because the CPU governor
   and JIT have not reached steady state.
2. **Per-case warm-up** (200ms) so compilation is not sampled as work.
3. **Self-calibrating inner iterations**: each round is grown until it lasts
   ~5ms. Fast and slow cases then receive comparable statistical treatment.
4. **Median of 25 rounds**, reported with a relative margin of error, so GC or
   scheduler spikes are visible instead of silently skewing a mean.
5. **Best of 2 independent measurements** per case. Transient slowdowns only
   ever make a run slower, so the fastest attempt is the most reproducible
   estimate of real throughput.

### Normalisation

Raw ops/sec depend on the CPU. To compare across machines, every case is divided
by an **in-process calibration workload** (a deterministic min/max scan over a
`Float64Array` — deliberately similar in character to `getShapeBounds`). The
committed baseline stores that `normalized` ratio. The `Hz` column is recorded
for context only.

Two runs on the same machine typically land within ~10-20% of each other. The
regression gate therefore uses a generous tolerance (see below) rather than
chasing noise.

### Profiles

`bench/harness.ts` defines two profiles:

- `full` — 25 samples, 200ms warm-up, 5ms rounds. Used for `bench/baseline.json`
  and the regression suite.
- `quick` — 7 samples, 50ms warm-up, 3ms rounds. Smoke-test only.

Baselines are only comparable **within the same profile**, so `--quick` reports
numbers but skips the comparison.

## Optimization log

### 1. Single-pass freehand bounds (pen)

**Problem.** The pen branch of `getShapeBounds` built two intermediate arrays
with `.map()` and spread them into `Math.min` / `Math.max`:

```ts
const xs = shape.points.map((p) => p.x);
const ys = shape.points.map((p) => p.y);
const minX = Math.min(...xs);
// ...
```

That is two O(n) allocations and four `O(n)` scans per call, on a function that
runs for every shape on every repaint.

**Change.** A single loop tracks min/max with no allocations:

```ts
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (let i = 0; i < n; i++) {
  const p = points[i];
  if (p.x < minX) minX = p.x;
  if (p.x > maxX) maxX = p.x;
  if (p.y < minY) minY = p.y;
  if (p.y > maxY) maxY = p.y;
}
```

**Result** (from `bench/baseline.json`, same process, same data):

| Stroke points | Optimized (ops/sec) | Pre-optimization (ops/sec) | Speedup |
| ---: | ---: | ---: | ---: |
| 100 | 5,142,360 | 447,655 | **11.5x** |
| 1,000 | 581,244 | 42,343 | **13.7x** |
| 10,000 | 60,218 | 4,368 | **13.8x** |

The speedup is stable enough that the regression suite asserts the optimized
path stays at least **1.5x** faster than the reference implementation, with a
wide margin for noisy machines.

### Why this matters for interaction

At 1,000 points, bounds cost drops from ~23.6µs to ~1.7µs per call. A drawing
with 100 freehand strokes therefore saves roughly 2ms per repaint just in bounds
computation, before any rendering. The effect is larger during hit-testing and
selection, where bounds are recomputed on pointer events.

## Committed baseline

Recorded with the `full` profile on Bun 1.4.3 (`bench/baseline.json`). These are
one machine's absolute numbers; use the **normalized** column for comparisons.

| Case | ops/sec | normalized |
| --- | ---: | ---: |
| `getShapeBounds/pen/n=100` | 5.14M | 28.38 |
| `getShapeBounds/pen/n=1_000` | 581.2k | 3.21 |
| `getShapeBounds/pen/n=10_000` | 60.2k | 0.33 |
| `getShapeBounds/rect` | 51.3M | 283.0 |
| `getShapeBounds/ellipse` | 50.4M | 278.2 |
| `getShapeBounds/line` | 44.4M | 245.3 |
| `getShapeBounds/text` | 46.6M | 257.4 |
| `getShapeBounds/mixed/100` | 193.1k | 1.07 |
| `reference/getShapeBounds/pen/n=1_000` | 42.3k | 0.23 |
| `hitTestShape/pen/n=1_000` | 44.3k | 0.24 |
| `hitTestShape/rect` | 19.8M | 109.3 |
| `hitTestShape/rect/rotation=45` | 20.7M | 114.1 |
| `hitTestShape/ellipse` | 22.0M | 121.6 |
| `hitTestShape/line` | 16.2M | 89.2 |
| `hitTestShape/text` | 21.5M | 118.9 |
| `hitTestShape/mixed/100` | 61.1k | 0.34 |
| `renderShape/pen/n=1_000`* | 263.3k | 1.45 |
| `renderShape/mixed/5`* | 1.62M | 8.94 |
| `canvasReducer/PUSH_HISTORY/n=1_000` | 19.3M | 106.6 |
| `canvasReducer/UNDO/n=1_000` | 30.2M | 166.4 |
| `canvasReducer/DELETE_SELECTED/n=1_000` | 105.1k | 0.58 |

The runner also prints a per-case relative margin of error; `baseline.json` stores
only `hz` and `normalized`.

\* Rendering uses a no-op mock `CanvasRenderingContext2D`. It measures the
JavaScript/path-construction overhead, **not** GPU rasterisation. Treat it as a
relative regression signal, not a frame-time prediction.

## Regression protection

`bench/perf.test.ts` combines two kinds of guard:

### Machine-independent invariants

These do not depend on absolute CPU speed, so they are reliable on any machine:

1. **Optimization retained** — `getShapeBounds(pen, n=1000)` must be at least 1.5x
   the pre-optimization reference. Measured margin is ~13x.
2. **Linear scaling** — throughput for 100 points vs 10,000 points must not drop
   by more than 400x. Linear scaling is ~100x; accidental quadratic behaviour
   would be ~10,000x. This catches O(n²) loops in the bounds path.
3. **Catastrophic floors** — generously low absolute floors on the hottest cases
   (e.g. 10,000-point bounds > 200 ops/sec) to catch a pathologically broken
   implementation even if the baseline is stale.

### Baseline gate

Normalised throughput is compared to `bench/baseline.json`. A case fails if it
drops below `tolerance × baseline` (default `0.5`, i.e. more than 2x slower).
Set `PERF_TOLERANCE` to tighten or loosen it for a run:

```bash
PERF_TOLERANCE=0.4 bun test bench
```

Cases faster than **50M ops/sec** (currently only the trivial rect bounds case)
are reported but **not gated**. At that speed throughput is bimodal: the JIT may
or may not scalar-replace the returned bounds object, producing 3-4x swings that
have nothing to do with the code under test. The batched `*/mixed/100` cases
cover the same paths at a measurable, stable rate.

### Updating the baseline

Only refresh the baseline when you have intentionally changed performance
characteristics (for example, after a deliberate optimization):

```bash
bun run bench:update
git diff bench/baseline.json   # confirm the change is expected
```

Do **not** update it to make a red test go green — that silently deletes the
regression signal. Investigate the cause first.

## Caveats

- Benchmarks are single-process, single-threaded microbenchmarks. They do not
  model real frame pacing, canvas rasterisation, React reconciliation, or Convex
  network latency.
- The calibration workload cancels broad machine-speed differences but cannot
  cancel workload-specific effects (cache size, JIT differences, CPU governor
  behaviour). The 2x gate tolerance absorbs the remainder.
- `Math.min(...xs)` did not overflow in Bun at the sizes tested, so the
  optimization's win is allocation/scan cost, not a crash fix.
- Numbers in this document will drift as Bun, the OS, and the host change. The
  committed `baseline.json` is the source of truth; regenerate it deliberately.

## Adding a benchmark

Add a deterministic case to `buildCases()` in `bench/cases.ts`:

```ts
{
  name: "getShapeBounds/pen/n=50_000",
  fn: () => absorbBounds(makePen(penPoints(50_000))),
}
```

Use seeded data only, avoid per-case state that grows between iterations, and
call `consume(...)` on the result so the JIT cannot remove the work. Then run
`bun run bench:update` to record it and `bun test bench` to verify the gate.
