import { describe, it, expect, vi, afterEach } from "vitest";
import { api, errorMessage, NETWORK_COPY } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("errorMessage", () => {
  it("maps status codes to plain copy", () => {
    expect(errorMessage(401, undefined)).toBe("Please sign in again");
    expect(errorMessage(403, "forbidden")).toBe("You don't have permission to do that");
    expect(errorMessage(404, "not_found")).toBe("That item no longer exists");
    expect(errorMessage(502, "Bad gateway upstream error")).toMatch(/family server had a problem/);
  });

  it("keeps a human-sentence detail but not a validation array", () => {
    expect(errorMessage(401, "Wrong username or password")).toBe("Wrong username or password");
    expect(errorMessage(422, [{ loc: ["body"], msg: "x" }])).toMatch(/try again/);
  });

  it("says the server can't be reached when fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(api.get("/api/x")).rejects.toThrow(NETWORK_COPY);
  });
});
