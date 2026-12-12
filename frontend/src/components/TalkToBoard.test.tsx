import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor, fireEvent } from "../test/utils";
import { TalkToBoard } from "./TalkToBoard";
import { api } from "../api/client";
import * as voice from "@/lib/voice";

vi.mock("../api/client");
vi.mock("@/lib/voice", async () => {
  const actual = await vi.importActual<typeof import("@/lib/voice")>("@/lib/voice");
  return { ...actual, speak: vi.fn(), listenOnce: vi.fn(), speechRecognitionSupported: vi.fn() };
});

beforeEach(() => {
  (api.post as any) = vi.fn();
});

describe("TalkToBoard", () => {
  it("confirms a write intent before executing it", async () => {
    (voice.speechRecognitionSupported as any).mockReturnValue(true);
    (voice.listenOnce as any).mockResolvedValue("log my blood pressure 130 over 80");
    (api.post as any) = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/voice/interpret")
        return Promise.resolve({
          action: "log_bp",
          params: { person_id: 1, systolic: 130, diastolic: 80 },
          confidence: 0.9,
          needs_confirmation: true,
          speak: "Log blood pressure 130 over 80 for Dad?",
        });
      if (url === "/api/voice/execute")
        return Promise.resolve({ ok: true, speak: "Logged 130 over 80 for Dad." });
      return Promise.resolve({});
    });

    render(<TalkToBoard />);
    fireEvent.click(screen.getByRole("button", { name: /tap and talk/i }));

    // confirmation appears, nothing executed yet
    await waitFor(() => screen.getByText(/Log blood pressure 130 over 80 for Dad\?/));
    expect(api.post).not.toHaveBeenCalledWith("/api/voice/execute", expect.anything());

    fireEvent.click(screen.getByRole("button", { name: /yes, do it/i }));
    await waitFor(() => screen.getByText(/Logged 130 over 80 for Dad\./));
    expect(api.post).toHaveBeenCalledWith("/api/voice/execute",
      { action: "log_bp", params: { person_id: 1, systolic: 130, diastolic: 80 } });
  });

  it("shows a typed fallback when speech is unsupported", async () => {
    (voice.speechRecognitionSupported as any).mockReturnValue(false);
    render(<TalkToBoard />);
    expect(await screen.findByLabelText(/Voice isn't available here/i)).toBeTruthy();
  });

  it("an example chip fills the box without sending; a not-understood answer stays neutral", async () => {
    (voice.speechRecognitionSupported as any).mockReturnValue(true);
    (api.post as any) = vi.fn().mockResolvedValue({
      action: "unknown", params: {}, confidence: 0, needs_confirmation: false, speak: "Sorry, I didn't get that.",
    });
    render(<TalkToBoard />);
    fireEvent.click(screen.getByRole("button", { name: /Add milk to the grocery list/ }));
    expect(api.post).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/Or type it/) as HTMLInputElement).value).toBe("Add milk to the grocery list");
    fireEvent.click(screen.getByRole("button", { name: "Send command" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/voice/interpret", { transcript: "Add milk to the grocery list" }));
    const status = await screen.findByRole("status");
    expect(status.className).toContain("text-foreground");
    expect(status.className).not.toContain("text-confirm");
  });
});
