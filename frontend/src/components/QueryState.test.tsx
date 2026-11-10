import { describe, it, expect, vi } from "vitest";
import { renderWithClient as render, screen, waitFor } from "../test/utils";
import userEvent from "@testing-library/user-event";
import { TodoScreen } from "../screens/TodoScreen";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { api } from "../api/client";

vi.mock("../api/client");

describe("read-error surfacing", () => {
  it("shows a retry card instead of an empty list when the read fails, and retries", async () => {
    (api.get as any) = vi
      .fn()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce([{ id: 1, text: "Buy stamps", done: false }]);

    render(<TodoScreen />);
    await waitFor(() => screen.getByRole("alert"));
    expect(screen.getByText("Couldn’t load this")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => screen.getByText("Buy stamps"));
  });
});

describe("AppErrorBoundary", () => {
  it("renders the calm fallback when a child throws", () => {
    const Boom = () => {
      throw new Error("render explosion");
    };
    // Silence React's expected error logging for this intentional throw.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    );
    spy.mockRestore();
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByRole("button", { name: /reload/i })).toBeTruthy();
  });
});
