import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sprints } from "./Management";
import { api } from "./api";

vi.mock("./api", async (original) => ({ ...await original<typeof import("./api")>(), api: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("configuração da cor da sprint", () => {
  it("mostra a cor atual ao editar e envia a alteração", async () => {
    vi.mocked(api).mockResolvedValue({ ok: true });
    const row = { id: 19, name: "Sprint teste", starts: "2026-12-14", ends: "2026-12-28", objective: "", state: "planned", owner_id: 1, version: 2, color: "#9933ff" };
    render(<Sprints rows={[row]} canManage canCreateAndDelete run={async (action) => { await action(); }} />);
    fireEvent.click(screen.getByRole("button", { name: "Editar sprint" }));
    const input = screen.getByLabelText("Cor da sprint");
    expect(input).toHaveValue("#9933ff");
    fireEvent.change(input, { target: { value: "#22aa44" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar sprint" }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/sprints/19?expected_version=2", "PUT", expect.objectContaining({ color: "#22aa44" })));
  });
});
