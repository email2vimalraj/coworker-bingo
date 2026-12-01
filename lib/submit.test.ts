import { describe, expect, it } from "vitest";
import { canSubmit, submitHint } from "./submit";

describe("canSubmit", () => {
  it("blocks partial cards only when the setting is on", () => {
    expect(canSubmit({ confirmed: 23, requiresFullCard: true })).toBe(false);
    expect(canSubmit({ confirmed: 24, requiresFullCard: true })).toBe(true);
    expect(canSubmit({ confirmed: 0, requiresFullCard: false })).toBe(true);
    expect(canSubmit({ confirmed: 3, requiresFullCard: undefined })).toBe(true);
  });
});

describe("submitHint", () => {
  it("shows confirmed progress while blocked", () => {
    expect(submitHint({ confirmed: 17, requiresFullCard: true })).toBe("Fill all 24 squares to submit · 17/24");
  });
  it("is null when submitting is allowed", () => {
    expect(submitHint({ confirmed: 24, requiresFullCard: true })).toBeNull();
    expect(submitHint({ confirmed: 2, requiresFullCard: false })).toBeNull();
  });
});
