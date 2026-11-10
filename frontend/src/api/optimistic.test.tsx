// Optimistic-update behavior: the UI flips before the server answers,
// and rolls back if the server rejects.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor } from "../test/utils";
import userEvent from "@testing-library/user-event";
import { TodoScreen } from "../screens/TodoScreen";
import { api } from "../api/client";

vi.mock("../api/client");

const TODOS = [{ id: 1, text: "Water plants", done: false }];

beforeEach(() => {
  (api.get as any) = vi.fn().mockResolvedValue(TODOS);
});

describe("optimistic updates", () => {
  it("moves a todo to Done immediately, before the server responds", async () => {
    (api.post as any) = vi.fn().mockReturnValue(new Promise(() => {})); // never resolves

    render(<TodoScreen />);
    await waitFor(() => screen.getByText("Water plants"));
    await userEvent.click(screen.getByRole("checkbox", { name: /water plants/i }));

    // Server hasn't answered, yet the item already shows under Done.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Done" })).toBeTruthy());
  });

  it("rolls back when the server rejects", async () => {
    (api.post as any) = vi.fn().mockRejectedValue(new Error("nope"));

    render(<TodoScreen />);
    await waitFor(() => screen.getByText("Water plants"));
    await userEvent.click(screen.getByRole("checkbox", { name: /water plants/i }));

    // After the rejection the optimistic flip is undone — no Done section.
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Done" })).toBeNull());
  });
});
