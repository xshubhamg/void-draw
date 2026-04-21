import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export const getDrawing = query({
  args: { id: v.id("drawings") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const createDrawing = mutation({
  args: {
    name: v.string(),
    preferences: v.object({
      showGrid: v.boolean(),
      gridSize: v.number(),
      snapToGrid: v.boolean(),
      defaultFont: v.string(),
      defaultStrokeStyle: v.string(),
      backgroundPattern: v.string(),
      autoSave: v.boolean(),
    }),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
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
        defaultFont: v.string(),
        defaultStrokeStyle: v.string(),
        backgroundPattern: v.string(),
        autoSave: v.boolean(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const drawing = await ctx.db.get(args.id);
    if (!drawing) throw new Error("Drawing not found");

    // Basic auth check: if ownerId is set, only that user can update
    if (drawing.ownerId && drawing.ownerId !== userId) {
      throw new Error("Unauthorized to update this drawing");
    }

    const patch: any = {};
    if (args.name !== undefined) patch.name = args.name;
    if (args.preferences !== undefined) patch.preferences = args.preferences;

    await ctx.db.patch(args.id, patch);
  },
});
