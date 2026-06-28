import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent } from "@testing-library/react";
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
      next_due: "2026-07-20",
      paid: false,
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

  it("admin can check off a bill as paid", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "admin" } } as any);
    (api.post as any) = vi.fn().mockResolvedValue({});
    render(<Bills />);
    await waitFor(() => screen.getByText("Hydro"));
    fireEvent.click(screen.getByRole("checkbox", { name: /mark hydro paid/i }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/bills/1/paid", { paid: true }),
    );
  });

  it("does not show the paid checkbox for parent", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "parent" } } as any);
    render(<Bills />);
    await waitFor(() => screen.getByText("Hydro"));
    expect(screen.queryByRole("checkbox", { name: /mark hydro paid/i })).toBeNull();
  });
});
