import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor } from "../test/utils";
import { Today } from "./Today";
import { api } from "../api/client";
import * as auth from "../lib/auth";

vi.mock("../api/client");

const TODAY_WITH_DATA = {
  appointments: [],
  rides_today: [],
  open_todos: [],
  upcoming_birthdays: [],
  new_notes_count: 2,
  bills_due: [{ id: 1, name: "Hydro", holder: null, next_due: "2026-06-22", day_label: "20th–23rd" }],
  med_pickups_due: [{ person_id: 1, person_name: "Werner", next_pickup: "2026-06-26" }],
};

const TODAY_EMPTY = {
  appointments: [],
  rides_today: [],
  open_todos: [],
  upcoming_birthdays: [],
  new_notes_count: 0,
  bills_due: [],
  med_pickups_due: [],
};

const PEOPLE: never[] = [];

beforeEach(() => {
  vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "parent" } } as any);
  (api.get as any) = vi.fn().mockImplementation((url: string) => {
    if (url === "/api/people") return Promise.resolve(PEOPLE);
    if (url === "/api/today") return Promise.resolve(TODAY_WITH_DATA);
    return Promise.resolve([]);
  });
  (api.post as any) = vi.fn().mockResolvedValue({});
});

describe("Today nudges", () => {
  it("renders bills nudge with name and day_label", async () => {
    render(<Today />);
    await waitFor(() => screen.getByText(/Hydro/));
    expect(screen.getByText(/Hydro/)).toBeTruthy();
    expect(screen.getByText(/20th–23rd/)).toBeTruthy();
  });

  it("renders pickup nudge with person name", async () => {
    render(<Today />);
    await waitFor(() => screen.getByText(/Werner/));
    expect(screen.getByText(/Werner/)).toBeTruthy();
  });

  it("renders new notes nudge", async () => {
    render(<Today />);
    await waitFor(() => screen.getByText(/2 new note/i));
    expect(screen.getByText(/2 new note/i)).toBeTruthy();
  });

  it("shows Picked up button for admin", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "admin" } } as any);
    render(<Today />);
    await waitFor(() => screen.getByText(/Werner/));
    expect(screen.getByRole("button", { name: /picked up/i })).toBeTruthy();
  });

  it("hides Picked up button for parent", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "parent" } } as any);
    render(<Today />);
    await waitFor(() => screen.getByText(/Werner/));
    expect(screen.queryByRole("button", { name: /picked up/i })).toBeNull();
  });

  it("hides bills section when bills_due is empty", async () => {
    (api.get as any) = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/people") return Promise.resolve(PEOPLE);
      if (url === "/api/today") return Promise.resolve(TODAY_EMPTY);
      return Promise.resolve([]);
    });
    render(<Today />);
    await waitFor(() => screen.getByText(/Nothing scheduled today/));
    expect(screen.queryByText(/Bills due soon/i)).toBeNull();
  });

  it("hides pickups section when med_pickups_due is empty", async () => {
    (api.get as any) = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/people") return Promise.resolve(PEOPLE);
      if (url === "/api/today") return Promise.resolve(TODAY_EMPTY);
      return Promise.resolve([]);
    });
    render(<Today />);
    await waitFor(() => screen.getByText(/Nothing scheduled today/));
    expect(screen.queryByText(/Pick up/i)).toBeNull();
  });

  it("hides notes nudge when new_notes_count is 0", async () => {
    (api.get as any) = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/people") return Promise.resolve(PEOPLE);
      if (url === "/api/today") return Promise.resolve(TODAY_EMPTY);
      return Promise.resolve([]);
    });
    render(<Today />);
    await waitFor(() => screen.getByText(/Nothing scheduled today/));
    expect(screen.queryByText(/new note/i)).toBeNull();
  });
});
