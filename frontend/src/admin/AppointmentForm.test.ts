import { describe, it, expect } from "vitest";
import { buildBody, formFromOccurrence, saveRequest } from "./AppointmentForm";
import type { ApptForm } from "@/lib/schemas";

const OCC = {
  appointment_id: 1, title: "Cardiology", start: "2027-01-15T14:00:00", end: "2027-01-15T15:00:00",
  location: "Clinic", person_id: 1, for_both: false, needs_ride: true, notes: null,
  driver_user_id: null, driver_name: null, recurrence: "monthly" as const, recur_day: 15,
  series_start: "2026-10-15T14:00:00",
};
const anchor = { seriesStart: OCC.series_start, openedDate: "2027-01-15" };

describe("editing a recurring appointment", () => {
  it("keeps the series monthly and anchored to its first date", () => {
    const f = formFromOccurrence(OCC) as ApptForm;
    expect(f.monthly).toBe(true);
    const body = buildBody(f, anchor);
    expect(body.recurrence).toBe("monthly");
    expect(body.start).toBe("2026-10-15T14:00:00");
    expect(body.recur_day).toBe(15);
  });

  it("shifts the whole series when the date is changed, keeping earlier repeats", () => {
    const f = { ...(formFromOccurrence(OCC) as ApptForm), date: "2027-01-20" };
    const body = buildBody(f, anchor);
    expect(body.start).toBe("2026-10-20T14:00:00");
    expect(body.recur_day).toBe(20);
  });

  it("saves the opened date as a one-off when repeat is switched off", () => {
    const f = { ...(formFromOccurrence(OCC) as ApptForm), monthly: false };
    const body = buildBody(f, anchor);
    expect(body.recurrence).toBe("none");
    expect(body.start).toBe("2027-01-15T14:00:00");
    expect(body.recur_day).toBeNull();
  });
});

describe("just this date vs every month", () => {
  const f = { ...(formFromOccurrence(OCC) as ApptForm), title: "Cardiology (moved)", date: "2027-01-18" };
  const o = { apptId: 1, seriesStart: OCC.series_start, openedDate: "2027-01-15" };

  it("just this date moves the opened date out as a one-off", () => {
    const r = saveRequest(f, { ...o, scope: "one" });
    expect(r.url).toBe("/api/appointments/1/occurrences/2027-01-15");
    expect(r.method).toBe("put");
    expect(r.body.recurrence).toBe("none");
    expect(r.body.start).toBe("2027-01-18T14:00:00");
  });

  it("every month edits the series and keeps its anchor", () => {
    const r = saveRequest(f, { ...o, scope: "all" });
    expect(r.url).toBe("/api/appointments/1");
    expect(r.body.recurrence).toBe("monthly");
    expect(r.body.start).toBe("2026-10-18T14:00:00");
  });

  it("a new appointment is a plain create", () => {
    const r = saveRequest(f, { scope: "all" });
    expect(r).toMatchObject({ method: "post", url: "/api/appointments" });
  });
});
