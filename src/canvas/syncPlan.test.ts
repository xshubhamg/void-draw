import { describe, expect, test } from "bun:test";
import { planRestore } from "./syncPlan";
import { RectShape } from "./types";

function rect(id: string, x = 0): RectShape {
  return {
    id,
    type: "rect",
    color: "#fff",
    strokeWidth: 2,
    strokeStyle: "solid",
    rotation: 0,
    x,
    y: 0,
    width: 10,
    height: 10,
  };
}

describe("planRestore", () => {
  test("rewrites nothing when the snapshot matches by identity", () => {
    const a = rect("a");
    const b = rect("b", 20);
    expect(planRestore([a, b], [a, b])).toEqual({ save: [], remove: [] });
  });

  test("saves changed and added shapes only", () => {
    const a = rect("a");
    const movedA = rect("a", 5);
    const b = rect("b", 20);
    const plan = planRestore([a], [movedA, b]);
    expect(plan.save).toEqual([movedA, b]);
    expect(plan.remove).toEqual([]);
  });

  test("removes shapes that are not in the snapshot", () => {
    const a = rect("a");
    const b = rect("b", 20);
    expect(planRestore([a, b], [a])).toEqual({ save: [], remove: ["b"] });
  });

  test("a shape restored after a delete is a save, not a delete", () => {
    const a = rect("a");
    expect(planRestore([], [a])).toEqual({ save: [a], remove: [] });
  });
});
