import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor, fireEvent } from "../test/utils";
import { Notes } from "./Notes";
import { api } from "../api/client";
import * as auth from "../lib/auth";

vi.mock("../api/client");

const PEOPLE = [{ id: 1, name: "Mom", slug: "mom", color: "#a855f7" }];
const NOTES = [
  { id: 10, person_id: 1, author_user_id: 2, author_name: "Mom", body: "Ate lunch", created_at: "2026-06-24T12:00:00" },
  { id: 11, person_id: 1, author_user_id: 9, author_name: "Admin", body: "Refill Friday", created_at: "2026-06-24T10:00:00" },
];

beforeEach(() => {
  sessionStorage.clear();
  (api.delete as any) = vi.fn().mockResolvedValue({});
  (api.get as any) = vi.fn().mockImplementation((url: string) => {
    if (url === "/api/people") return Promise.resolve(PEOPLE);
    if (url === "/api/people/1/notes") return Promise.resolve(NOTES);
    return Promise.resolve([]);
  });
});

describe("Notes", () => {
  it("shows delete only for own note when viewer is parent (id=2)", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 2, role: "parent" } } as any);
    render(<Notes />);
    await waitFor(() => screen.getByText("Ate lunch"));
    expect(screen.getByRole("button", { name: "Delete note: Ate lunch" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete note: Refill Friday" })).toBeNull();
  });

  it("shows delete for all notes when viewer is admin (id=99)", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 99, role: "admin" } } as any);
    render(<Notes />);
    await waitFor(() => screen.getByText("Ate lunch"));
    expect(screen.getByRole("button", { name: "Delete note: Ate lunch" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete note: Refill Friday" })).toBeTruthy();
  });

  it("asks before deleting a note", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 99, role: "admin" } } as any);
    render(<Notes />);
    await waitFor(() => screen.getByText("Ate lunch"));
    fireEvent.click(screen.getByRole("button", { name: "Delete note: Ate lunch" }));
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/api/notes/10"));
  });
});
