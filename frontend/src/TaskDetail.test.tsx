import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import type { Run } from "./App";
import { TaskDetail } from "./Tasks";
import type { Account, Supplier, Task } from "./types";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  api: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TaskDetail salvamento explícito", () => {
  const account: Account = {
    id: 1,
    username: "gestor@test.local",
    display_name: "Gestora Teste",
    role: "manager",
    permissions: ["create_tasks", "edit_tasks", "manage_sprints", "approve_hours"],
    csrf: "csrf-token",
    active_board_id: 2,
  };

  const suppliers: Supplier[] = [
    { id: 11, name: "Ana Silva", function: "Dev", user_id: 11, active: true },
  ];

  let currentTask: Task;

  beforeEach(() => {
    currentTask = {
      id: 50,
      activity_number: 50,
      title: "Configurar monitoramento",
      description: "Escopo inicial da atividade",
      report_os: "OS 07",
      report_project: "Portal",
      project_id: 10,
      report_service: "Desenvolvimento",
      status: "production",
      priority: 2,
      due: null,
      planned_start: null,
      supplier_id: 11,
      supplier_name: "Ana Silva",
      sprint_id: 5,
      sprint_ids: [5],
      estimated_minutes: 120,
      used_minutes: 0,
      hours_version: 0,
      approval: "pending",
      version: 1,
      fields: [],
      values: {},
      labels: [],
      checklist: [],
      work_type: "task",
    };

    vi.mocked(api).mockImplementation(async (path, method = "GET", body) => {
      if (path === "/tasks/50" && method === "GET") {
        return { ...currentTask };
      }
      if (path === "/tasks/50/schedule" && method === "PUT") {
        const payload = body as { version: number; planned_start: string | null; due: string | null };
        currentTask = {
          ...currentTask,
          planned_start: payload.planned_start,
          due: payload.due,
          version: currentTask.version + 1,
        };
        return { ...currentTask };
      }
      if (path === "/tasks/50/watch" && method === "GET") {
        return { watching: false };
      }
      if (path.startsWith("/board/columns")) {
        return [
          { key: "backlog", title: "Backlog", is_system: true, category: "todo", view_order: 0 },
          { key: "backlog_sprint", title: "Backlog Sprint", is_system: true, category: "todo", view_order: 1 },
          { key: "todo", title: "A fazer", is_system: true, category: "todo", view_order: 2 },
          { key: "production", title: "Fazendo", is_system: true, category: "in_progress", view_order: 3 },
          { key: "done", title: "Concluído", is_system: true, category: "done", view_order: 4 },
        ];
      }
      if (path === "/sprints/creation-options") {
        return [{ id: 5, name: "Sprint 5", color: "#005EB8", starts: "2026-12-01", ends: "2026-12-15", state: "active" }];
      }
      if (path === "/catalog") {
        return {
          orders: [{ id: 1, code: "OS 07", name: "Teste" }],
          projects: [{ id: 10, name: "Portal", order_id: 1 }],
          services: ["Desenvolvimento"],
        };
      }
      if (path === "/boards/2/suppliers?assignable=true") {
        return suppliers;
      }
      return [];
    });
  });

  const renderDetail = (
    close = vi.fn(),
    run: Run = vi.fn(async (action: () => Promise<unknown>) => {
      await action();
    }),
  ) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <TaskDetail identity={50} account={account} suppliers={suppliers} run={run} close={close} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    return { close, run };
  };

  it("não salva automaticamente ao alterar Data de início e salva apenas ao clicar em Salvar", async () => {
    const { run } = renderDetail();

    const startInput = await screen.findByLabelText("Data de início da atividade");
    const saveButton = screen.getByRole("button", { name: "Salvar" });
    expect(saveButton).toBeDisabled();

    fireEvent.change(startInput, { target: { value: "2026-12-12" } });

    expect(screen.getByText("Alterações não salvas")).toBeInTheDocument();
    expect(saveButton).not.toBeDisabled();
    expect(vi.mocked(api)).not.toHaveBeenCalledWith("/tasks/50/schedule", "PUT", expect.anything());
    expect(run).not.toHaveBeenCalled();

    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(vi.mocked(api)).toHaveBeenCalledWith("/tasks/50/schedule", "PUT", {
        version: 1,
        planned_start: "2026-12-12",
        due: null,
      });
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("avisa ao fechar com alterações não salvas e permite salvar e fechar", async () => {
    const { close } = renderDetail();

    const startInput = await screen.findByLabelText("Data de início da atividade");
    fireEvent.change(startInput, { target: { value: "2026-12-14" } });

    fireEvent.click(screen.getByRole("button", { name: "Fechar atividade" }));

    expect(close).not.toHaveBeenCalled();
    expect(await screen.findByText("Você modificou informações deste card sem salvar. Deseja salvar antes de fechar?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar editando" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descartar e fechar" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Salvar e fechar" }));

    await waitFor(() => {
      expect(vi.mocked(api)).toHaveBeenCalledWith("/tasks/50/schedule", "PUT", {
        version: 1,
        planned_start: "2026-12-14",
        due: null,
      });
      expect(close).toHaveBeenCalledTimes(1);
    });
  });
});
