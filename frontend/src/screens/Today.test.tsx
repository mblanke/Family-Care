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
  vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "family" } } as any);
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

  it("hides Picked up button for non-admin family", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "family" } } as any);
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

  it("gives a parent the pillbox and the check-in button", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 5, role: "parent", person_id: 2 } } as any);
    (api.get as any) = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/today") return Promise.resolve({ ...TODAY_EMPTY, checked_in_today: false });
      if (url.endsWith("/med-admin")) return Promise.resolve({ on: "2026-12-12", slots: [{ slot: "morning", due: true, taken: false }] });
      return Promise.resolve([]);
    });
    render(<Today />);
    expect(await screen.findByText("Today's pillbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: /doing fine today/i })).toBeTruthy();
    expect(screen.queryByText(/Appointments today/)).toBeNull();
  });

  it("parent mode shows only pills, check-in and call", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 5, role: "parent", person_id: 2 } } as any);
    (api.get as any) = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/today") return Promise.resolve({ ...TODAY_WITH_DATA, checked_in_today: false });
      if (url === "/api/contacts") return Promise.resolve([
        { id: 1, name: "Ambulance", role: "paramedics", phone: "911", address: null, notes: null, person_id: null, is_emergency: true },
        { id: 2, name: "Marc", role: "family", phone: "555-0100", address: null, notes: null, person_id: null, is_emergency: false },
        { id: 3, name: "Dr. Lee", role: "doctor", phone: "555-0200", address: null, notes: null, person_id: null, is_emergency: false },
      ]);
      return Promise.resolve([]);
    });
    render(<Today />);
    const marc = await screen.findByRole("link", { name: "Call Marc" });
    expect(marc.getAttribute("href")).toBe("tel:555-0100");
    expect(screen.getByRole("link", { name: /Call Ambulance, emergency/ }).getAttribute("href")).toBe("tel:911");
    expect(screen.queryByRole("link", { name: /Dr\. Lee/ })).toBeNull();
    expect(screen.getByRole("button", { name: /doing fine today/i })).toBeTruthy();
    // The family dashboard stays out of parent mode.
    expect(screen.queryByText(/Hydro/)).toBeNull();
    expect(screen.queryByText(/Werner/)).toBeNull();
    expect(screen.queryByText(/new note/i)).toBeNull();
  });

  it("parent mode explains an empty family list", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 5, role: "parent", person_id: 2 } } as any);
    (api.get as any) = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(url === "/api/today" ? { ...TODAY_EMPTY, checked_in_today: true } : []),
    );
    render(<Today />);
    expect(await screen.findByText(/No family numbers yet/)).toBeTruthy();
  });

  it("shows family the check-in status, not the button", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 9, role: "admin", person_id: null } } as any);
    (api.get as any) = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(url === "/api/today" ? { ...TODAY_EMPTY, checked_in_today: false } : []),
    );
    render(<Today />);
    expect(await screen.findByText(/No check-in from the parents yet today/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /doing fine today/i })).toBeNull();
    expect(screen.getByRole("button", { name: /To-dos open/ })).toBeTruthy();
  });
});
