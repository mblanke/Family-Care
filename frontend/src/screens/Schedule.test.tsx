import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor } from "../test/utils";
import { Schedule } from "./Schedule";
import { api } from "../api/client";

vi.mock("../api/client");

const WEEK: import("../api/types").WeekData = {
  week_start: "2026-06-22",
  days: [
    { date: "2026-06-22", appointments: [
      { appointment_id: 1, title: "Soccer practice", start: "2026-06-22T15:00:00",
        end: "2026-06-22T16:00:00", location: "Field", person_id: 2, for_both: false,
        needs_ride: true, notes: null, driver_user_id: null, driver_name: null },
    ]},
    { date: "2026-06-23", appointments: [] },
    { date: "2026-06-24", appointments: [] },
    { date: "2026-06-25", appointments: [] },
    { date: "2026-06-26", appointments: [] },
    { date: "2026-06-27", appointments: [] },
    { date: "2026-06-28", appointments: [] },
  ],
  driver_runs: [
    { appointment_id: 1, title: "Soccer practice", start: "2026-06-22T15:00:00",
      end: "2026-06-22T16:00:00", location: "Field", person_id: 2, for_both: false,
      needs_ride: true, notes: null, driver_user_id: null, driver_name: null },
  ],
};

beforeEach(() => {
  (api.get as ReturnType<typeof vi.fn>) = vi.fn().mockResolvedValue(WEEK);
});

describe("Schedule", () => {
  it("renders the driver roll-up listing ride-needed runs", async () => {
    render(<Schedule canEdit={false} />);
    await waitFor(() => screen.getByText(/driving this week/i));
    expect(screen.getByText("Soccer practice")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /i.ll drive/i })).toBeNull(); // read-only for parents
  });

  it("lets an editor claim a ride and shows the claimed driver", async () => {
    (api.post as ReturnType<typeof vi.fn>) = vi.fn().mockResolvedValue({ ok: true, driver_user_id: 3 });
    render(<Schedule canEdit />);
    const btns = await screen.findAllByRole("button", { name: /i.ll drive/i });
    btns[0].click();
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/appointments/1/ride-claim", { claim: true }),
    );
  });

  it("shows who is driving once claimed", async () => {
    const claimed = JSON.parse(JSON.stringify(WEEK));
    claimed.days[0].appointments[0].driver_name = "Ann";
    claimed.driver_runs[0].driver_name = "Ann";
    (api.get as ReturnType<typeof vi.fn>) = vi.fn().mockResolvedValue(claimed);
    render(<Schedule canEdit={false} />);
    await waitFor(() => expect(screen.getAllByText(/Ann is driving/).length).toBeGreaterThan(0));
  });
});
