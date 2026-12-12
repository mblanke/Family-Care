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

  it("shows the 7-day strip and a positive streak line", async () => {
    (api.get as any) = vi.fn().mockImplementation((url: string) => {
      if (url.includes("med-adherence")) {
        return Promise.resolve({
          days: [
            { on: "2026-06-20", due: 2, taken: 0 },
            { on: "2026-06-21", due: 2, taken: 1 },
            { on: "2026-06-22", due: 2, taken: 2 },
            { on: "2026-06-23", due: 2, taken: 2 },
            { on: "2026-06-24", due: 2, taken: 2 },
            { on: "2026-06-25", due: 2, taken: 2 },
            { on: "2026-06-26", due: 2, taken: 1 }, // today, in progress — doesn't break the streak
          ],
        });
      }
      return Promise.resolve(DAY);
    });
    render(<PillboxToday personId={1} />);
    await waitFor(() => screen.getByText(/4 days in a row/i));
    expect(screen.getByRole("img", { name: "Pills fully taken on 4 of the last 7 days" })).toBeTruthy();
  });

  it("lists the pills in each slot", async () => {
    (api.get as any) = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith("/medications")
          ? { regimen: [{ name: "Amlodipine", dose: "5 mg", times: { morning: 1 }, prn: false, active: true }], history: [] }
          : DAY,
      ),
    );
    render(<PillboxToday personId={1} />);
    await screen.findByText("Amlodipine 5 mg");
    expect(screen.getByRole("button", { name: /Breakfast pills \(Amlodipine 5 mg\), not yet taken/ })).toBeTruthy();
  });

  it("ignores a repeat tap within a second (no instant unmark)", async () => {
    render(<PillboxToday personId={1} />);
    const btn = await screen.findByRole("button", { name: /Breakfast pills, not yet taken/i });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.delete).not.toHaveBeenCalled();
  });
});
