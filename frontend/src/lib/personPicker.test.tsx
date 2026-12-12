import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor, fireEvent } from "../test/utils";
import { usePersonPicker } from "./personPicker";
import { api } from "../api/client";
import * as auth from "./auth";

vi.mock("../api/client");

const PEOPLE = [
  { id: 1, name: "Dad", slug: "dad", color: "#1f6feb" },
  { id: 2, name: "Mom", slug: "mom", color: "#a371f7" },
];

function Probe() {
  const { selected, picker } = usePersonPicker();
  return (
    <div>
      {picker}
      <p data-testid="sel">{String(selected)}</p>
    </div>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  (api.get as any) = vi.fn().mockResolvedValue(PEOPLE);
});

describe("usePersonPicker", () => {
  it("starts a parent on their own record, labelled You", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 5, role: "parent", person_id: 2 } } as any);
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId("sel").textContent).toBe("2"));
    expect(screen.getByRole("button", { name: /You/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the pick across remounts (tab switches)", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 9, role: "admin", person_id: null } } as any);
    const first = render(<Probe />);
    await waitFor(() => expect(screen.getByTestId("sel").textContent).toBe("1"));
    fireEvent.click(screen.getByRole("button", { name: /Mom/ }));
    first.unmount();
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId("sel").textContent).toBe("2"));
  });
});
