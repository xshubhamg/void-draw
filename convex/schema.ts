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
      defaultFont: v.string(),
      defaultStrokeStyle: v.string(),
      backgroundPattern: v.string(),
      autoSave: v.boolean(),
    }),
  }).index("by_ownerId", ["ownerId"]),

  shapes: defineTable({
    drawingId: v.id("drawings"),
    elementId: v.string(), // The client-side random ID
    type: v.string(),
    data: v.any(), // Flexible shape data
  }).index("by_drawingId", ["drawingId"])
    .index("by_drawingId_and_elementId", ["drawingId", "elementId"]),
};

export default defineSchema({
  ...authTables,
  ...applicationTables,
});
