# Void Draw

Void Draw is a high-performance drawing application built with React, Convex, and Tailwind CSS.

![Void Draw Interface](assets/voiddraw-2.png)

## Overview

Void Draw provides a modern canvas experience for individual work. It includes a custom rendering engine, cloud sync for signed-in users, authentication support, and export tools.

## Key Features

- Cloud-synced drawings for signed-in users (each drawing has exactly one owner; sharing is not implemented).
- Infinite canvas with smooth pan and zoom, HiDPI-crisp rendering, and viewport culling for large drawings.
- Object editing: duplicate, a copy/cut/paste clipboard (`Ctrl`/`Cmd` `D`, `C`, `X`, `V`), and z-order control (`Ctrl`/`Cmd` `[` / `]`, add `Shift` to jump to back/front). Duplicates, pastes, and stacking order all persist.
- Advanced canvas tools for freehand drawing, geometric shapes, and styled elements.
- A built-in sticker library: 121 hand-drawn crayon stickers by [Trazo](https://github.com/AdityaKodez/trazo), placed as normal canvas objects (move, resize, rotate, undo, PDF export).
- Configurable grid system with adjustable size, visibility toggle, and snap-to-grid support.
- Authentication with email/password sessions via Convex Auth.
- PDF export that follows the content bounds, independent of the current zoom.
- Persistent drawing preferences (for example, grid settings and styling options).

## Technology Stack

### Frontend

- React 19 (Vite)
- Tailwind CSS 4
- Framer Motion
- Phosphor Icons
- Convex React Hooks

### Backend

- Convex
- Convex Auth

## Languages

- TypeScript
- CSS
- HTML

## Screenshots

|              Workspace              |              Tools              |
| :---------------------------------: | :-----------------------------: |
| ![Workspace](assets/voiddraw-1.png) | ![Tools](assets/voiddraw-2.png) |

## Getting Started

### Prerequisites

- Bun (recommended) or Node.js
- Convex account

### Installation

1. Clone the repository:

```bash
git clone https://github.com/your-username/void-draw.git
cd void-draw
```

2. Install dependencies:

```bash
bun install
```

3. Initialize Convex:

```bash
bun x convex dev
```

This command guides you through login and project setup, and generates `.env.local`.

4. Start the development server:

```bash
bun dev
```

Application URL: `http://localhost:5173`

## Environment Variables

Ensure `.env.local` includes:

```env
CONVEX_DEPLOYMENT=your_deployment_name
VITE_CONVEX_URL=your_convex_url
```

For authentication settings, see `convex/auth.config.ts`.

## Testing & Benchmarks

```bash
bun test              # geometry and reducer unit tests (fast)
bun test bench        # performance regression suite (~15-20s)
bun run bench         # full benchmark run vs the committed baseline
bun run bench:update  # re-record bench/baseline.json
```

Geometry tests cover bounds and hit-testing for every shape type, degenerate
input, large freehand strokes, padding, and rotation invariance. Viewport tests
cover the pan/zoom transform, including round-tripping screen/world coordinates,
zoom anchoring, content fitting, and rotation-safe culling. Shape-op tests cover
translation and cloning (including deep-copied freehand points), ordering tests
cover the z-order operations, and reducer tests cover the history and
`ADD_SHAPES` transitions. The benchmark suite
measures the canvas hot paths (`getShapeBounds`, `hitTestShape`, `renderShape`,
and history operations) with a repeatable, machine-normalised harness, and fails
when a hot path regresses.

See [docs/PERFORMANCE.md](docs/PERFORMANCE.md) for methodology, measured
optimization results, and regression thresholds.

## Project Structure

```text
├── convex/             # Backend schema, queries, and mutations
│   ├── auth.ts
│   ├── schema.ts
│   └── drawings.ts
├── bench/              # Benchmarks and performance regression tests
│   ├── harness.ts
│   ├── cases.ts
│   ├── geometry.bench.ts
│   ├── baseline.json
│   └── perf.test.ts
├── docs/               # Architecture and performance notes
│   └── PERFORMANCE.md
├── src/
│   ├── canvas/         # Canvas engine and drawing components
│   │   ├── Canvas.tsx
│   │   ├── shapeUtils.ts   # Rendering + hit-testing source of truth
│   │   ├── shapeOps.ts     # Pure move/clone shape transforms
│   │   ├── ordering.ts     # Z-order operations
│   │   ├── viewport.ts     # Pan/zoom transform math
│   │   ├── syncPlan.ts     # Diff used to sync undo/redo
│   │   └── Toolbar.tsx
│   └── App.tsx
└── index.html
```

## Deployment

### Convex (Backend)

Configure your production deployment in the Convex Dashboard.

### Vercel (Frontend)

1. Push the repository to GitHub.
2. Import the repository into Vercel.
3. Set `VITE_CONVEX_URL` in Vercel environment variables.

## License

Distributed under the MIT License. See `LICENSE` for details.

Sticker artwork comes from [Trazo](https://github.com/AdityaKodez/trazo) (`trazo-stickers`), MIT © Aditya Ojha.
