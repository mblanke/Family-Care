import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor } from "../test/utils";
import { Bills } from "./Bills";
import { api } from "../api/client";
import * as auth from "../lib/auth";

vi.mock("../api/client");
beforeEach(() => {
  vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "parent" } } as any);
  (api.get as any) = vi.fn().mockResolvedValue([
    {
      id: 1,
      name: "Hydro",
      holder: null,
      cadence: "monthly",
      month: null,
      due_day_start: 20,
      due_day_end: 23,
      active: true,
    },
  ]);
});

describe("Bills", () => {
  it("renders bill name, day label, and shows Add bill for admin but not for parent", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "admin" } } as any);
    render(<Bills />);
    await waitFor(() => screen.getByText("Hydro"));
    expect(screen.getByText(/20th–23rd/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /add bill/i })).toBeTruthy();
  });

  it("hides add control for parent", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "parent" } } as any);
    render(<Bills />);
    await waitFor(() => screen.getByText("Hydro"));
    expect(screen.queryByRole("button", { name: /add bill/i })).toBeNull();
  });
});
