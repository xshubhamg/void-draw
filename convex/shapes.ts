import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";

/** Record that a drawing's content changed, so `updatedAt` reflects edits. */
async function touchDrawing(ctx: MutationCtx, drawingId: Id<"drawings">) {
  await ctx.db.patch(drawingId, { updatedAt: Date.now() });
}

/**
 * Check the caller owns the drawing. Used by every write, so the ownership rule
 * lives in one place.
 */
async function requireOwner(ctx: MutationCtx, drawingId: Id<"drawings">) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Unauthorized: Must be logged in");
  const drawing = await ctx.db.get(drawingId);
  if (!drawing) throw new Error("Drawing not found");
  if (drawing.ownerId !== userId) {
    throw new Error("Unauthorized: You do not own this drawing");
  }
}

const SHAPE_TYPES = new Set([
  "pen",
  "rect",
  "ellipse",
  "line",
  "text",
  "sticker",
]);

/**
 * Reject payloads the canvas cannot draw. `data` is free-form, so one bad row
 * (a pen without points, say) would be stored and then throw on every load,
 * with no UI to remove it.
 */
function assertShape(type: string, data: unknown) {
  const shape = data as Record<string, unknown> | null;
  const num = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value);

  if (!shape || shape.type !== type || typeof shape.id !== "string") {
    throw new Error("Invalid shape: missing id or type");
  }
  if (!SHAPE_TYPES.has(type)) {
    throw new Error(`Invalid shape: unknown type ${type}`);
  }
  if (!num(shape.strokeWidth) || !num(shape.rotation)) {
    throw new Error("Invalid shape: bad style");
  }

  switch (type) {
    case "pen": {
      const points = shape.points;
      if (
        !Array.isArray(points) ||
        !points.every(
          (p) =>
            num((p as { x?: unknown })?.x) && num((p as { y?: unknown })?.y),
        )
      ) {
        throw new Error("Invalid pen shape");
      }
      break;
    }
    case "rect":
      if (![shape.x, shape.y, shape.width, shape.height].every(num)) {
        throw new Error("Invalid rect shape");
      }
      break;
    case "ellipse":
      if (![shape.cx, shape.cy, shape.rx, shape.ry].every(num)) {
        throw new Error("Invalid ellipse shape");
      }
      break;
    case "line":
      if (![shape.x1, shape.y1, shape.x2, shape.y2].every(num)) {
        throw new Error("Invalid line shape");
      }
      break;
    case "text":
      if (
        typeof shape.text !== "string" ||
        !num(shape.x) ||
        !num(shape.y) ||
        !num(shape.fontSize)
      ) {
        throw new Error("Invalid text shape");
      }
      break;
    case "sticker": {
      const size = shape.size;
      if (
        typeof shape.stickerId !== "string" ||
        !num(shape.x) ||
        !num(shape.y) ||
        !num(size) ||
        (size as number) <= 0
      ) {
        throw new Error("Invalid sticker shape");
      }
      break;
    }
  }
}

export const getShapes = query({
  args: { drawingId: v.id("drawings") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    const drawing = await ctx.db.get(args.drawingId);
    // Only the drawing's owner may read its shapes. Everyone else sees an empty
    // canvas rather than an error, so an unknown id reveals nothing.
    if (!drawing || drawing.ownerId !== userId) return [];

    const shapes = await ctx.db
      .query("shapes")
      .withIndex("by_drawingId", (q) => q.eq("drawingId", args.drawingId))
      .collect();
    // Return in creation order. The client falls back to this order to assign
    // z-order to shapes saved before the shape `data` carried an `order`, so
    // this contract must stay stable.
    return shapes.sort((a, b) => a._creationTime - b._creationTime);
  },
});

export const saveShapes = mutation({
  args: {
    drawingId: v.id("drawings"),
    shapes: v.array(
      v.object({
        elementId: v.string(),
        type: v.string(),
        data: v.any(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.drawingId);

    const results = [];
    for (const shape of args.shapes) {
      assertShape(shape.type, shape.data);

      const existing = await ctx.db
        .query("shapes")
        .withIndex("by_drawingId_and_elementId", (q) =>
          q.eq("drawingId", args.drawingId).eq("elementId", shape.elementId),
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          type: shape.type,
          data: shape.data,
        });
        results.push(existing._id);
      } else {
        const id = await ctx.db.insert("shapes", {
          drawingId: args.drawingId,
          elementId: shape.elementId,
          type: shape.type,
          data: shape.data,
        });
        results.push(id);
      }
    }
    if (args.shapes.length > 0) await touchDrawing(ctx, args.drawingId);
    return results;
  },
});

export const deleteShapes = mutation({
  args: {
    drawingId: v.id("drawings"),
    elementIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.drawingId);

    for (const elementId of args.elementIds) {
      const existing = await ctx.db
        .query("shapes")
        .withIndex("by_drawingId_and_elementId", (q) =>
          q.eq("drawingId", args.drawingId).eq("elementId", elementId),
        )
        .unique();

      if (existing) {
        await ctx.db.delete(existing._id);
      }
    }
    if (args.elementIds.length > 0) await touchDrawing(ctx, args.drawingId);
  },
});

const PURGE_BATCH = 200;

/**
 * Delete a drawing's shapes in batches. Called by `deleteDrawing`; a drawing
 * with thousands of shapes would otherwise exceed one mutation's limits and
 * never be deletable.
 */
export const purgeDrawingShapes = internalMutation({
  args: { drawingId: v.id("drawings") },
  handler: async (ctx, args) => {
    const shapes = await ctx.db
      .query("shapes")
      .withIndex("by_drawingId", (q) => q.eq("drawingId", args.drawingId))
      .take(PURGE_BATCH);

    for (const shape of shapes) {
      await ctx.db.delete(shape._id);
    }
    if (shapes.length === PURGE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.shapes.purgeDrawingShapes, {
        drawingId: args.drawingId,
      });
    }
  },
});
