# Void Draw: Architectural Design

Void Draw is a collaborative, cloud-first drawing application with a local-first fallback. This document details the architectural decisions and data flow.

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
- **Security:** All cloud mutations (`saveShape`, `createDrawing`, etc.) require a valid `userId` from Convex Auth.

## 2. Component Architecture

### `DrawingApp.tsx` (The Orchestrator)
- Manages global state: `drawingId`, `isAuthenticated`, `isSettingsOpen`, etc.
- Routes preferences and metadata updates to the correct storage provider.
- Orchestrates the `Dashboard` and `SignInForm` modals.

### `Canvas.tsx` (The Rendering Engine)
- A highly optimized component that handles user input and rendering.
- **Hybrid Sync Logic:** Contains a `syncToStorage` callback that branches based on `isAuthenticated`. It uses a 1-second debounce (`queueSync`) to batch updates.
- **Undo/Redo:** Managed via a local `history` stack. It syncs the entire state (or diffs) to storage upon action.

### `Dashboard.tsx`
- Only accessible to authenticated users.
- Queries `api.drawings.getDrawings` to list all cloud-hosted files.
- Provides CRUD operations for drawings (Rename, Delete, New).

## 3. Technology Stack
- **Frontend:** React 19, TypeScript, Vite.
- **Styling:** TailwindCSS v4 (Utility-first), Framer Motion (Animations).
- **Backend:** Convex (Real-time DB & Auth).
- **Local Storage:** `idb-keyval` (Promise-based IndexDB wrapper).
- **Icons:** Phosphor Icons.
- **Export:** jsPDF.

## 4. Security & Authentication
- **Provider:** `@convex-dev/auth` with `Password` provider.
- **Flow:** Email/Password signup/signin. Anonymous auth is disabled to encourage cloud account creation for persistent storage.
- **Access Control:** Convex backend checks ownership of `drawings` before allowing updates to `shapes` or metadata.
