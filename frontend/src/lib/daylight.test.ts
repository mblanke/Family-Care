import { describe, it, expect } from "vitest";
import { daypartFor } from "./daylight";

describe("daypartFor", () => {
  it("treats the small hours as night, not afternoon", () => {
    expect([0, 1, 4].map(daypartFor)).toEqual(["night", "night", "night"]);
    expect(daypartFor(5)).toBe("morning");
    expect(daypartFor(13)).toBe("afternoon");
    expect(daypartFor(19)).toBe("evening");
    expect(daypartFor(22)).toBe("night");
  });
});
