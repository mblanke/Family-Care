import { describe, it, expect } from "vitest";
import { applyFontScale, nextFontScale } from "./fontScale";

describe("nextFontScale", () => {
  it("cycles compact -> standard -> large -> compact", () => {
    expect(nextFontScale("compact")).toBe("normal");
    expect(nextFontScale("normal")).toBe("large");
    expect(nextFontScale("large")).toBe("compact");
  });
});

describe("applyFontScale", () => {
  it("sets exactly one size class and clears it for the standard size", () => {
    const root = document.createElement("html");
    applyFontScale("compact", root);
    expect(root.className).toBe("text-compact");
    applyFontScale("large", root);
    expect(root.className).toBe("text-large");
    applyFontScale("normal", root);
    expect(root.className).toBe("");
  });
});
