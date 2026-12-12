import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Wounds, WarningBox, numOrNull, woundTitle, localIso } from "./Wounds";

const role = { current: "family" as "admin" | "family" | "parent" };
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: { id: 1, role: role.current, person_id: 1 } }) }));

vi.mock("../lib/personPicker", () => ({
  usePersonPicker: () => ({ people: [{ id: 1, name: "Dad", slug: "dad", color: "#1f6feb" }], selected: 1, picker: null }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const get = vi.fn();
const post = vi.fn();
vi.mock("../api/client", () => ({
  api: { get: (p: string) => get(p), post: (p: string, b: unknown) => post(p, b), put: vi.fn() },
}));

const WOUND = { id: 7, person_id: 1, site: "sole, under big toe", laterality: "right", first_noticed: null,
  cause: null, care_plan: "Foam dressing", status: "open", healed_at: null, created_at: "2026-11-01T09:00:00" };
const SIGNS = [
  { key: "fever_chills", label: "Fever over 38 °C, or chills", level: "emergency" },
  { key: "redness_over_2cm", label: "Redness more than 2 cm from the wound edge", level: "same_day" },
];
const CONTACTS = [
  { id: 1, name: "Wound clinic", phone: "555-0100", person_id: null, is_emergency: false },
  { id: 2, name: "Neighbour", phone: "555-0199", person_id: 2, is_emergency: false },
];
const NONE = { level: "none", message: null, reasons: [] };

beforeEach(() => {
  get.mockReset(); post.mockReset();
  get.mockImplementation((p: string) => Promise.resolve(
    p === "/api/people" ? [{ id: 1, name: "Dad", slug: "dad", color: "#1f6feb" }]
    : p === "/api/people/1/wounds" ? [WOUND]
    : p === "/api/wounds/signs" ? SIGNS
    : p === "/api/contacts" ? CONTACTS
    : { wound: WOUND, entries: [] }));
});

describe("helpers", () => {
  it("parses numbers leniently and refuses junk", () => {
    expect(numOrNull("")).toBeNull();
    expect(numOrNull(" 2,5 ")).toBe(2.5);
    expect(numOrNull("abc")).toBeNull();
  });
  it("formats local wall-clock time without a zone", () => {
    expect(localIso(new Date(2026, 10, 5, 9, 7, 3))).toBe("2026-11-05T09:07:03");
  });
  it("titles a wound with its side", () => {
    expect(woundTitle({ site: "heel", laterality: "left" })).toBe("Left heel");
    expect(woundTitle({ site: "back", laterality: "na" })).toBe("back");
  });
});

describe("WarningBox", () => {
  it("renders nothing when no sign is ticked", () => {
    const { container } = render(<WarningBox flags={NONE as never} contacts={[]} />);
    expect(container.innerHTML).toBe("");
  });
  it("shows the fixed wording, the reasons and 911 for emergencies", () => {
    render(<WarningBox flags={{ level: "emergency", message: "Get emergency care now for:", reasons: ["Fever"] }} contacts={CONTACTS} />);
    expect(screen.getByRole("alert").textContent).toContain("Get emergency care now for:");
    expect(screen.getByText("Fever")).toBeTruthy();
    expect(screen.getByText(/Call 911/).getAttribute("href")).toBe("tel:911");
  });
});

describe("Wounds", () => {
  it("saves an entry and shows the same-day wording with the care contact", async () => {
    role.current = "family";
    post.mockResolvedValue({ id: 3, flags: { level: "same_day", message: "These are signs to report to the wound-care team today:",
      reasons: ["Redness more than 2 cm from the wound edge"] } });
    render(<Wounds />);
    fireEvent.click(await screen.findByRole("button", { name: /Add entry/ }));
    fireEvent.change(screen.getByLabelText(/Length \(cm\)/), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText(/Width \(cm\)/), { target: { value: "1.5" } });
    fireEvent.click(screen.getByLabelText("Redness more than 2 cm from the wound edge"));
    fireEvent.click(screen.getByRole("button", { name: /Save entry/ }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][0]).toBe("/api/wounds/7/entries");
    expect(post.mock.calls[0][1].recorded_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/);
    expect(post.mock.calls[0][1]).toMatchObject({ length_cm: 2, width_cm: 1.5, signs: ["redness_over_2cm"], source: "caregiver", depth_cm: null,
      // Nothing ticked or chosen is "not recorded", never "no".
      odour: null, redness: null, warmth: null, swelling: null, maceration: null, offloading_worn: null });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("report to the wound-care team today");
    expect(alert.textContent).toContain("Wound clinic");
    expect(alert.textContent).not.toContain("Neighbour");   // another person's contact
    expect(alert.textContent).not.toContain("Call 911");
  });

  it("records offloading only when someone answers, and a tick as yes", async () => {
    role.current = "admin";
    post.mockResolvedValue({ id: 4, flags: { level: "none", message: null, reasons: [] } });
    render(<Wounds />);
    fireEvent.click(await screen.findByRole("button", { name: /Add entry/ }));
    fireEvent.change(screen.getByLabelText(/Offloading boot/), { target: { value: "no" } });
    fireEvent.click(screen.getByLabelText("Swelling"));
    fireEvent.click(screen.getByRole("button", { name: /Save entry/ }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][1]).toMatchObject({ offloading_worn: false, swelling: true, warmth: null });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("will not save an entry when the warning-sign list failed to load", async () => {
    role.current = "admin";
    get.mockImplementation((p: string) => p === "/api/wounds/signs" ? Promise.reject(new Error("500"))
      : Promise.resolve(p === "/api/people" ? [{ id: 1, name: "Dad", slug: "dad", color: "#1f6feb" }]
        : p === "/api/people/1/wounds" ? [WOUND] : p === "/api/contacts" ? [] : { wound: WOUND, entries: [] }));
    render(<Wounds />);
    fireEvent.click(await screen.findByRole("button", { name: /Add entry/ }));
    expect(screen.getByRole("alert").textContent).toContain("Couldn’t load this"); // retry card
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
    expect((screen.getByRole("button", { name: /Save entry/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps a typed draft when the form is closed by leaving, and drops it on Cancel", async () => {
    role.current = "admin";
    sessionStorage.clear();
    const first = render(<Wounds />);
    fireEvent.click(await screen.findByRole("button", { name: /Add entry/ }));
    fireEvent.change(screen.getByLabelText(/Length \(cm\)/), { target: { value: "2.5" } });
    first.unmount();
    render(<Wounds />);
    fireEvent.click(await screen.findByRole("button", { name: /Add entry/ }));
    expect((screen.getByLabelText(/Length \(cm\)/) as HTMLInputElement).value).toBe("2.5");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(await screen.findByRole("button", { name: /Add entry/ }));
    expect((screen.getByLabelText(/Length \(cm\)/) as HTMLInputElement).value).toBe("");
  });

  it("rounds a decimal pain score and rejects one out of range", async () => {
    role.current = "admin";
    post.mockResolvedValue({ id: 5, flags: { level: "none", message: null, reasons: [] } });
    render(<Wounds />);
    fireEvent.click(await screen.findByRole("button", { name: /Add entry/ }));
    fireEvent.change(screen.getByLabelText(/Pain 0–10/), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /Save entry/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("between 0 and 10");
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Pain 0–10/), { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: /Save entry/ }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][1].pain).toBe(3);
  });

  it("blocks a non-numeric measurement before calling the server", async () => {
    role.current = "admin";
    render(<Wounds />);
    fireEvent.click(await screen.findByRole("button", { name: /Add entry/ }));
    fireEvent.change(screen.getByLabelText(/Length \(cm\)/), { target: { value: "two" } });
    fireEvent.click(screen.getByRole("button", { name: /Save entry/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("Length must be a number");
    expect(post).not.toHaveBeenCalled();
  });

  it("is read-only for a parent and loads only their own wounds", async () => {
    role.current = "parent";
    render(<Wounds />);
    expect(await screen.findByText(/Care plan: Foam dressing/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Add entry/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Add wound/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Mark healed/ })).toBeNull();
    expect(get).toHaveBeenCalledWith("/api/people/1/wounds");
  });
});
