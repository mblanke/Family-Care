import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { WoundChart, areaSeries } from "./WoundChart";

describe("WoundChart", () => {
  it("orders entries oldest-first and skips ones without an area", () => {
    const s = areaSeries([
      { recorded_at: "2026-11-08T09:00:00", area_cm2: 1.5 },
      { recorded_at: "2026-11-05T09:00:00", area_cm2: null },
      { recorded_at: "2026-11-01T09:00:00", area_cm2: 3 },
    ]);
    expect(s.map(p => p.area_cm2)).toEqual([3, 1.5]);
  });

  it("asks for more data instead of drawing a one-point chart", () => {
    const { container, getByText } = render(<WoundChart entries={[{ recorded_at: "2026-11-01T09:00:00", area_cm2: 3 }]} />);
    expect(container.querySelector("svg")).toBeNull();
    expect(getByText(/once two entries/i)).toBeTruthy();
  });

  it("draws one neutral line with a point per entry and no colour coding", () => {
    const { container } = render(<WoundChart entries={[
      { recorded_at: "2026-11-01T09:00:00", area_cm2: 3 },
      { recorded_at: "2026-11-08T09:00:00", area_cm2: 1.5 },
    ]} />);
    expect(container.querySelectorAll("path").length).toBe(1);
    expect(container.querySelectorAll("circle").length).toBe(2);
    expect(container.querySelector("path")?.getAttribute("stroke")).toBe("currentColor");
  });
});
