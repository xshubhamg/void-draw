import { defineSchema, defineTable } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { v } from "convex/values";

const applicationTables = {
  drawings: defineTable({
    name: v.string(),
    ownerId: v.union(v.id("users"), v.null()),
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
    // Millisecond timestamp of the last content or metadata change. Optional so
    // drawings created before it existed stay valid.
    updatedAt: v.optional(v.number()),
  }).index("by_ownerId", ["ownerId"]),

  shapes: defineTable({
    drawingId: v.id("drawings"),
    elementId: v.string(), // The client-side random ID
    type: v.string(),
    data: v.any(), // Flexible shape data; includes the shape's z-order (`order`)
  }).index("by_drawingId", ["drawingId"])
    .index("by_drawingId_and_elementId", ["drawingId", "elementId"]),
};

export default defineSchema({
  ...authTables,
  ...applicationTables,
});
