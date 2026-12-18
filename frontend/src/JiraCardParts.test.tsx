import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  JiraActivityFeed,
  JiraAttachmentsSection,
  JiraRichContent,
  JiraRichTextarea,
  plainDescriptionPreview,
  type JiraChatComment,
  type QueuedMessage,
} from "./JiraCardParts";
import { JiraSubtasksSection } from "./JiraSubtasksSection";
import { ModalDialog } from "./ModalDialog";
import { api } from "./api";
import type { Supplier, Task } from "./types";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  api: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function ControlledRichEditor({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <JiraRichTextarea
      ariaLabel="Descrição"
      value={value}
      onChange={setValue}
    />
  );
}

describe("JiraRichTextarea e JiraRichContent", () => {
  it("aplica formatação, cor, insere ícone Lucide gratuito e desfaz/refaz", () => {
    render(<ControlledRichEditor initial="Base" />);
    const textarea = screen.getByLabelText("Descrição") as HTMLTextAreaElement;

    // Título 1 via dropdown de estilos
    fireEvent.click(screen.getByRole("button", { name: "Estilos de texto" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Título 1/i }));
    expect(textarea.value).toContain("# ");

    // Negrito
    fireEvent.click(screen.getByRole("button", { name: "Negrito" }));
    expect(textarea.value).toContain("**texto em negrito**");

    // Cor do texto
    fireEvent.click(screen.getByRole("button", { name: "Cor do texto e de destaque" }));
    fireEvent.click(screen.getByRole("button", { name: "Cor do texto Azul Sebrae" }));
    expect(textarea.value).toContain("{color:#005EB8}");

    // Ícone Lucide buscado por palavra-chave
    fireEvent.click(screen.getByRole("button", { name: "Inserir ícone Lucide ou Emoji" }));
    const search = screen.getByPlaceholderText(/Buscar ícone/i);
    fireEvent.change(search, { target: { value: "foguete" } });
    fireEvent.click(screen.getByRole("button", { name: "Inserir ícone Lançamento" }));
    expect(textarea.value).toContain(":icon[rocket]:");

    // Desfazer volta ao estado anterior sem :icon[rocket]:
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(textarea.value).not.toContain(":icon[rocket]:");

    // Refazer restaura :icon[rocket]:
    fireEvent.click(screen.getByRole("button", { name: "Refazer" }));
    expect(textarea.value).toContain(":icon[rocket]:");
  });

  it("renderiza marcações seguras, cores, ícone Lucide SVG e bloqueia link javascript:", () => {
    const { container } = render(
      <JiraRichContent
        text={
          "# Escopo\n**Importante** {color:#005EB8}azul{/color} {bg:#FEF08A}destaque{/bg} :icon[rocket]:\n[Seguro](https://sprintfy.dev) [Bloqueado](javascript:alert(1))"
        }
      />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Escopo" })).toBeInTheDocument();
    expect(screen.getByText("Importante").tagName).toBe("STRONG");
    expect(screen.getByText("azul")).toHaveStyle({ color: "rgb(0, 94, 184)" });
    expect(screen.getByText("destaque").tagName).toBe("MARK");
    expect(container.querySelector(".jira-inline-lucide-icon svg")).not.toBeNull();

    const safeLink = screen.getByRole("link", { name: "Seguro" });
    expect(safeLink).toHaveAttribute("href", "https://sprintfy.dev");
    expect(screen.queryByRole("link", { name: "Bloqueado" })).toBeNull();
    expect(screen.getByText(/Bloqueado/)).toBeInTheDocument();

    expect(
      plainDescriptionPreview("{color:#005EB8}**Entrega**{/color} :icon[rocket]:"),
    ).toBe("Entrega [rocket]");
  });

  it("exibe botão de entrada de voz (Ctrl+M) com fallback amigável sem SpeechRecognition", () => {
    render(<ControlledRichEditor />);
    const micBtn = screen.getByRole("button", { name: /Entrada de voz/i });
    fireEvent.click(micBtn);
    expect(screen.getByRole("status")).toHaveTextContent(/não suportado/i);
  });

  it("atualiza estado reativo de Desfazer/Refazer e limpa tags ao escolher cor/destaque padrão", () => {
    render(<ControlledRichEditor initial="Base {color:#005EB8}azul{/color} {bg:#FEF08A}mark{/bg}" />);
    const textarea = screen.getByLabelText("Descrição") as HTMLTextAreaElement;
    const undoBtn = screen.getByRole("button", { name: "Desfazer" });
    const redoBtn = screen.getByRole("button", { name: "Refazer" });

    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeDisabled();

    textarea.setSelectionRange(0, textarea.value.length);
    fireEvent.click(screen.getByRole("button", { name: "Cor do texto e de destaque" }));
    fireEvent.click(screen.getByRole("button", { name: "Cor do texto Padrão" }));
    expect(textarea.value).not.toContain("{color:#005EB8}");

    expect(undoBtn).not.toBeDisabled();
    fireEvent.click(undoBtn);
    expect(textarea.value).toContain("{color:#005EB8}");
    expect(redoBtn).not.toBeDisabled();
    fireEvent.click(redoBtn);
    expect(textarea.value).not.toContain("{color:#005EB8}");
  });

  it("renderiza imagem markdown http/https com segurança e bloqueia src javascript:", () => {
    const { container } = render(
      <JiraRichContent
        text={"![Diagrama](https://example.com/a.png)\n![Maliciosa](javascript:alert(1))"}
      />,
    );
    const images = container.querySelectorAll("img.jira-inline-image");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("src", "https://example.com/a.png");
    expect(images[0]).toHaveAttribute("alt", "Diagrama");
    expect(screen.getByText(/Maliciosa/)).toBeInTheDocument();
  });
});

describe("JiraSubtasksSection", () => {
  const parentTask: Task = {
    id: 100,
    activity_number: 58,
    title: "Card Pai",
    description: "Escopo pai",
    report_os: "OS 07",
    report_project: "Portal",
    project_id: 10,
    report_service: "Desenvolvimento",
    status: "production",
    priority: 2,
    due: null,
    supplier_id: 11,
    sprint_id: 5,
    sprint_ids: [5],
    estimated_minutes: 0,
    used_minutes: 0,
    hours_version: 0,
    approval: "pending",
    version: 1,
    fields: [],
    values: {},
    work_type: "task",
  };

  const suppliers: Supplier[] = [
    { id: 11, name: "Ana Silva", function: "Dev", user_id: 11, active: true },
  ];

  beforeEach(() => {
    vi.mocked(api).mockImplementation(async (path, method) => {
      if (path === "/board/columns") {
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
      if (path === "/tasks?parent_id=100&limit=200" || path === "/tasks?limit=200") {
        return [
          {
            ...parentTask,
            id: 101,
            activity_number: 59,
            title: "Filho já concluído",
            work_type: "subtask",
            parent_id: 100,
            status: "done",
          },
        ];
      }
      if (path === "/tasks" && method === "POST") {
        return { ...parentTask, id: 102, activity_number: 60, work_type: "subtask", parent_id: 100 };
      }
      return [];
    });
  });

  it("valida sprint obrigatória e cria card filho na coluna escolhida herdando regras da O.S.", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <JiraSubtasksSection
          parentTask={parentTask}
          orderCode="OS 07"
          suppliers={suppliers}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByText("100% concluído")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Nova subtarefa" }));

    fireEvent.change(screen.getByLabelText("Título da subtarefa"), {
      target: { value: "Criar endpoint filho" },
    });
    fireEvent.change(screen.getByLabelText("Descrição da subtarefa"), {
      target: { value: "Implementar rota GET" },
    });

    // Escolhe coluna A fazer e remove a sprint herdada para validar bloqueio
    const columnSelect = screen.getByLabelText("Coluna de destino");
    fireEvent.change(columnSelect, { target: { value: "todo" } });

    const sprintBtn = screen.getByRole("button", { name: /Sprint 5/i });
    fireEvent.click(sprintBtn); // desmarca sprint
    expect(screen.getByText(/Selecione ao menos uma sprint para criar a subtarefa/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Criar subtarefa" }));
    expect(screen.getByText(/Preencha os campos obrigatórios: ao menos uma sprint/i)).toBeInTheDocument();
    expect(vi.mocked(api)).not.toHaveBeenCalledWith("/tasks", "POST", expect.anything());

    // Re-seleciona sprint e muda para Fazendo
    fireEvent.click(sprintBtn);
    fireEvent.change(columnSelect, { target: { value: "production" } });

    fireEvent.click(screen.getByRole("button", { name: "Criar subtarefa" }));

    await waitFor(() => {
      expect(vi.mocked(api)).toHaveBeenCalledWith(
        "/tasks",
        "POST",
        expect.objectContaining({
          title: "Criar endpoint filho",
          description: "Implementar rota GET",
          parent_id: 100,
          work_type: "subtask",
          status: "production",
          report_os: "OS 07",
          report_project: "Portal",
          report_service: "Desenvolvimento",
          supplier_id: 11,
          sprint_ids: [5],
        }),
      );
    });
  });
});

describe("Espaço da descrição, chat Mensagens e cancelamento de anexo", () => {
  it("omite o rodapé vazio na descrição e mantém botão de voz na barra superior", () => {
    const { container } = render(<ControlledRichEditor />);
    expect(container.querySelector(".jira-comment-composer-footer")).toBeNull();
    const toolbar = screen.getByRole("toolbar", { name: "Formatação de texto" });
    expect(toolbar.querySelector(".jira-mic-btn")).not.toBeNull();
  });

  it("exibe mensagens em sequência com foto do autor, recolhe quando > 3 e permite fila na criação", async () => {
    const remoteComments: JiraChatComment[] = [
      { id: 1, body: "Primeira mensagem", author_id: 4, author_name: "Ana Silva", author_role: "supplier", author_photo_url: "/api/v1/tasks/50/comments/1/author-photo?v=1", created_at: "2026-12-01T10:00:00Z" },
      { id: 2, body: "Segunda mensagem", author_id: 2, author_name: "Bruno Gestor", author_role: "manager", author_photo_url: null, created_at: "2026-12-01T10:05:00Z" },
      { id: 3, body: "Terceira mensagem", author_id: 4, author_name: "Ana Silva", author_role: "supplier", author_photo_url: "/api/v1/tasks/50/comments/3/author-photo?v=1", created_at: "2026-12-01T10:10:00Z" },
      { id: 4, body: "Quarta mensagem", author_id: 1, author_name: "Carlos Admin", author_role: "admin", author_photo_url: null, created_at: "2026-12-01T10:15:00Z" },
    ];
    vi.mocked(api).mockImplementation(async (path) => {
      if (path === "/tasks/50/comments") return remoteComments;
      return [];
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <JiraActivityFeed
          taskId={50}
          canViewHistory={false}
          avatarInitial={(name) => name[0] ?? "?"}
          avatarColor={() => "#005EB8"}
          roleLabels={{ admin: "Admin", manager: "Gestor", supplier: "Profissional" }}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByText("Quarta mensagem")).toBeInTheDocument());
    // Por padrão, apenas as 3 últimas mensagens ficam visíveis e a primeira recolhida
    expect(screen.queryByText("Primeira mensagem")).not.toBeInTheDocument();
    expect(screen.getByText("Segunda mensagem")).toBeInTheDocument();
    expect(screen.getByText("Terceira mensagem")).toBeInTheDocument();
    const photo = screen.getByAltText("Ana Silva") as HTMLImageElement;
    expect(photo.getAttribute("src")).toContain("/author-photo");

    const expandBtn = screen.getByRole("button", { name: /Mostrar 1 mensagem anterior/i });
    fireEvent.click(expandBtn);
    expect(screen.getByText("Primeira mensagem")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Recolher mensagens anteriores/i })).toBeInTheDocument();

    // Modo criação (taskId = null) com fila local
    function QueuedChatHarness() {
      const [queued, setQueued] = useState<QueuedMessage[]>([]);
      const [draft, setDraft] = useState("");
      return (
        <JiraActivityFeed
          taskId={null}
          currentUser={{ name: "Ana Criadora", photo_url: "/api/v1/me/profile/photo?v=2", role: "supplier" }}
          queuedMessages={queued}
          onQueueMessage={(body) =>
            setQueued((cur) => [...cur, { id: String(cur.length + 1), body, created_at: new Date().toISOString() }])
          }
          draftValue={draft}
          onDraftChange={setDraft}
          avatarInitial={(name) => name[0] ?? "?"}
          avatarColor={() => "#005EB8"}
          roleLabels={{ supplier: "Profissional" }}
        />
      );
    }
    const client2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client2}>
        <QueuedChatHarness />
      </QueryClientProvider>,
    );
    const input = screen.getAllByLabelText("Escrever mensagem")[1];
    fireEvent.change(input, { target: { value: "Mensagem inicial da criação" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Enviar" })[1]);
    expect(screen.getByText("Mensagem inicial da criação")).toBeInTheDocument();
    expect(screen.getByAltText("Ana Criadora")).toHaveAttribute("src", "/api/v1/me/profile/photo?v=2");
  });

  it("não fecha o modal pai quando o usuário cancela o seletor de anexos no Edge", () => {
    const onRequestClose = vi.fn();
    const onPickerCancel = vi.fn();
    function AttachmentInModal() {
      const fileInputRef = useRef<HTMLInputElement>(null);
      return (
        <ModalDialog open ariaLabel="Modal de teste" onRequestClose={onRequestClose}>
          <JiraAttachmentsSection
            taskId={null}
            fileInputRef={fileInputRef}
            forceOpen
            onPickerCancel={onPickerCancel}
          />
        </ModalDialog>
      );
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AttachmentInModal />
      </QueryClientProvider>,
    );
    const fileInput = screen.getByLabelText("Selecionar anexo");
    fireEvent(fileInput, new Event("cancel", { bubbles: true }));
    expect(onPickerCancel).toHaveBeenCalledTimes(1);
    expect(onRequestClose).not.toHaveBeenCalled();
  });

  it("não fecha ModalDialog ao iniciar seleção de texto dentro e soltar no backdrop", () => {
    const onRequestClose = vi.fn();
    const { container } = render(
      <ModalDialog open ariaLabel="Diálogo com texto selecionável" onRequestClose={onRequestClose}>
        <p>Conteúdo interno selecionável</p>
      </ModalDialog>,
    );
    const dialog = container.querySelector("dialog");
    expect(dialog).not.toBeNull();
    const inner = screen.getByText("Conteúdo interno selecionável");

    fireEvent.mouseDown(inner);
    fireEvent.click(dialog!);
    expect(onRequestClose).not.toHaveBeenCalled();

    fireEvent.mouseDown(dialog!);
    fireEvent.click(dialog!);
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });
});
