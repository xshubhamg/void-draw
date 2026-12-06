import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";

export const getDrawing = query({
  args: { id: v.id("drawings") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const drawing = await ctx.db.get(args.id);
    // Never leak another user's drawing: treat it as missing.
    if (!drawing || drawing.ownerId !== userId) return null;
    return drawing;
  },
});

export const getDrawings = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    return await ctx.db
      .query("drawings")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", userId))
      .collect();
  },
});

export const createDrawing = mutation({
  args: {
    name: v.string(),
    preferences: v.object({
      showGrid: v.boolean(),
      gridSize: v.number(),
      snapToGrid: v.boolean(),
      defaultFont: v.union(
        v.literal("sans"),
        v.literal("serif"),
        v.literal("mono"),
        v.literal("handwritten"),
      ),
      defaultStrokeStyle: v.union(
        v.literal("solid"),
        v.literal("dashed"),
        v.literal("dotted"),
      ),
      backgroundPattern: v.union(
        v.literal("dots"),
        v.literal("lines"),
        v.literal("none"),
      ),
      autoSave: v.boolean(),
      theme: v.optional(v.union(v.literal("dark"), v.literal("light"))),
    }),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId)
      throw new Error("Unauthorized: Must be logged in to create drawings");
    return await ctx.db.insert("drawings", {
      name: args.name,
      ownerId: userId,
      preferences: args.preferences,
      updatedAt: Date.now(),
    });
  },
});

export const updateMetadata = mutation({
  args: {
    id: v.id("drawings"),
    name: v.optional(v.string()),
    preferences: v.optional(
      v.object({
        showGrid: v.boolean(),
        gridSize: v.number(),
        snapToGrid: v.boolean(),
        defaultFont: v.union(
          v.literal("sans"),
          v.literal("serif"),
          v.literal("mono"),
          v.literal("handwritten"),
        ),
        defaultStrokeStyle: v.union(
          v.literal("solid"),
          v.literal("dashed"),
          v.literal("dotted"),
        ),
        backgroundPattern: v.union(
          v.literal("dots"),
          v.literal("lines"),
          v.literal("none"),
        ),
        autoSave: v.boolean(),
        theme: v.optional(v.union(v.literal("dark"), v.literal("light"))),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId)
      throw new Error("Unauthorized: Must be logged in to update drawings");

    const drawing = await ctx.db.get(args.id);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
    }

    const patch: any = {};
    if (args.name !== undefined) patch.name = args.name;
    if (args.preferences !== undefined) patch.preferences = args.preferences;
    patch.updatedAt = Date.now();

    await ctx.db.patch(args.id, patch);
  },
});

export const deleteDrawing = mutation({
  args: { id: v.id("drawings") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId)
      throw new Error("Unauthorized: Must be logged in to delete drawings");

    const drawing = await ctx.db.get(args.id);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
    }

    // Delete the drawing itself, then purge its shapes in the background: a
    // large drawing has more shapes than one mutation may delete.
    await ctx.db.delete(args.id);
    await ctx.scheduler.runAfter(0, internal.shapes.purgeDrawingShapes, {
      drawingId: args.id,
    });
  },
});
