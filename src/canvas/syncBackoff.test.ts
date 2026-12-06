import { describe, expect, test } from "bun:test";
import { RETRY_BASE_MS, RETRY_MAX_MS, retryDelay } from "./syncBackoff";

describe("retryDelay", () => {
  test("waits one base interval before the first retry", () => {
    expect(retryDelay(1)).toBe(RETRY_BASE_MS);
  });

  test("doubles the delay each attempt", () => {
    expect(retryDelay(2)).toBe(2000);
    expect(retryDelay(3)).toBe(4000);
    expect(retryDelay(5)).toBe(16_000);
  });

  test("clamps so a long outage keeps a steady, gentle rate", () => {
    expect(retryDelay(6)).toBe(RETRY_MAX_MS);
    expect(retryDelay(100)).toBe(RETRY_MAX_MS);
  });

  test("treats zero, negative, and fractional attempts as the first", () => {
    expect(retryDelay(0)).toBe(RETRY_BASE_MS);
    expect(retryDelay(-3)).toBe(RETRY_BASE_MS);
    expect(retryDelay(1.7)).toBe(RETRY_BASE_MS);
  });
});
