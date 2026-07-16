import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, act } from "@testing-library/react";
import { useIdleReturn } from "./useIdleReturn";

function Harness({ onIdle }: { onIdle: () => void }) {
  useIdleReturn(onIdle, 5);
  return <div>board</div>;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useIdleReturn", () => {
  it("fires after the idle window", () => {
    const onIdle = vi.fn();
    render(<Harness onIdle={onIdle} />);
    act(() => vi.advanceTimersByTime(5 * 60_000 + 10));
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("activity resets the timer", () => {
    const onIdle = vi.fn();
    render(<Harness onIdle={onIdle} />);
    act(() => vi.advanceTimersByTime(4 * 60_000));
    fireEvent.pointerDown(window);
    act(() => vi.advanceTimersByTime(4 * 60_000));
    expect(onIdle).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(65_000));
    expect(onIdle).toHaveBeenCalledTimes(1);
  });
});
