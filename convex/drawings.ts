import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export const getDrawing = query({
  args: { id: v.id("drawings") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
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
      defaultFont: v.union(v.literal("sans"), v.literal("serif"), v.literal("mono"), v.literal("handwritten")),
      defaultStrokeStyle: v.union(v.literal("solid"), v.literal("dashed"), v.literal("dotted")),
      backgroundPattern: v.union(v.literal("dots"), v.literal("lines"), v.literal("none")),
      autoSave: v.boolean(),
      theme: v.optional(v.union(v.literal("dark"), v.literal("light"))),
    }),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthorized: Must be logged in to create drawings");
    return await ctx.db.insert("drawings", {
      name: args.name,
      ownerId: userId,
      preferences: args.preferences,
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
        defaultFont: v.union(v.literal("sans"), v.literal("serif"), v.literal("mono"), v.literal("handwritten")),
        defaultStrokeStyle: v.union(v.literal("solid"), v.literal("dashed"), v.literal("dotted")),
        backgroundPattern: v.union(v.literal("dots"), v.literal("lines"), v.literal("none")),
        autoSave: v.boolean(),
        theme: v.optional(v.union(v.literal("dark"), v.literal("light"))),
      })
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthorized: Must be logged in to update drawings");
    
    const drawing = await ctx.db.get(args.id);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
    }

    const patch: any = {};
    if (args.name !== undefined) patch.name = args.name;
    if (args.preferences !== undefined) patch.preferences = args.preferences;

    await ctx.db.patch(args.id, patch);
  },
});

export const deleteDrawing = mutation({
  args: { id: v.id("drawings") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthorized: Must be logged in to delete drawings");

    const drawing = await ctx.db.get(args.id);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
    }

    // Delete all shapes associated with this drawing
    const shapes = await ctx.db
      .query("shapes")
      .withIndex("by_drawingId", (q) => q.eq("drawingId", args.id))
      .collect();

    for (const shape of shapes) {
      await ctx.db.delete(shape._id);
    }

    // Delete the drawing itself
    await ctx.db.delete(args.id);
  },
});
