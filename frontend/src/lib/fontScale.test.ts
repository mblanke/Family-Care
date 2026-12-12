import { describe, it, expect, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { applyFontScale, scalesFor, useFontScale } from "./fontScale";
import { api } from "../api/client";
import * as auth from "./auth";

vi.mock("../api/client");

describe("scalesFor", () => {
  it("gives parents Standard and Large only", () => {
    expect(scalesFor("parent").map(([id]) => id)).toEqual(["normal", "large"]);
    expect(scalesFor("admin").map(([id]) => id)).toEqual(["compact", "normal", "large"]);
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

describe("useFontScale", () => {
  it("flips the size at once and puts it back if the save fails", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "parent", font_scale: "normal" }, refresh: vi.fn() } as any);
    let reject!: (e: Error) => void;
    (api.put as any) = vi.fn().mockReturnValue(new Promise((_, r) => { reject = r; }));
    const { result } = renderHook(() => useFontScale());
    act(() => { void result.current.setScale("large"); });
    await waitFor(() => expect(document.documentElement.classList.contains("text-large")).toBe(true));
    await act(async () => { reject(new Error("offline")); });
    await waitFor(() => expect(document.documentElement.classList.contains("text-large")).toBe(false));
    expect(result.current.label).toBe("Standard");
  });
});
