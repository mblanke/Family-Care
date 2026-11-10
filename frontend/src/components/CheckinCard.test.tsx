import { describe, it, expect, vi } from "vitest";
import { renderWithClient as render, screen, waitFor } from "../test/utils";
import userEvent from "@testing-library/user-event";
import { CheckinCard } from "./CheckinCard";
import { api } from "../api/client";

vi.mock("../api/client");

describe("CheckinCard", () => {
  it("posts the check-in when tapped", async () => {
    (api.post as any) = vi.fn().mockResolvedValue({ ok: true });
    render(<CheckinCard checkedIn={false} />);
    await userEvent.click(screen.getByRole("button", { name: /we're doing fine/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/checkin"));
  });

  it("shows the calm confirmation once checked in", () => {
    render(<CheckinCard checkedIn={true} />);
    expect(screen.getByRole("status").textContent).toMatch(/checked in/i);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
