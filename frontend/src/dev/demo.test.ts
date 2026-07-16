// Demo-mode contract test: the fetch shim must keep serving every shape the
// screens actually read, or the shareable preview quietly breaks. These hit the
// patched window.fetch exactly like the app would.
import { describe, it, expect, beforeAll } from "vitest";
import { installDemo } from "./demo";

async function get(path: string) {
  const r = await fetch(path);
  return r.json();
}

beforeAll(() => {
  window.history.replaceState({}, "", "/?demo");
  installDemo();
});

describe("demo mode fetch shim", () => {
  it("serves a complete /api/today rollup (bills_due, pickups, notes count)", async () => {
    const t = await get("/api/today");
    expect(Array.isArray(t.appointments)).toBe(true);
    expect(Array.isArray(t.bills_due)).toBe(true);
    expect(Array.isArray(t.med_pickups_due)).toBe(true);
    expect(typeof t.new_notes_count).toBe("number");
  });

  it("serves /api/config with LLM/push off and weather mocked on", async () => {
    expect(await get("/api/config")).toEqual({
      voice_enabled: false,
      scan_enabled: false,
      push_enabled: false,
      vapid_public_key: "",
      weather_enabled: true,
    });
  });

  it("serves care feed nudges with deep links", async () => {
    const feed = await get("/api/care/feed");
    expect(feed.nudges.length).toBeGreaterThan(0);
    expect(feed.nudges[0].deep_link).toMatch(/tab=/);
  });

  it("pillbox is stateful: mark, read back, unmark", async () => {
    let day = await get("/api/people/1/med-admin");
    expect(day.slots.some((s: { slot: string }) => s.slot === "bedtime")).toBe(true);

    await fetch("/api/people/1/med-admin", { method: "POST", body: JSON.stringify({ slot: "bedtime" }) });
    day = await get("/api/people/1/med-admin");
    expect(day.slots.find((s: { slot: string }) => s.slot === "bedtime").taken).toBe(true);

    await fetch("/api/people/1/med-admin/bedtime", { method: "DELETE" });
    day = await get("/api/people/1/med-admin");
    expect(day.slots.find((s: { slot: string }) => s.slot === "bedtime").taken).toBe(false);
  });

  it("serves a 7-day adherence window ending today", async () => {
    const a = await get("/api/people/1/med-adherence?days=7");
    expect(a.days).toHaveLength(7);
    expect(a.days.every((d: { due: number }) => d.due >= 0)).toBe(true);
  });

  it("regimen rows carry the times map the med grid renders", async () => {
    const m = await get("/api/people/1/medications");
    for (const med of m.regimen) expect(typeof med.times).toBe("object");
  });

  it("bills list + paid toggle work", async () => {
    let bills = await get("/api/bills");
    expect(bills.length).toBeGreaterThan(0);
    const target = bills.find((b: { paid: boolean }) => !b.paid);
    await fetch(`/api/bills/${target.id}/paid`, { method: "POST", body: JSON.stringify({ paid: true }) });
    bills = await get("/api/bills");
    expect(bills.find((b: { id: number }) => b.id === target.id).paid).toBe(true);
  });

  it("notes are per-person and postable", async () => {
    await fetch("/api/people/2/notes", { method: "POST", body: JSON.stringify({ body: "Test note" }) });
    const notes = await get("/api/people/2/notes");
    expect(notes.some((n: { body: string }) => n.body === "Test note")).toBe(true);
    expect((await get("/api/people/1/notes")).some((n: { body: string }) => n.body === "Test note")).toBe(false);
  });

  it("med-pickups returns a list (admin meds screen prefill)", async () => {
    expect(Array.isArray(await get("/api/med-pickups"))).toBe(true);
  });

  it("check-in is stateful and reflected in /api/today", async () => {
    expect((await get("/api/today")).checked_in_today).toBe(false);
    await fetch("/api/checkin", { method: "POST" });
    expect((await get("/api/today")).checked_in_today).toBe(true);
  });

  it("serves weather and flags it enabled in config", async () => {
    expect((await get("/api/config")).weather_enabled).toBe(true);
    const w = await get("/api/weather");
    expect(typeof w.temp).toBe("number");
    expect(typeof w.condition).toBe("string");
  });

  it("ride claim is stateful across occurrence reads", async () => {
    await fetch("/api/appointments/1/ride-claim", { method: "POST", body: JSON.stringify({ claim: true }) });
    const t = await get("/api/today");
    const appt = t.appointments.find((a: { appointment_id: number }) => a.appointment_id === 1);
    if (appt) expect(appt.driver_name).toBeTruthy();
    const week = await get("/api/week");
    const run = week.driver_runs.find((a: { appointment_id: number }) => a.appointment_id === 1);
    expect(run.driver_name).toBeTruthy();
  });
});
