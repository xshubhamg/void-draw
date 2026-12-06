# Void Draw: Architectural Design

Void Draw is a cloud-synced drawing application with a local-first fallback. Each drawing has exactly one owner; sharing is not implemented. This document details the architectural decisions and data flow.

## 1. Storage Strategy (Hybrid Architecture)

Void Draw implements a bifurcated storage model to balance user friction and cloud security.

### Unauthenticated (Guest) Mode

- **Storage:** `idb-keyval` (IndexDB).
- **Scope:** Single "local" drawing per browser.
- **Data Flow:** `Canvas.tsx` reads/writes directly to a specific IndexDB key (`voiddraw_shapes_local`). Preferences are also stored locally (`voiddraw_prefs_local`).
- **Limitation:** No multi-file support, no cross-device sync.

### Authenticated Mode

- **Storage:** Convex Cloud Database.
- **Scope:** Multiple drawings per user.
- **Data Flow:** `DrawingApp.tsx` manages the active `drawingId`. `Canvas.tsx` uses Convex `useQuery` and `useMutation` to fetch and sync shapes.
- **Security:** All cloud mutations (`saveShapes`, `createDrawing`, etc.) require a valid `userId` and check that the caller owns the drawing.
- **Z-order:** each shape carries an `order` number stored inside its `data`. `getShapes` returns shapes in creation order, and shapes saved before z-order existed fall back to that order, so older drawings render identically. See section 2.3.

## 2. Component Architecture

### `DrawingApp.tsx` (The Orchestrator)

- Manages global state: `drawingId`, `isAuthenticated`, `isSettingsOpen`, etc.
- Routes preferences and metadata updates to the correct storage provider.
- Orchestrates the `Dashboard` and `SignInForm` modals.

### `Canvas.tsx` (The Rendering Engine)

- A highly optimized component that handles user input and rendering.
- **Hybrid Sync Logic:** Contains a `syncToStorage` callback that branches based on `isAuthenticated`. It uses a 1-second debounce (`queueSync`) to batch updates.
- **Undo/Redo:** Managed via a local `history` stack. It syncs the entire state (or diffs) to storage upon action.
- **Single paint path:** `drawScene` is the one function that clears the canvas, draws the grid, draws culled shapes, and draws the selection. Both the render effect and the in-progress pointer preview call it, so the two can never drift apart.
- **Commands:** duplicate and a single-slot clipboard (`Ctrl`/`Cmd` `D`/`C`/`X`/`V`) go through the `ADD_SHAPES` reducer action, so they are undoable and persist like any other new shape. Keyboard shortcuts are ignored while a text field has focus.

### `viewport.ts` (Infinite Canvas Math)

- Pure, framework-free helpers for the pan/zoom transform. See section 3.

### `shapeOps.ts` (Shape Transforms)

- Pure `moveShape` / `cloneShape` helpers shared by drag-move, duplicate, and paste. Extracted from `Canvas.tsx` so the geometry stays testable and in one place.

### `stickers/` (Sticker Library)

- Stickers come from the `trazo-stickers` package (MIT). A sticker shape stores only `{ stickerId, x, y, size }`; the artwork itself is never saved.
- `stickers/catalog.ts` loads one category chunk on demand (the full catalog is ~1 MB of path data), caches the defs, and exposes `useStickerList` so React re-renders when a chunk lands.
- `canvas/stickerRender.ts` fills each sticker layer with `Path2D` (parsed once per sticker) inside the shape's box, so stickers render, cull, hit-test, resize, rotate, and export like any other shape.
- On load, `Canvas` asks for the categories of the saved sticker ids and repaints when they arrive.

### `ordering.ts` (Z-Order)

- Pure helpers (`bringForward`, `sendToBack`, `reorder`, `normalizeLoadedOrder`, …).
- The `shapes` array is always kept sorted by `order`, so rendering is simply array order and the last shape draws on top.
- Only the shapes whose `order` actually changed are re-saved, so re-ordering is a one- or two-shape write rather than a full rewrite.

### `Dashboard.tsx`

- Only accessible to authenticated users.
- Queries `api.drawings.getDrawings` to list all cloud-hosted files.
- Provides CRUD operations for drawings (Rename, Delete, New).

## 3. Infinite Canvas: Viewport & Coordinates

The canvas is infinite. Shapes are stored in **world coordinates** — the same
space as before the viewport existed, so existing stored drawings are
unaffected. A single transform maps world space to screen space:

```
screen = world * scale + (x, y)
```

### The `Viewport` value

- `{ x, y, scale }`. `x`/`y` are the screen-pixel translation; `scale` is
  clamped to `[0.1, 8]`.
- All viewport math lives in `src/canvas/viewport.ts` as pure functions
  (`screenToWorld`, `zoomAt`, `fitToContent`, …) and is unit-tested, so the
  gesture code in `Canvas.tsx` stays thin.

### Rendering

- The canvas backing store is sized to `cssSize * devicePixelRatio` and the
  context transform is `dpr * scale` for crisp rendering on HiDPI displays.
- Grid, shapes, and selection are all drawn under the world transform.
- **Culling:** shapes outside the visible world rectangle are skipped. Because a
  rotated shape can render outside its axis-aligned bounds, visibility tests the
  circumscribing circle rather than a naive AABB.
- Selection handles and strokes are divided by `scale` so they stay a constant
  size on screen regardless of zoom.

### Input

- Pointer/touch coordinates are converted screen → world once, at the edge, via
  `getEventPoint`. All hit-testing and shape math stays in world space.
- **Pan:** drag with the middle mouse button or hold `Space`; two fingers on
  touch.
- **Zoom:** `Ctrl`/`Cmd` + wheel, trackpad pinch, the on-canvas zoom control, or
  `Ctrl`/`Cmd` `+` / `-`. `Ctrl`/`Cmd` `0` resets to 100%, `Ctrl`/`Cmd` `1` fits
  content.
- The grid spacing doubles as you zoom out so it never paints a huge number of
  cells.

### Export

- PDF export renders the content bounding box at 2x in world space, independent
  of the current pan/zoom, so the output is stable for a given drawing.

## 4. Technology Stack

- **Frontend:** React 19, TypeScript, Vite.
- **Styling:** TailwindCSS v4 (Utility-first), Framer Motion (Animations).
- **Backend:** Convex (Real-time DB & Auth).
- **Local Storage:** `idb-keyval` (Promise-based IndexDB wrapper).
- **Icons:** Phosphor Icons.
- **Export:** jsPDF.

## 5. Security & Authentication

- **Provider:** `@convex-dev/auth` with `Password` provider.
- **Flow:** Email/Password signup/signin. Anonymous auth is disabled to encourage cloud account creation for persistent storage.
- **Access Control:** Convex backend checks ownership of `drawings` before allowing updates to `shapes` or metadata.
