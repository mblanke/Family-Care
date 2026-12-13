import { describe, it, expect, vi } from "vitest";
import { render, waitFor, act } from "@testing-library/react";
import { AuthProvider, useAuth } from "./auth";
import { api } from "../api/client";

vi.mock("../api/client");

describe("logout", () => {
  it("drops the signed-out user's drafts and person picks", async () => {
    (api.get as any) = vi.fn().mockResolvedValue({ user: { id: 7, role: "family" }, app_display_name: "Hub" });
    (api.post as any) = vi.fn().mockResolvedValue({ ok: true });
    sessionStorage.setItem("fh.wound.draft.7.3", "{}");
    sessionStorage.setItem("fh.person.7", "2");
    sessionStorage.setItem("other", "keep");
    let logout: () => Promise<void> = async () => {};
    function Grab() { logout = useAuth().logout; return null; }
    render(<AuthProvider><Grab /></AuthProvider>);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    await act(() => logout());
    expect(api.post).toHaveBeenCalledWith("/api/auth/logout");
    expect(sessionStorage.getItem("fh.wound.draft.7.3")).toBeNull();
    expect(sessionStorage.getItem("fh.person.7")).toBeNull();
    expect(sessionStorage.getItem("other")).toBe("keep");
  });
});
