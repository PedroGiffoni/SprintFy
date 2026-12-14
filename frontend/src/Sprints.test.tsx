import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sprints } from "./Management";
import { api } from "./api";
import type { Run } from "./App";

vi.mock("./api", async (original) => ({ ...await original<typeof import("./api")>(), api: vi.fn() }));

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
      this.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
    }),
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) { this.open = false; }),
  });
  vi.mocked(api).mockResolvedValue({ ok: true });
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });
afterAll(() => {
  for (const [name, original] of [["showModal", originalShowModal], ["close", originalClose]] as const) {
    if (original) Object.defineProperty(HTMLDialogElement.prototype, name, original);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});

const row = { id: 19, name: "Sprint teste", starts: "2026-12-14", ends: "2026-12-28", objective: "", state: "planned", owner_id: 1, version: 2, color: "#9933ff" };
const run: Run = async (action) => { await action(); };

function renderSprints(customRun: Run = run) {
  return render(<Sprints rows={[row]} canManage canCreateAndDelete run={customRun} />);
}

function fillNewSprint() {
  fireEvent.change(screen.getByLabelText("Nome da sprint"), { target: { value: "Sprint nova" } });
  fireEvent.change(screen.getByLabelText("Cor da sprint"), { target: { value: "#22aa44" } });
  fireEvent.change(screen.getByLabelText("Data de início"), { target: { value: "2026-12-14" } });
  fireEvent.change(screen.getByLabelText("Data de término"), { target: { value: "2026-12-28" } });
}

describe("formulário flutuante de sprint", () => {
  it("abre a edição em diálogo modal com os valores atuais e salva a cor", async () => {
    renderSprints();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Editar sprint" }));
    const dialog = screen.getByRole("dialog", { name: "Editar sprint" });
    expect(dialog).toHaveAttribute("open");
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce();
    expect(within(dialog).getByLabelText("Nome da sprint")).toHaveValue(row.name);
    expect(within(dialog).getByLabelText("Nome da sprint")).toHaveFocus();
    expect(within(dialog).getByLabelText("Data de início")).toHaveValue(row.starts);
    expect(within(dialog).getByLabelText("Data de término")).toHaveValue(row.ends);
    const input = within(dialog).getByLabelText("Cor da sprint");
    expect(input).toHaveValue("#9933ff");
    fireEvent.change(input, { target: { value: "#22aa44" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar sprint" }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/sprints/19?expected_version=2", "PUT", expect.objectContaining({ color: "#22aa44" })));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("abre a criação em diálogo modal e envia a cor escolhida", async () => {
    renderSprints();
    fireEvent.click(screen.getByRole("button", { name: "+ Nova sprint" }));
    const dialog = screen.getByRole("dialog", { name: "Nova sprint" });
    expect(dialog).toHaveAttribute("open");
    expect(screen.getByLabelText("Nome da sprint")).toHaveValue("");
    expect(screen.getByLabelText("Cor da sprint")).toHaveValue("#005eb8");
    fillNewSprint();
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar sprint" }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/sprints", "POST", expect.objectContaining({ name: "Sprint nova", color: "#22aa44", starts: "2026-12-14", ends: "2026-12-28" })));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it.each(["Cancelar", "Fechar formulário da sprint", "Escape"])("fecha por %s sem gravar alterações", async (action) => {
    renderSprints();
    fireEvent.click(screen.getByRole("button", { name: "Editar sprint" }));
    const dialog = screen.getByRole("dialog", { name: "Editar sprint" });
    if (action === "Escape") fireEvent(dialog, new Event("cancel", { cancelable: true }));
    else fireEvent.click(within(dialog).getByRole("button", { name: action }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Editar sprint" })).toHaveFocus();
  });

  it("mantém os dados abertos se a API falhar", async () => {
    vi.mocked(api).mockRejectedValueOnce(new Error("Falha temporária"));
    const onError = vi.fn();
    renderSprints(async (action) => { try { await action(); } catch (error) { onError(error); } });
    fireEvent.click(screen.getByRole("button", { name: "Editar sprint" }));
    fireEvent.change(screen.getByLabelText("Cor da sprint"), { target: { value: "#22aa44" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar sprint" }));
    await waitFor(() => expect(onError).toHaveBeenCalledOnce());
    expect(screen.getByRole("dialog", { name: "Editar sprint" })).toHaveAttribute("open");
    expect(screen.getByLabelText("Cor da sprint")).toHaveValue("#22aa44");
    expect(screen.getByRole("alert")).toHaveTextContent("Falha temporária");
  });
});
