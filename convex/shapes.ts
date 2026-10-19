import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export const getShapes = query({
  args: { drawingId: v.id("drawings") },
  handler: async (ctx, args) => {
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

export const saveShape = mutation({
  args: {
    drawingId: v.id("drawings"),
    elementId: v.string(),
    type: v.string(),
    data: v.any(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthorized: Must be logged in to save shapes");

    const drawing = await ctx.db.get(args.drawingId);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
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

export const saveShapes = mutation({
  args: {
    drawingId: v.id("drawings"),
    shapes: v.array(
      v.object({
        elementId: v.string(),
        type: v.string(),
        data: v.any(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthorized: Must be logged in to save shapes");

    const drawing = await ctx.db.get(args.drawingId);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
    }

    const results = [];
    for (const shape of args.shapes) {
      const existing = await ctx.db
        .query("shapes")
        .withIndex("by_drawingId_and_elementId", (q) =>
          q.eq("drawingId", args.drawingId).eq("elementId", shape.elementId)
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
    return results;
  },
});

export const deleteShapes = mutation({
  args: {
    drawingId: v.id("drawings"),
    elementIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthorized: Must be logged in to delete shapes");

    const drawing = await ctx.db.get(args.drawingId);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
    }

    for (const elementId of args.elementIds) {
      const existing = await ctx.db
        .query("shapes")
        .withIndex("by_drawingId_and_elementId", (q) =>
          q.eq("drawingId", args.drawingId).eq("elementId", elementId)
        )
        .unique();

      if (existing) {
        await ctx.db.delete(existing._id);
      }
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
    if (!userId) throw new Error("Unauthorized: Must be logged in to delete shapes");

    const drawing = await ctx.db.get(args.drawingId);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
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
    if (!userId) throw new Error("Unauthorized: Must be logged in to clear shapes");

    const drawing = await ctx.db.get(args.drawingId);
    if (!drawing) throw new Error("Drawing not found");

    if (drawing.ownerId !== userId) {
      throw new Error("Unauthorized: You do not own this drawing");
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
