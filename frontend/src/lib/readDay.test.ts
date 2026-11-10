import { describe, it, expect } from "vitest";
import { composeDaySummary } from "./readDay";
import type { TodayData, Nudge } from "../api/types";

const BASE: TodayData = {
  appointments: [],
  rides_today: [],
  open_todos: [],
  upcoming_birthdays: [],
  new_notes_count: 0,
  bills_due: [],
  med_pickups_due: [],
  checked_in_today: false,
};

const NOW = new Date(2026, 6, 16, 9, 0);

describe("composeDaySummary", () => {
  it("narrates a calm empty day", () => {
    const s = composeDaySummary(BASE, [], NOW);
    expect(s).toMatch(/no appointments today/i);
    expect(s).toMatch(/enjoy the calm/i);
  });

  it("reads appointments with time, place, and the claimed driver", () => {
    const data: TodayData = {
      ...BASE,
      appointments: [
        {
          appointment_id: 1, title: "Cardiology follow-up", start: "2026-07-16T14:00:00",
          end: null, location: "Dr. Lee Clinic", person_id: 1, for_both: false,
          needs_ride: true, notes: null, driver_user_id: 3, driver_name: "Ann",
        },
      ],
    };
    const s = composeDaySummary(data, [], NOW);
    expect(s).toMatch(/one appointment/i);
    expect(s).toMatch(/2:00 pm, Cardiology follow-up at Dr. Lee Clinic/i);
    expect(s).toMatch(/Ann is driving/);
  });

  it("mentions unclaimed rides and due pills", () => {
    const data: TodayData = {
      ...BASE,
      appointments: [
        {
          appointment_id: 1, title: "Physio", start: "2026-07-16T10:00:00", end: null,
          location: null, person_id: 2, for_both: false, needs_ride: true, notes: null,
          driver_user_id: null, driver_name: null,
        },
      ],
    };
    const nudges: Nudge[] = [
      { key: "m", kind: "meds_due", title: "Dad: Breakfast pills", body: "Dad hasn't checked off breakfast medications yet.", priority: 1, person_id: 1, deep_link: null },
    ];
    const s = composeDaySummary(data, nudges, NOW);
    expect(s).toMatch(/a ride is still needed/i);
    expect(s).toMatch(/Breakfast pills/);
  });
});
