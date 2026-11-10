import { describe, it, expect } from "vitest";
import { formatTime, formatCountdown, formatDate, formatDateTime, formatDaysUntil } from "./format";

describe("formatTime", () => {
  it("renders a 12-hour time with am/pm", () => {
    expect(formatTime("2026-06-22T14:05:00")).toMatch(/2:05\s?pm/i);
  });
});

describe("formatCountdown", () => {
  const base = new Date("2026-06-24T10:00:00");

  it("shows 'in 35 min' for 35 minutes away", () => {
    expect(formatCountdown("2026-06-24T10:35:00", base)).toBe("in 35 min");
  });

  it("shows 'in 2 hr 20 min' for 140 minutes away", () => {
    expect(formatCountdown("2026-06-24T12:20:00", base)).toBe("in 2 hr 20 min");
  });

  it("shows 'starting now' for 0 minutes away", () => {
    expect(formatCountdown("2026-06-24T10:00:00", base)).toBe("starting now");
  });

  it("shows '20 min ago' for 20 minutes in the past", () => {
    expect(formatCountdown("2026-06-24T09:40:00", base)).toBe("20 min ago");
  });
});

describe("formatDate", () => {
  it("renders a full month name, day and year from a date-time", () => {
    expect(formatDate("2026-06-01T10:00:00")).toMatch(/June 1, 2026/);
  });
  it("accepts a bare date without shifting the day", () => {
    expect(formatDate("2026-06-01")).toMatch(/June 1, 2026/);
  });
});

describe("formatDateTime", () => {
  it("renders month, day and time without the year", () => {
    expect(formatDateTime("2026-09-24T08:10:00")).toMatch(/September 24, 8:10\s?am/i);
  });
});

describe("formatDaysUntil", () => {
  it("uses today and tomorrow for 0 and 1", () => {
    expect(formatDaysUntil(0)).toBe("today");
    expect(formatDaysUntil(1)).toBe("tomorrow");
    expect(formatDaysUntil(3)).toBe("in 3 days");
  });
});
