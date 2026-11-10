import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor, fireEvent } from "../test/utils";
import { CareFeed } from "./CareFeed";
import { api } from "../api/client";

vi.mock("../api/client");

const FEED = {
  nudges: [
    { key: "meds:1:morning:2026-06-26", kind: "meds_due", title: "Dad: Breakfast pills",
      body: "Dad hasn't checked off breakfast medications yet.", priority: 1,
      person_id: 1, deep_link: "/?tab=meds" },
    { key: "bill:1:2026-06-28", kind: "bill_due", title: "Bill due: Hydro",
      body: "Hydro is due Jun 28.", priority: 4, person_id: null, deep_link: "/?tab=bills" },
  ],
};

beforeEach(() => {
  (api.get as any) = vi.fn().mockImplementation((url: string) => {
    if (url === "/api/care/feed") return Promise.resolve(FEED);
    return Promise.resolve([]);
  });
});

describe("CareFeed", () => {
  it("renders nudges with title and body", async () => {
    render(<CareFeed />);
    await waitFor(() => screen.getByText(/Breakfast pills/));
    expect(screen.getByText(/hasn't checked off breakfast/i)).toBeTruthy();
    expect(screen.getByText(/Bill due: Hydro/)).toBeTruthy();
  });

  it("navigates to a nudge's tab when tapped", async () => {
    const onNavigate = vi.fn();
    render(<CareFeed onNavigate={onNavigate} />);
    await waitFor(() => screen.getByText(/Breakfast pills/));
    fireEvent.click(screen.getByText(/Breakfast pills/));
    expect(onNavigate).toHaveBeenCalledWith("meds");
  });

  it("renders nothing when the feed is empty", async () => {
    (api.get as any) = vi.fn().mockResolvedValue({ nudges: [] });
    const { container } = render(<CareFeed />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container.querySelector("section")).toBeNull();
  });
});
