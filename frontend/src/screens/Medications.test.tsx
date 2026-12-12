import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor, within } from "../test/utils";
import userEvent from "@testing-library/user-event";
import { Medications } from "./Medications";
import { api } from "../api/client";
import * as auth from "../lib/auth";

vi.mock("../api/client");
beforeEach(() => {
  vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "family" } } as any);
  (api.get as any) = vi.fn().mockImplementation((p: string) => {
    if (p === "/api/people") return Promise.resolve([{ id: 1, name: "Dad", slug: "dad", color: "#1f6feb" }]);
    if (p.includes("/medications")) return Promise.resolve({
      regimen: [{ id: 9, name: "Amlodipine", dose: "5 mg", slot: "morning", times: { morning: 1 }, purpose: "BP",
        prescriber: "Dr. Lee", prn: false, active: true, pack_pickup: null }],
      history: [{ id: 1, change_type: "added", summary: "Started Amlodipine 5 mg (morning)",
        reason: null, recorded_at: "2026-06-01T10:00:00", medication_id: 9 }],
    });
    return Promise.resolve([]);
  });
});

describe("Medications", () => {
  it("shows the not-medical-advice line and hides edit controls for family", async () => {
    render(<Medications />);
    await waitFor(() => expect(screen.getAllByText(/Amlodipine/).length).toBeGreaterThan(0));
    expect(screen.getByText(/not medical advice/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /change dose/i })).toBeNull();
  });

  it("lets the disclaimer be dismissed", async () => {
    render(<Medications />);
    await userEvent.click(await screen.findByRole("button", { name: /hide this note/i }));
    expect(screen.queryByText(/not medical advice/i)).toBeNull();
  });

  it("records a dose change through the dialog (never window.prompt)", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "admin" } } as any);
    const promptSpy = vi.spyOn(window, "prompt");
    (api.post as any) = vi.fn().mockResolvedValue({});

    render(<Medications />);
    await waitFor(() => expect(screen.getAllByText(/Amlodipine/).length).toBeGreaterThan(0));

    // Grid + stacked layouts both render a Dose button; either works.
    await userEvent.click(screen.getAllByRole("button", { name: "Change dose of Amlodipine" })[0]);
    const doseInput = await screen.findByLabelText("New dose");
    expect((doseInput as HTMLInputElement).value).toBe("5 mg"); // prefilled with current dose

    await userEvent.clear(doseInput);
    await userEvent.type(doseInput, "2.5 mg");
    await userEvent.type(screen.getByLabelText(/reason/i), "Dr. Lee reduced");
    await userEvent.click(screen.getByRole("button", { name: /record dose change/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/medications/9/dose", {
        new_dose: "2.5 mg",
        reason: "Dr. Lee reduced",
      }),
    );
    expect(promptSpy).not.toHaveBeenCalled();
  });

  it("requires the note text before recording a history note", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { role: "admin" } } as any);
    (api.post as any) = vi.fn().mockResolvedValue({});

    render(<Medications />);
    await waitFor(() => expect(screen.getAllByText(/Amlodipine/).length).toBeGreaterThan(0));

    await userEvent.click(screen.getByRole("button", { name: /add note/i }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add note" }));
    expect(within(dialog).getByRole("alert").textContent).toMatch(/write the note/i);
    expect(api.post).not.toHaveBeenCalled();
  });
});
