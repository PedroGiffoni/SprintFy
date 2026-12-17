import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Board } from "./Tasks";
import { api } from "./api";
import type { Account, Supplier, Task } from "./types";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  api: vi.fn(),
}));

const ana: Supplier = {
  id: 11,
  name: "Ana do quadro",
  function: "Analista",
  user_id: 11,
  active: true,
};
const bruno: Supplier = {
  id: 22,
  name: "Bruno de outro quadro",
  function: "Analista",
  user_id: 22,
  active: true,
};
const account: Account = {
  id: 1,
  username: "admin",
  role: "admin",
  permissions: [],
  csrf: "test",
  active_board_id: 999,
};
const tasks: Task[] = [ana, bruno].map((supplier, index) => ({
  id: index + 1,
  title: `Card de ${supplier.name}`,
  description: "Descrição do card",
  activity_number: index + 1,
  status: "custom_blocked",
  priority: 2,
  due: null,
  supplier_id: supplier.id,
  sprint_id: null,
  estimated_minutes: 0,
  used_minutes: 0,
  hours_version: 0,
  approval: "pending",
  version: 1,
  fields: [],
  values: {},
}));
const columns = [
  {
    key: "backlog",
    title: "Backlog",
    is_system: true,
    category: "todo",
    view_order: 0,
  },
  {
    key: "custom_blocked",
    title: "Bloqueio",
    is_system: false,
    category: "in_progress",
    view_order: 1,
    wip_limit: 1,
  },
];
let scopedSuppliers: Supplier[];
let supplierError = false;

beforeEach(() => {
  scopedSuppliers = [ana];
  supplierError = false;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === "/boards/2/suppliers") {
      if (supplierError)
        throw new Error("Falha ao consultar profissionais do quadro");
      return scopedSuppliers;
    }
    if (path === "/board/columns") return columns;
    if (path.startsWith("/tasks?")) return tasks;
    return [];
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function renderBoard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const result = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Board
          query=""
          boardId={2}
          account={account}
          boardName="Quadro de teste"
          suppliers={[bruno]}
          run={async (action) => {
            await action();
          }}
          open={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { client, ...result };
}
function supplierSelect() {
  return screen.getByRole("combobox", { name: "Filtrar por profissional" });
}

describe("filtro de profissionais do quadro", () => {
  it("lista somente profissionais ativos vinculados ao quadro informado", async () => {
    scopedSuppliers = [
      ana,
      { ...ana, id: 33, name: "Profissional inativo", active: false },
    ];
    renderBoard();
    await within(supplierSelect()).findByRole("option", { name: ana.name });
    expect(api).toHaveBeenCalledWith("/boards/2/suppliers");
    expect(within(supplierSelect()).getAllByRole("option")).toHaveLength(2);
    expect(
      within(supplierSelect()).queryByRole("option", { name: bruno.name }),
    ).not.toBeInTheDocument();
    expect(
      within(supplierSelect()).queryByRole("option", {
        name: "Profissional inativo",
      }),
    ).not.toBeInTheDocument();
  });
  it("mantém apenas Todos quando o quadro não tem profissionais", async () => {
    scopedSuppliers = [];
    const { client } = renderBoard();
    await waitFor(() =>
      expect(client.getQueryState(["board-suppliers", 2])?.status).toBe(
        "success",
      ),
    );
    expect(
      within(supplierSelect())
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Profissional: Todos"]);
  });
  it("não usa a lista global quando a consulta do quadro falha", async () => {
    supplierError = true;
    const { client } = renderBoard();
    await waitFor(() =>
      expect(client.getQueryState(["board-suppliers", 2])?.status).toBe(
        "error",
      ),
    );
    expect(
      within(supplierSelect())
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Profissional: Todos"]);
    expect(
      within(supplierSelect()).queryByRole("option", { name: bruno.name }),
    ).not.toBeInTheDocument();
  });
  it("limpa o filtro quando o vínculo selecionado deixa de existir após atualização", async () => {
    const { client } = renderBoard();
    await within(supplierSelect()).findByRole("option", { name: ana.name });
    await screen.findByRole("button", { name: tasks[0].title });
    fireEvent.change(supplierSelect(), { target: { value: String(ana.id) } });
    expect(supplierSelect()).toHaveValue(String(ana.id));
    expect(
      screen.queryByRole("button", { name: tasks[1].title }),
    ).not.toBeInTheDocument();
    scopedSuppliers = [];
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["board-suppliers", 2] });
    });
    await waitFor(() => expect(supplierSelect()).toHaveValue(""));
    expect(within(supplierSelect()).getAllByRole("option")).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: tasks[0].title }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: tasks[1].title }),
    ).toBeInTheDocument();
  });
});

describe("contagem do Kanban sem WIP", () => {
  it("mostra apenas a contagem de cards mesmo quando a API envia limite antigo", async () => {
    const { container } = renderBoard();
    const title = await screen.findByRole("button", {
      name: "Bloqueio",
    });
    const header = title.closest("header")!;
    await waitFor(() =>
      expect(
        within(header).getByLabelText("2 cards visíveis"),
      ).toHaveTextContent("2"),
    );
    expect(header).not.toHaveTextContent("2/1");
    expect(container).not.toHaveTextContent(/\bWIP\b/i);
    expect(
      screen.queryByLabelText(/limite.*(?:WIP|trabalho)/i),
    ).not.toBeInTheDocument();
    expect(
      container.querySelector(".kanban-column-wip, .wip-exceeded, .wip-over"),
    ).toBeNull();
  });

  it("exibe a data de início da atividade visivelmente dentro do card na coluna", async () => {
    const previousTasks = tasks.map((t) => ({ ...t }));
    tasks[0] = { ...tasks[0], planned_start: "2026-12-10", due: "2026-12-20" };
    try {
      const { container } = renderBoard();
      await screen.findByRole("button", { name: tasks[0].title });
      const startBadge = container.querySelector(".kanban-start-date");
      expect(startBadge).not.toBeNull();
      expect(startBadge).toHaveTextContent("Início 10/12/2026");
      expect(container).toHaveTextContent("Prazo 20/12/2026");
    } finally {
      tasks.splice(0, tasks.length, ...previousTasks);
    }
  });
});
