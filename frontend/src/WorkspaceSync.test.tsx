import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkspaceSync } from "./WorkspaceSync";
import { api } from "./api";

vi.mock("./api", () => ({ api: vi.fn() }));
let changed = false;
const event = { id: 2, actor: "Ana", task_title: "Entrega", activity_number: 1, origin: "production", destination: "review" };
beforeEach(() => {
  vi.useFakeTimers();
  changed = false;
  vi.mocked(api).mockImplementation(async (path) => path.includes("after=1") && changed
    ? { cursor: 2, changed: true, statuses: [event], more: false }
    : { cursor: changed ? 2 : 1, changed: false, statuses: [], more: false });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });
async function mount(role = "admin") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(<QueryClientProvider client={client}><WorkspaceSync account={{ id: 1, role, username: role, permissions: [], csrf: "", active_board_id: 1 }} /></QueryClientProvider>);
  await act(async () => {});
  return invalidate;
}
for (const role of ["admin", "manager", "supplier"]) {
  it(`atualiza dados a cada 30s; aviso limitado por perfil: ${role}`, async () => {
    const invalidate = await mount(role);
    changed = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Ana moveu/)).toBe(role === "supplier" ? null : screen.getByText(/Ana moveu/));
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(screen.queryAllByText(/Ana moveu/)).toHaveLength(role === "supplier" ? 0 : 1);
  });
}
it("não atualiza o quadro durante um arraste e aplica os dados após soltar", async () => {
  const invalidate = await mount();
  const drag = document.createElement("div");
  drag.dataset.boardDragging = "true";
  document.body.append(drag);
  changed = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(invalidate).not.toHaveBeenCalled();
  drag.remove();
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(invalidate).toHaveBeenCalledTimes(1);
});
it("ao voltar para a página, atualiza os dados sem reapresentar avisos antigos", async () => {
  const invalidate = await mount();
  let visibility = "hidden";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility as DocumentVisibilityState);
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  changed = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  visibility = "visible";
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(invalidate).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Ana moveu/)).toBeNull();
  vi.restoreAllMocks();
});
it("preserva um formulário visível até a edição ser encerrada", async () => {
  const invalidate = await mount();
  const form = document.createElement("form");
  form.className = "card-editor";
  const field = document.createElement("input");
  field.value = "Rascunho que não foi salvo";
  form.append(field);
  document.body.append(form);
  vi.spyOn(form, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  changed = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(invalidate).not.toHaveBeenCalled();
  expect(field.value).toBe("Rascunho que não foi salvo");
  form.remove();
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(invalidate).toHaveBeenCalledTimes(1);
});
it("tenta novamente após falha ao atualizar os dados, sem perder a revisão", async () => {
  const invalidate = await mount();
  invalidate.mockRejectedValueOnce(new Error("Conexão interrompida"));
  changed = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(invalidate).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(29_000); });
  expect(invalidate).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(invalidate).toHaveBeenCalledTimes(2);
});
