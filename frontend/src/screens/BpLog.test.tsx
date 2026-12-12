import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor, fireEvent } from "../test/utils";
import { toast } from "sonner";
import { BpLog } from "./BpLog";
import { api } from "../api/client";
import * as auth from "../lib/auth";

vi.mock("../api/client");
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const PEOPLE = [
  { id: 1, name: "Dad", slug: "dad", color: "#1f6feb" },
  { id: 2, name: "Mom", slug: "mom", color: "#a371f7" },
];

beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(toast.success).mockClear();
  (api.get as any) = vi.fn().mockImplementation((url: string) =>
    Promise.resolve(url === "/api/people" ? PEOPLE : { readings: [], target: null }),
  );
  (api.post as any) = vi.fn().mockResolvedValue({ id: 77 });
  (api.delete as any) = vi.fn().mockResolvedValue({ ok: true });
});

describe("BpLog entry", () => {
  it("starts empty with Save disabled", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 5, role: "parent", person_id: 2 } } as any);
    render(<BpLog />);
    await screen.findByRole("button", { name: /You/ });
    expect((screen.getByLabelText("Top (systolic)") as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("button", { name: "Save reading" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("names values and person, saves, then Undo deletes the reading", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 5, role: "parent", person_id: 2 } } as any);
    render(<BpLog />);
    await screen.findByRole("button", { name: /You/ });
    fireEvent.change(screen.getByLabelText("Top (systolic)"), { target: { value: "158" } });
    fireEvent.change(screen.getByLabelText("Bottom (diastolic)"), { target: { value: "94" } });
    fireEvent.click(screen.getByRole("button", { name: "Save 158/94 for you" }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/people/2/bp", { systolic: 158, diastolic: 94, pulse: null }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect((screen.getByLabelText("Top (systolic)") as HTMLInputElement).value).toBe("");

    const [msg, opts] = vi.mocked(toast.success).mock.calls[0] as [string, any];
    expect(msg).toBe("Saved 158/94 for you");
    opts.action.onClick();
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/api/bp/77"));
  });

  it("keeps Save off for an implausible number", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 9, role: "admin", person_id: null } } as any);
    render(<BpLog />);
    await screen.findByRole("button", { name: /Dad/ });
    fireEvent.change(screen.getByLabelText("Top (systolic)"), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText("Bottom (diastolic)"), { target: { value: "94" } });
    expect(screen.getByText(/Check this number/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save reading" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("offers Delete to a parent only on readings they logged", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 5, role: "parent", person_id: 2 } } as any);
    (api.get as any) = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(url === "/api/people" ? PEOPLE : {
        target: null,
        readings: [
          { id: 1, systolic: 130, diastolic: 80, pulse: null, taken_at: "2026-12-11T09:00:00", note: null, status: null, recorded_by: 5 },
          { id: 2, systolic: 140, diastolic: 85, pulse: null, taken_at: "2026-12-10T09:00:00", note: null, status: null, recorded_by: 9 },
        ],
      }),
    );
    render(<BpLog />);
    expect(await screen.findByRole("button", { name: "Delete reading 130/80" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete reading 140/85" })).toBeNull();
  });
});
