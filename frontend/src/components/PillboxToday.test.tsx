import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor, fireEvent } from "../test/utils";
import { PillboxToday } from "./PillboxToday";
import { api } from "../api/client";

vi.mock("../api/client");

const DAY = {
  on: "2026-06-26",
  slots: [
    { slot: "morning", due: true, taken: false },
    { slot: "evening", due: true, taken: true },
  ],
};

beforeEach(() => {
  (api.get as any) = vi.fn().mockResolvedValue(DAY);
  (api.post as any) = vi.fn().mockResolvedValue(DAY);
  (api.delete as any) = vi.fn().mockResolvedValue(DAY);
});

describe("PillboxToday", () => {
  it("shows a button per scheduled slot with taken state", async () => {
    render(<PillboxToday personId={1} />);
    await waitFor(() => screen.getByRole("button", { name: /Breakfast pills, not yet taken/i }));
    expect(screen.getByRole("button", { name: /Dinner pills, taken/i })).toBeTruthy();
  });

  it("marks an untaken slot when tapped", async () => {
    render(<PillboxToday personId={1} />);
    const btn = await screen.findByRole("button", { name: /Breakfast pills, not yet taken/i });
    fireEvent.click(btn);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/people/1/med-admin", { slot: "morning" }),
    );
  });

  it("unmarks a taken slot when tapped", async () => {
    render(<PillboxToday personId={1} />);
    const btn = await screen.findByRole("button", { name: /Dinner pills, taken/i });
    fireEvent.click(btn);
    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith("/api/people/1/med-admin/evening"),
    );
  });

  it("renders nothing when no slots are scheduled", async () => {
    (api.get as any) = vi.fn().mockResolvedValue({ on: "2026-06-26", slots: [] });
    const { container } = render(<PillboxToday personId={1} />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container.querySelector("button")).toBeNull();
  });
});
