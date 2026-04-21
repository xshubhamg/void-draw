import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export const getShapes = query({
  args: { drawingId: v.id("drawings") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("shapes")
      .withIndex("by_drawingId", (q) => q.eq("drawingId", args.drawingId))
      .collect();
  },
});

export const saveShape = mutation({
  args: {
    drawingId: v.id("drawings"),
    elementId: v.string(),
    type: v.string(),
    data: v.any(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const drawing = await ctx.db.get(args.drawingId);
    if (!drawing) throw new Error("Drawing not found");

    // Basic auth check: if ownerId is set, only that user can update
    if (drawing.ownerId && drawing.ownerId !== userId) {
      throw new Error("Unauthorized to update this drawing");
    }

    const existing = await ctx.db
      .query("shapes")
      .withIndex("by_drawingId_and_elementId", (q) =>
        q.eq("drawingId", args.drawingId).eq("elementId", args.elementId)
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        type: args.type,
        data: args.data,
      });
      return existing._id;
    } else {
      return await ctx.db.insert("shapes", {
        drawingId: args.drawingId,
        elementId: args.elementId,
        type: args.type,
        data: args.data,
      });
    }
  },
});

export const deleteShape = mutation({
  args: {
    drawingId: v.id("drawings"),
    elementId: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const drawing = await ctx.db.get(args.drawingId);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId && drawing.ownerId !== userId) {
      throw new Error("Unauthorized to delete shapes in this drawing");
    }

    const existing = await ctx.db
      .query("shapes")
      .withIndex("by_drawingId_and_elementId", (q) =>
        q.eq("drawingId", args.drawingId).eq("elementId", args.elementId)
      )
      .unique();

    if (existing) {
      await ctx.db.delete(existing._id);
    }
  },
});

export const clearShapes = mutation({
  args: { drawingId: v.id("drawings") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const drawing = await ctx.db.get(args.drawingId);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId && drawing.ownerId !== userId) {
      throw new Error("Unauthorized to clear shapes in this drawing");
    }

    const shapes = await ctx.db
      .query("shapes")
      .withIndex("by_drawingId", (q) => q.eq("drawingId", args.drawingId))
      .collect();

    for (const shape of shapes) {
      await ctx.db.delete(shape._id);
    }
  },
});
