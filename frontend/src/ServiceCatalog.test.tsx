import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceCatalog, type CatalogService } from "./ServiceCatalog";
import { api } from "./api";

vi.mock("./api", () => ({ api: vi.fn() }));
const legacy: CatalogService = { id: -1, name: "Análise de dados", profile: "Analista", category: "Serviço especializado", complexity: "Média", scope: "Escopo preservado", deliverables: "Relatório", evidence: "Documento", acceptance: "Validação" };
let services: CatalogService[];
beforeEach(() => {
  services = [legacy];
  vi.mocked(api).mockReset();
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function (this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function (this: HTMLDialogElement) { this.open = false; } });
  vi.mocked(api).mockImplementation(async (_path, method, data) => {
    if (method === "POST") {
      const saved = { id: 1, ...data as Omit<CatalogService, "id"> };
      services = [...services, saved];
      return saved;
    }
    return services;
  });
});
afterEach(cleanup);

async function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["work-catalog"], { services: [legacy.name] });
  render(<QueryClientProvider client={client}><ServiceCatalog /></QueryClientProvider>);
  await screen.findByText(legacy.name);
  return client;
}

describe("catálogo de serviços", () => {
  it("preserva detalhes e permite buscar os serviços existentes", async () => {
    await setup();
    expect(screen.getByText("Escopo preservado")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar serviço"), { target: { value: "inexistente" } });
    expect(screen.getByText("Nenhum serviço corresponde aos filtros selecionados.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByText(legacy.name)).toBeInTheDocument();
  });
  it("cadastra pelo modal e atualiza a consulta usada pelos cards", async () => {
    const client = await setup();
    fireEvent.click(screen.getByRole("button", { name: "Novo serviço" }));
    const dialog = screen.getByRole("dialog", { name: "Novo serviço" });
    expect(within(dialog).getByLabelText("Nome do serviço")).toHaveFocus();
    fireEvent.change(within(dialog).getByLabelText("Nome do serviço"), { target: { value: "Qualidade dos dados" } });
    fireEvent.change(within(dialog).getByLabelText("Descrição / Escopo"), { target: { value: "Revisar dados" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar serviço" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api).toHaveBeenCalledWith("/catalog/services", "POST", expect.objectContaining({ name: "Qualidade dos dados", scope: "Revisar dados" }));
    expect(await screen.findByText("Qualidade dos dados")).toBeInTheDocument();
    expect(client.getQueryState(["work-catalog"])?.isInvalidated).toBe(true);
  });
  it("mantém o formulário preenchido após falha no cadastro", async () => {
    await setup();
    vi.mocked(api).mockRejectedValueOnce(new Error("Já existe um serviço cadastrado com esse nome."));
    fireEvent.click(screen.getByRole("button", { name: "Novo serviço" }));
    const dialog = screen.getByRole("dialog", { name: "Novo serviço" });
    fireEvent.change(within(dialog).getByLabelText("Nome do serviço"), { target: { value: legacy.name } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar serviço" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Já existe um serviço");
    expect(within(dialog).getByLabelText("Nome do serviço")).toHaveValue(legacy.name);
  });
});
