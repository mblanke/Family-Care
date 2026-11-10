import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { useTabParam } from "./useTabParam";

const TABS = ["today", "meds", "bp"] as const;

function Harness() {
  const [tab, setTab] = useTabParam<(typeof TABS)[number]>(TABS, "today");
  return (
    <div>
      <span data-testid="tab">{tab}</span>
      <button onClick={() => setTab("meds")}>go meds</button>
    </div>
  );
}

afterEach(() => window.history.replaceState({}, "", "/"));

describe("useTabParam", () => {
  it("boots on the tab named in ?tab= (push-notification deep link)", () => {
    window.history.replaceState({}, "", "/?tab=meds");
    render(<Harness />);
    expect(screen.getByTestId("tab").textContent).toBe("meds");
  });

  it("falls back to the default for an unknown tab", () => {
    window.history.replaceState({}, "", "/?tab=nonsense");
    render(<Harness />);
    expect(screen.getByTestId("tab").textContent).toBe("today");
  });

  it("writes the tab to the URL and follows popstate (back button)", () => {
    window.history.replaceState({}, "", "/");
    render(<Harness />);

    fireEvent.click(screen.getByText("go meds"));
    expect(window.location.search).toBe("?tab=meds");
    expect(screen.getByTestId("tab").textContent).toBe("meds");

    // Simulate the browser back button restoring the previous URL.
    act(() => {
      window.history.replaceState({}, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByTestId("tab").textContent).toBe("today");
  });
});
