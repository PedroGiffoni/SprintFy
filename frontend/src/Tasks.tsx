import { sprintColorStyle } from "./sprintColor";
import "./jira-card-modal.css";
import { roleLabel } from "./accessLabels";
import { taskSchema } from "./taskSchema";
import { confirmAction } from "./confirmAction";
import { Link } from "react-router-dom";
import {
  JiraActivityFeed,
  JiraAttachmentsSection,
  JiraRichContent,
  JiraRichTextarea,
  plainDescriptionPreview,
  type QueuedAttachment,
  type QueuedMessage,
} from "./JiraCardParts";
import { JiraSubtasksSection, type PendingSubtaskDraft } from "./JiraSubtasksSection";
import { ModalDialog, PromptDialog } from "./ModalDialog";
import {
  avatarColorFor,
  boardColumnsQueryOptions,
  buildSubtaskPayload,
  chatRoleLabels,
  columnRequiresSprint,
  formatDatePtBr,
  initialsFor,
  isCreationColumnAllowed,
  sprintCreationOptionsQueryOptions,
  taskSprintIds,
  useDismissiblePopover,
} from "./taskQueries";
import { activityLabel, hourInput } from "./types";
import { AlertCircle, AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, BarChart3, BellRing, CalendarDays, Check, CheckCircle2, CheckSquare, Circle, Columns3, Eye, EyeOff, GitBranchPlus, GripVertical, Link2, ListChecks, MoreHorizontal, Paperclip, Pencil, Plus, Save, Share2, Table2, Trash2, UserPlus, UserRound, X } from "lucide-react";
import { useMemo, useState, useEffect, useId, useRef } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  closestCorners,
  closestCenter,
  useDroppable,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  useSortable,
  SortableContext,
  arrayMove,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { api, downloadPost, upload } from "./api";
import {
  stages,
  approvals,
  money,
  decimalToUnits,
  PRIORITIES,
  normalizePriority,
  priorityMeta,
  type Account,
  type Task,
  type TaskLabel,
  type PlanBoard,
  type ChecklistItem,
  type Supplier,
  type Sprint,
  type DevelopmentEvent,
} from "./types";
import { Label, Empty, type Run } from "./App";
import { FieldBuilder, FieldValueForm } from "./Fields";
import { useWorkCatalog, type WorkCatalogData } from "./WorkCatalog";
import { CalendarView, PlanChartsView, ProjectTable, QuickFilters, TimelineView, ViewTools, boardQuickFilters, filterBoardTasks, isQuickFilterQueryAllowed, type BoardQuickFilter, type ProjectColumn, type SavedProjectView, type ViewLayout } from "./ProjectViews";
async function deleteTask(task: Task) {
  await api(`/tasks/${task.id}?expected_version=${task.version}`, "DELETE");
}

export function TaskList({
  query,
  account,
  suppliers,
  canCreate,
  canDelete = false,
  selfAssigned = false,
  boardId,
  run,
  open,
}: {
  query: string;
  account?: Account;
  suppliers: Supplier[];
  canCreate: boolean;
  canDelete?: boolean;
  selfAssigned?: boolean;
  boardId?: number;
  run: Run;
  open: (task: Task) => void;
}) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [query]);
  const [search, setSearch] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [jql, setJql] = useState("");
  const [creating, setCreating] = useState(false);
  const [createDirty, setCreateDirty] = useState(false);
  const requestCloseCreate = async () => {
    if (!createDirty || await confirmAction("Descartar o preenchimento desta tarefa?")) {
      setCreating(false);
      setCreateDirty(false);
    }
  };
  const rows = useQuery({
    queryKey: ["tasks", query, page, search, jql],
    queryFn: () =>
      api<Task[]>(
        `/tasks?${query}&q=${encodeURIComponent(search)}&jql=${encodeURIComponent(jql)}&offset=${page * 25}&limit=25`,
      ),
  });
  return (
    <section className="panel">
      <div className="page-intro">
        {canCreate && (
          <button type="button" className="primary" aria-expanded={creating} onClick={() => setCreating(true)}>
            + Nova atividade
          </button>
        )}
      </div>
      <ModalDialog
        open={creating}
        ariaLabel="Nova atividade"
        focusKey={creating ? "create-task" : undefined}
        className="planner-modal jira-modal"
        onRequestClose={() => void requestCloseCreate()}
      >
        <div className="jira-modal-topbar">
          <div className="jira-breadcrumb">
            <span className="jira-key-badge">Backlog</span>
            <span>/</span>
            <strong>Nova atividade</strong>
          </div>
          <div className="jira-topbar-actions">
            <button type="button" className="jira-icon-btn" aria-label="Fechar" onClick={() => void requestCloseCreate()}>
              <X size={18} aria-hidden="true" /> Fechar
            </button>
          </div>
        </div>
        <CreateTaskForm
          account={account}
          suppliers={suppliers}
          selfAssigned={selfAssigned}
          boardId={boardId}
          run={run}
          onDirtyChange={setCreateDirty}
          close={() => {
            setCreating(false);
            setCreateDirty(false);
          }}
        />
      </ModalDialog>
      <Label title="Buscar atividades">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Buscar por título…"
        />
      </Label>
      <button className="link" aria-expanded={advanced} onClick={() => setAdvanced((value) => !value)}>
        {advanced ? "Ocultar busca avançada" : "Busca avançada"}
      </button>
      {advanced && <Label title="Consulta avançada">
        <input value={jql} onChange={(event) => { setJql(event.target.value); setPage(0); }} placeholder={'status = "review" OR (type = bug AND priority <= 5) ORDER BY due ASC'} />
      </Label>}
      {advanced && <small>Consulta segura no servidor: AND/OR, comparações, IN/NOT IN, IS EMPTY, ORDER BY, <code>statusCategory</code> (To Do/In Progress/Done), pai, responsável, sprint, release/componente por ID ou nome exato (<code>fixVersion</code> é alias de release). O histórico CHANGED/WAS aceita campos estruturais e valores de campos personalizados no formato field_ID, com autor e período. Ex.: field_area CHANGED FROM "Operações" TO "Produtos" BY pedro AFTER "2026-11-01".</small>}
      {rows.isPending ? (
        <Empty>Carregando atividades…</Empty>
      ) : rows.isError ? (
        <Empty>{rows.error.message}</Empty>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Atividade</th>
                  {canDelete && <th>Ações</th>}
                  <th>Etapa</th>
                  <th>Profissional</th>
                  <th>Previstas / utilizadas</th>
                  <th>Aprovação</th>
                </tr>
              </thead>
              <tbody>
                {rows.data.map((task) => (
                  <tr key={task.id}>
                    <td>
                      <button className="link" onClick={() => open(task)}>
                        {activityLabel(task.activity_number)} · {task.title}
                      </button>
                      <small>
                        {task.due
                          ? "Prazo " +
                            new Date(task.due + "T12:00:00").toLocaleDateString(
                              "pt-BR",
                            )
                          : "Sem prazo definido"}
                      </small>
                    </td>
                    {canDelete && <td><button className="danger"
                      aria-label={`Excluir atividade ${task.title}`}
                      onClick={async () => {
                        if (await confirmAction(`Excluir a atividade “${task.title}”? O histórico será preservado.`)) {
                          void run(() => deleteTask(task));
                        }
                      }}>Excluir</button></td>}
                    <td>
                      <span className={"badge " + task.status}>
                        {stages[task.status] ?? task.status_title ?? task.status}
                      </span>
                    </td>
                    <td>
                      {suppliers.find((row) => row.id === task.supplier_id)
                        ?.name ?? "Não atribuído"}
                    </td>
                    <td>
                      {task.fields.some(
                        (field) => field.native_key === "estimated_minutes",
                      )
                        ? `${hourInput(task.estimated_minutes)}h / `
                        : "— / "}
                      {hourInput(task.used_minutes)}h
                    </td>
                    <td>{approvals[task.approval]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.data.length && <Empty>Nenhuma atividade encontrada.</Empty>}
          <div className="actions">
            <button disabled={!page} onClick={() => setPage(page - 1)}>
              Anterior
            </button>
            <span>Página {page + 1}</span>
            <button
              disabled={rows.data.length < 25}
              onClick={() => setPage(page + 1)}
            >
              Próxima
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function TaskParentField({ taskId, value, required, onChange }: {
  taskId?: number;
  value: string;
  required: boolean;
  onChange: (value: string) => void;
}) {
  const helpId = useId();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const parents = useQuery({
    queryKey: ["task-parent-options", required, query],
    queryFn: () => {
      const key = /^(?:atividade\s+)?([0-9]+)$/i.exec(query);
      const typeFilter = required ? "type IN (story, task, bug)" : "type = epic";
      const params = new URLSearchParams({
        limit: "50",
        q: key ? "" : query,
        jql: key ? `(${typeFilter}) AND activity_number = ${key[1]}` : typeFilter,
      });
      return api<Task[]>(`/tasks?${params}`);
    },
  });
  const results = parents.data?.filter((parent) => parent.id !== taskId) ?? [];
  const selected = useQuery({
    queryKey: ["task", Number(value)],
    queryFn: () => api<Task>(`/tasks/${value}`),
    enabled: Boolean(value) && !results.some((parent) => String(parent.id) === value),
    retry: false,
  });
  const selectedOutsideResults = value && !results.some((parent) => String(parent.id) === value);

  return (
    <div className="task-parent-field">
      <Label title="Buscar card pai">
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Título ou Atividade 123" />
      </Label>
      <Label title={required ? "Card pai (obrigatório)" : "Card pai (opcional)"}>
        <select value={value} onChange={(event) => onChange(event.target.value)} required={required} aria-describedby={helpId}>
          <option value="">{required ? "Selecione o card pai" : "Sem card pai"}</option>
          {selectedOutsideResults && <option value={value}>{activityLabel(selected.data?.activity_number)}{selected.data ? ` · ${selected.data.title}` : ""}</option>}
          {results.map((parent) => <option value={parent.id} key={parent.id}>{activityLabel(parent.activity_number)} · {parent.title}</option>)}
        </select>
      </Label>
      <small id={helpId} className="muted">
        {required ? "Selecione uma história, tarefa ou bug." : "Você pode vincular este card a um épico."}
      </small>
      <small role="status">
        {parents.isPending ? "Buscando cards…" : parents.isError
          ? "Falha ao buscar cards. Altere a busca ou tente novamente."
          : results.length === 0 ? "Nenhum card pai compatível encontrado."
          : parents.data?.length === 50 ? "Refine a busca para encontrar outros cards." : ""}
      </small>
      {parents.isError && <button className="link" type="button" onClick={() => void parents.refetch()}>Tentar buscar novamente</button>}
    </div>
  );
}
function ChecklistEditor({
  items,
  onChange,
  disabled = false,
}: {
  items: ChecklistItem[];
  onChange: (next: ChecklistItem[]) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const doneCount = items.filter((item) => item.done).length;
  const addItem = () => {
    const text = draft.trim();
    if (!text || items.length >= 50) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    onChange([...items, { id, text, done: false }]);
    setDraft("");
  };
  return (
    <div className="planner-checklist">
      <div className="planner-checklist-header">
        <h4>
          <ListChecks size={16} aria-hidden="true" /> Lista de verificação
        </h4>
        <small className="muted">
          {items.length > 0 ? `${doneCount}/${items.length} concluídas` : "Microatividades"}
        </small>
      </div>
      {items.length > 0 && (
        <ul className="planner-checklist-items">
          {items.map((item) => (
            <li key={item.id} className="planner-checklist-item">
              <button
                type="button"
                className={`planner-checklist-toggle${item.done ? " done" : ""}`}
                disabled={disabled}
                aria-label={item.done ? `Desmarcar ${item.text}` : `Concluir ${item.text}`}
                onClick={() =>
                  onChange(
                    items.map((entry) =>
                      entry.id === item.id ? { ...entry, done: !entry.done } : entry,
                    ),
                  )
                }
              >
                {item.done ? <CheckCircle2 size={18} aria-hidden="true" /> : <Circle size={18} aria-hidden="true" />}
              </button>
              <span className={`planner-checklist-text${item.done ? " done" : ""}`}>{item.text}</span>
              {!disabled && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remover etapa ${item.text}`}
                  onClick={() => onChange(items.filter((entry) => entry.id !== item.id))}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="planner-checklist-add">
          <input
            aria-label="Nova microatividade"
            value={draft}
            maxLength={300}
            placeholder="Adicionar uma etapa (microatividade)…"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addItem();
              }
            }}
          />
          <button type="button" onClick={addItem} disabled={!draft.trim() || items.length >= 50}>
            <Plus size={15} aria-hidden="true" /> Adicionar
          </button>
        </div>
      )}
    </div>
  );
}

type TaskFormProps = {
  account?: Account;
  suppliers: Supplier[];
  selfAssigned?: boolean;
  boardId?: number;
  task?: Task;
  initialStatus?: string | null;
  jiraCreateLayout?: boolean;
  pendingFiles?: QueuedAttachment[];
  onQueueFiles?: (files: File[]) => void;
  onRemoveQueuedFile?: (id: string) => void;
  pendingSubtasks?: PendingSubtaskDraft[];
  onAddPendingSubtask?: (draft: PendingSubtaskDraft) => void;
  onUpdatePendingSubtask?: (id: string, draft: PendingSubtaskDraft) => void;
  onRemovePendingSubtask?: (id: string) => void;
  onClearPendingSubtasks?: () => void;
  pendingMessages?: QueuedMessage[];
  onQueueMessage?: (body: string) => void;
  onRemoveQueuedMessage?: (id: string) => void;
  draftMessage?: string;
  onDraftMessageChange?: (next: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  submitError?: string;
  submitLabel?: string;
  submit: (values: object) => Promise<void>;
};

function CreateTaskForm({
  account,
  suppliers,
  selfAssigned,
  boardId,
  initialStatus,
  run,
  onDirtyChange,
  close,
}: {
  account?: Account;
  suppliers: Supplier[];
  selfAssigned?: boolean;
  boardId?: number;
  initialStatus?: string | null;
  run: Run;
  onDirtyChange?: (dirty: boolean) => void;
  close: () => void;
}) {
  const queryClient = useQueryClient();
  const [createdTask, setCreatedTask] = useState<Task | null>(null);
  const [pendingFiles, setPendingFiles] = useState<QueuedAttachment[]>([]);
  const [pendingSubtasks, setPendingSubtasks] = useState<PendingSubtaskDraft[]>([]);
  const [pendingMessages, setPendingMessages] = useState<QueuedMessage[]>([]);
  const [draftMessage, setDraftMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [formDirty, setFormDirty] = useState(false);

  useEffect(() => {
    onDirtyChange?.(
      formDirty ||
        pendingFiles.length > 0 ||
        pendingSubtasks.length > 0 ||
        pendingMessages.length > 0 ||
        Boolean(draftMessage.trim()) ||
        createdTask !== null,
    );
  }, [
    onDirtyChange,
    formDirty,
    pendingFiles.length,
    pendingSubtasks.length,
    pendingMessages.length,
    draftMessage,
    createdTask,
  ]);

  return (
    <TaskForm
      account={account}
      suppliers={suppliers}
      selfAssigned={selfAssigned}
      boardId={boardId}
      initialStatus={initialStatus}
      jiraCreateLayout
      pendingFiles={pendingFiles}
      onQueueFiles={(files) =>
        setPendingFiles((current) => [
          ...current,
          ...files.map((file) => ({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            file,
          })),
        ])
      }
      onRemoveQueuedFile={(id) =>
        setPendingFiles((current) => current.filter((item) => item.id !== id))
      }
      pendingSubtasks={pendingSubtasks}
      onAddPendingSubtask={(draft) => setPendingSubtasks((current) => [...current, draft])}
      onUpdatePendingSubtask={(id, nextDraft) =>
        setPendingSubtasks((current) => current.map((item) => (item.id === id ? nextDraft : item)))
      }
      onRemovePendingSubtask={(id) =>
        setPendingSubtasks((current) => current.filter((item) => item.id !== id))
      }
      onClearPendingSubtasks={() => setPendingSubtasks([])}
      pendingMessages={pendingMessages}
      onQueueMessage={(body) =>
        setPendingMessages((current) => [
          ...current,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            body,
            created_at: new Date().toISOString(),
          },
        ])
      }
      onRemoveQueuedMessage={(id) =>
        setPendingMessages((current) => current.filter((item) => item.id !== id))
      }
      draftMessage={draftMessage}
      onDraftMessageChange={setDraftMessage}
      onDirtyChange={setFormDirty}
      submitError={formError}
      submitLabel={createdTask ? "Reenviar itens pendentes" : undefined}
      submit={async (values) => {
        setFormError("");
        let savedParent = createdTask;
        try {
          await run(
            async () => {
              let parent = savedParent;
              if (!parent) {
                parent = await api<Task>("/tasks", "POST", {
                  ...values,
                  ...(initialStatus ? { status: initialStatus } : {}),
                });
                savedParent = parent;
                setCreatedTask(parent);
              } else {
                const { estimate_policy: _ignored, ...rest } = values as Record<string, unknown>;
                void _ignored;
                parent = await api<Task>(`/tasks/${parent.id}`, "PUT", {
                  ...rest,
                  version: parent.version,
                });
                savedParent = parent;
                setCreatedTask(parent);
              }

              if (parent?.id) {
                for (const entry of [...pendingFiles]) {
                  await upload(`/tasks/${parent.id}/attachments`, entry.file);
                  setPendingFiles((current) => current.filter((item) => item.id !== entry.id));
                }
                for (const sub of [...pendingSubtasks]) {
                  const subPayload = buildSubtaskPayload({
                    title: sub.title,
                    description: sub.description,
                    orderCode: parent.report_os ?? "",
                    projectName: sub.report_project || (parent.report_project ?? ""),
                    projectId: sub.project_id ?? parent.project_id ?? null,
                    service: sub.report_service || (parent.report_service ?? ""),
                    supplierId: sub.supplier_id,
                    due: sub.due,
                    priority: sub.priority,
                    parentId: parent.id,
                    parentWorkType: parent.work_type,
                    childWorkType: sub.work_type,
                    status: sub.status,
                    sprintIds: sub.sprint_ids,
                  });
                  await api<Task>("/tasks", "POST", subPayload);
                  setPendingSubtasks((current) => current.filter((item) => item.id !== sub.id));
                }
                let messagesToSend = [...pendingMessages];
                const trailingDraft = draftMessage.trim();
                if (trailingDraft) {
                  const trailingEntry: QueuedMessage = {
                    id: `draft-${Date.now()}`,
                    body: trailingDraft,
                    created_at: new Date().toISOString(),
                  };
                  messagesToSend = [...messagesToSend, trailingEntry];
                  setPendingMessages(messagesToSend);
                  setDraftMessage("");
                }
                for (const msg of messagesToSend) {
                  await api(`/tasks/${parent.id}/comments`, "POST", { body: msg.body });
                  setPendingMessages((current) => current.filter((item) => item.id !== msg.id));
                }
              }
              close();
            },
            { rethrow: true },
          );
        } catch (err) {
          await queryClient.invalidateQueries({ queryKey: ["board"] });
          await queryClient.invalidateQueries({ queryKey: ["tasks"] });
          const msg = (err as Error).message || "Não foi possível salvar a atividade.";
          setFormError(
            savedParent
              ? `Card pai (${activityLabel(savedParent.activity_number)}) já foi salvo, mas um item falhou: ${msg}`
              : msg,
          );
        }
      }}
    />
  );
}

function isDuplicateSprintLabel(labelText: string, sprintNames: string[]): boolean {
  const cleaned = labelText.trim().toLowerCase();
  if (!cleaned || !sprintNames.length) return false;
  const labelNumMatch = cleaned.match(/^sprint\s*[-#:]?\s*0*(\d+)\b/);
  return sprintNames.some((name) => {
    const sn = name.trim().toLowerCase();
    if (sn === cleaned) return true;
    const snMatch = sn.match(/^sprint\s*[-#:]?\s*0*(\d+)\b/);
    return Boolean(labelNumMatch && snMatch && labelNumMatch[1] === snMatch[1]);
  });
}

function TaskForm(props: TaskFormProps) {
  const catalog = useWorkCatalog();
  if (catalog.isPending) return <p role="status">Carregando O.S. e projetos…</p>;
  if (catalog.isError) return <p role="alert">{catalog.error.message}</p>;
  if (!catalog.data.services?.length) return <p role="status">Catálogo de serviços indisponível. <button type="button" onClick={() => void catalog.refetch()}>Tentar novamente</button></p>;
  return <ScopedTaskForm {...props} catalog={catalog.data} />;
}

function ScopedTaskForm(props: TaskFormProps & { catalog: WorkCatalogData }) {
  const boards = useQuery({ queryKey: ["boards"], queryFn: () => api<PlanBoard[]>("/boards") });
  const activeBoardId = props.boardId ?? Number(localStorage.getItem("os-manager-active-board"));
  const board = boards.data?.find((item) => item.id === activeBoardId);
  const people = useQuery({
    queryKey: ["assignable-board-suppliers", activeBoardId],
    queryFn: () => api<Supplier[]>(`/boards/${activeBoardId}/suppliers?assignable=true`),
    enabled: Number.isInteger(activeBoardId) && activeBoardId > 0 && !!board,
  });
  if (boards.isPending || (board && people.isPending)) return <p role="status">Carregando O.S. e profissionais do quadro…</p>;
  if (boards.isError || people.isError) return <p role="alert">Não foi possível carregar os vínculos do quadro. <button type="button" onClick={() => { void boards.refetch(); void people.refetch(); }}>Tentar novamente</button></p>;
  if (!board?.order_code && !props.task) return <p role="alert">Vincule uma O.S. ao quadro antes de criar tarefas. <Link to="/quadros">Configurar vínculo do quadro</Link>.</p>;
  const order = props.catalog.orders.find((item) => item.code.toLowerCase() === (props.task?.report_os ?? board?.order_code)?.toLowerCase());
  if (!order) return <p role="alert">A O.S. vinculada ao quadro não está disponível. Confira o cadastro do quadro.</p>;
  const options = [...(people.data ?? [])];
  if (props.task?.supplier_id && !options.some((person) => person.id === props.task?.supplier_id)) {
    const previous = props.suppliers.find((person) => person.id === props.task?.supplier_id);
    if (previous) options.push({ ...previous, active: false });
  }
  return <>{!options.length && <p role="alert">Nenhum profissional ativo está vinculado à O.S. e ao quadro. Ajuste os vínculos antes de atribuir a tarefa.</p>}<TaskFormFields {...props} boardId={activeBoardId} suppliers={options} lockedOrderId={order.id} /></>;
}

function TaskFormFields({
  account,
  suppliers,
  selfAssigned,
  boardId,
  task,
  initialStatus,
  jiraCreateLayout = false,
  pendingFiles = [],
  onQueueFiles,
  onRemoveQueuedFile,
  pendingSubtasks = [],
  onAddPendingSubtask,
  onUpdatePendingSubtask,
  onRemovePendingSubtask,
  onClearPendingSubtasks,
  pendingMessages = [],
  onQueueMessage,
  onRemoveQueuedMessage,
  draftMessage = "",
  onDraftMessageChange,
  onDirtyChange,
  submitError = "",
  submitLabel,
  submit,
  catalog,
  lockedOrderId,
}: TaskFormProps & { catalog: WorkCatalogData; lockedOrderId: number }) {
  const { orders, projects, services } = catalog;
  const existingOrder = orders.find((order) => order.code === task?.report_os);
  const existingProject =
    projects.find((project) => project.id === task?.project_id) ??
    projects.find(
      (project) => project.order_id === existingOrder?.id && project.name === task?.report_project,
    );
  const [estimatePolicy, setEstimatePolicy] = useState("absent");
  const [labels, setLabels] = useState<TaskLabel[]>(task?.labels ?? []);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(task?.checklist ?? []);
  const [showChecklist, setShowChecklist] = useState(() => (task?.checklist?.length ?? 0) > 0);
  const [showAttachments, setShowAttachments] = useState(false);
  const [subtaskComposerOpen, setSubtaskComposerOpen] = useState(false);
  const [localError, setLocalError] = useState("");
  const descInputId = useId();
  const createFileInputRef = useRef<HTMLInputElement>(null);
  const [selectedSprintIds, setSelectedSprintIds] = useState<number[]>(() =>
    task ? taskSprintIds(task) : [],
  );
  const targetColumn = task ? task.status : initialStatus;
  const sprintRequiredForColumn = columnRequiresSprint(targetColumn);
  const creationSprints = useQuery(sprintCreationOptionsQueryOptions());
  const canEditInternalAssignee = Boolean(task) && !selfAssigned;
  const assignees = useQuery({
    queryKey: ["task-assignees"],
    enabled: canEditInternalAssignee,
    queryFn: () => api<{ id: number; username: string; role: string }[]>("/directory/assignees"),
  });
  const toggleSprintId = (id: number) =>
    setSelectedSprintIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );

  const buildDefaults = () => ({
    title: task?.title ?? "",
    description: task?.description ?? "",
    orderId: String(lockedOrderId),
    projectId: String(existingProject?.id ?? ""),
    report_service: task?.report_service ?? "",
    supplier_id: task?.supplier_id?.toString() ?? (selfAssigned ? String(suppliers[0]?.id ?? "") : ""),
    assignee_user_id: task?.assignee_user_id?.toString() ?? "",
    sprint_id: task?.sprint_id ? String(task.sprint_id) : "",
    due: task?.due ?? "",
    planned_start: task?.planned_start ?? "",
    priority: task ? normalizePriority(task.priority) : 3,
    work_type: task?.work_type ?? "task",
    parent_id: task?.parent_id?.toString() ?? "",
  });

  const {
    register,
    watch,
    setValue,
    reset,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<z.input<typeof taskSchema>, unknown, z.output<typeof taskSchema>>({
    resolver: zodResolver(taskSchema),
    defaultValues: buildDefaults(),
  });

  useEffect(() => {
    setLabels(task?.labels ?? []);
    setChecklist(task?.checklist ?? []);
    setSelectedSprintIds(task ? taskSprintIds(task) : []);
    if (task) {
      reset({
        title: task.title,
        description: task.description ?? "",
        orderId: String(lockedOrderId),
        projectId: String(existingProject?.id ?? ""),
        report_service: task.report_service ?? "",
        supplier_id: task.supplier_id?.toString() ?? (selfAssigned ? String(suppliers[0]?.id ?? "") : ""),
        assignee_user_id: task.assignee_user_id?.toString() ?? "",
        sprint_id: task.sprint_id ? String(task.sprint_id) : "",
        due: task.due ?? "",
        planned_start: task.planned_start ?? "",
        priority: normalizePriority(task.priority),
        work_type: task.work_type ?? "task",
        parent_id: task.parent_id?.toString() ?? "",
      });
    }
  }, [task, lockedOrderId, existingProject?.id, selfAssigned, suppliers, reset]);

  const hasLocalFormExtras =
    JSON.stringify(labels) !== JSON.stringify(task?.labels ?? []) ||
    JSON.stringify(checklist) !== JSON.stringify(task?.checklist ?? []) ||
    JSON.stringify(selectedSprintIds) !== JSON.stringify(task ? taskSprintIds(task) : []) ||
    (!task && estimatePolicy !== "absent");

  useEffect(() => {
    onDirtyChange?.(isDirty || hasLocalFormExtras);
  }, [onDirtyChange, isDirty, hasLocalFormExtras]);

  const orderId = watch("orderId");
  const selectedProjectId = watch("projectId");
  const selectedService = watch("report_service");
  const selectedSupplierId = watch("supplier_id");
  const selectedPriority = watch("priority");
  const descriptionValue = watch("description") ?? "";
  const descriptionField = register("description");
  const lockedOrderCode = orders.find((order) => String(order.id) === orderId)?.code ?? "";
  const availableProjects = projects.filter((project) => String(project.order_id) === orderId);
  const selectedProjectObj = availableProjects.find((p) => String(p.id) === selectedProjectId);
  const selectedWorkType = watch("work_type");
  const selectedParent = watch("parent_id");
  const workTypeField = register("work_type");

  const labelNames = labels.map((label) => label.text.trim().toLowerCase());
  const hasEmptyLabel = labelNames.some((name) => !name);
  const hasDuplicateLabels = new Set(labelNames.filter(Boolean)).size !== labelNames.filter(Boolean).length;
  const missingMandatorySprint = sprintRequiredForColumn && selectedSprintIds.length === 0;

  const submitForm = handleSubmit(({ orderId: selectedOrderId, projectId, assignee_user_id, sprint_id: _ignoredSprintId, ...values }) => {
    void _ignoredSprintId;
    setLocalError("");
    const order = orders.find((item) => String(item.id) === selectedOrderId);
    const project = projects.find((item) => String(item.id) === projectId && item.order_id === order?.id);
    if (!order || !project) {
      setLocalError("Selecione uma O.S. e um projeto válidos do catálogo.");
      return;
    }
    if (hasEmptyLabel) {
      setLocalError("Preencha o texto de todas as etiquetas adicionadas ou remova as vazias.");
      return;
    }
    if (hasDuplicateLabels) {
      setLocalError("As etiquetas do card precisam ter textos diferentes.");
      return;
    }
    if (missingMandatorySprint) {
      setLocalError("Selecione ao menos uma sprint para atividades em Backlog Sprint ou A fazer.");
      return;
    }
    const primarySprintId = selectedSprintIds.length ? selectedSprintIds[selectedSprintIds.length - 1] : null;
    return submit({
      ...values,
      report_os: order.code,
      report_project: project.name,
      project_id: project.id,
      supplier_id: selfAssigned ? (suppliers[0]?.id ?? Number(values.supplier_id)) : Number(values.supplier_id),
      due: values.due || null,
      planned_start: values.planned_start || null,
      parent_id: values.parent_id ? Number(values.parent_id) : null,
      labels,
      checklist,
      sprint_ids: selectedSprintIds,
      sprint_id: primarySprintId,
      ...(task
        ? { version: task.version, assignee_user_id: assignee_user_id ? Number(assignee_user_id) : null }
        : { estimate_policy: estimatePolicy }),
    });
  });

  const sprintPickerField = (
    <div>
      <span className="jira-section-label">
        {sprintRequiredForColumn
          ? "Sprints (obrigatória para esta coluna)"
          : task
            ? `Sprints vinculadas (${selectedSprintIds.length}) — clique para incluir ou remover`
            : "Sprints (opcional no Backlog)"}
      </span>
      <div className="os-chip-picker" role="group" aria-label="Selecionar sprints">
        {creationSprints.data?.length ? (
          creationSprints.data.map((sprint) => {
            const active = selectedSprintIds.includes(sprint.id);
            return (
              <button
                key={sprint.id}
                type="button"
                className={`os-chip${active ? " active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleSprintId(sprint.id)}
                style={sprintColorStyle(sprint.color)}
                title={`${sprint.name} (${formatDatePtBr(sprint.starts)} a ${formatDatePtBr(sprint.ends)})`}
              >
                {active && <Check size={14} aria-hidden="true" />} {sprint.name}
              </button>
            );
          })
        ) : (
          <small className="muted">Nenhuma sprint cadastrada em Configuração de Sprints.</small>
        )}
      </div>
    </div>
  );

  const coreMetadataFields = (
    <>
      {selfAssigned ? (
        <>
          <input type="hidden" {...register("supplier_id")} />
          <Label title="Profissional responsável">
            <input readOnly value={suppliers[0]?.name ?? ""} />
          </Label>
        </>
      ) : (
        <Label title="Profissional responsável">
          <select {...register("supplier_id")} required>
            <option value="">Selecione um profissional</option>
            {suppliers
              .filter((row) => row.active || row.id === task?.supplier_id)
              .map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}{!row.active ? " (inativo)" : ""}
                </option>
              ))}
          </select>
        </Label>
      )}
      {errors.supplier_id && <small role="alert" className="rejection">{errors.supplier_id.message}</small>}

      <Label title="O.S.">
        <input type="hidden" {...register("orderId")} />
        <input
          aria-label="O.S."
          readOnly
          value={orders.filter((order) => order.id === lockedOrderId).map((order) => `${order.code} · ${order.name}`).join("")}
        />
        <small>O.S. vinculada ao quadro.</small>
      </Label>

      <Label title="Projeto">
        <select {...register("projectId")} required disabled={!availableProjects.length}>
          <option value="">
            {!orderId ? "Selecione uma O.S. primeiro" : availableProjects.length ? "Selecione um projeto" : "Nenhum projeto nesta O.S."}
          </option>
          {availableProjects.map((project) => (
            <option key={project.id} value={project.id}>{project.name}</option>
          ))}
        </select>
      </Label>
      {errors.projectId && <small role="alert" className="rejection">{errors.projectId.message}</small>}

      <Label title="Serviço do catálogo">
        <select {...register("report_service")} required>
          <option value="">Selecione um serviço</option>
          {task?.report_service && !services.includes(task.report_service) && (
            <option value={task.report_service}>{task.report_service} (registro anterior)</option>
          )}
          {services.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
      </Label>
      {errors.report_service && <small role="alert" className="rejection">{errors.report_service.message}</small>}

      {sprintPickerField}

      <Label title="Urgência / Prioridade">
        <select {...register("priority")}>
          {PRIORITIES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </Label>

      <Label title="Data de início da atividade">
        <input type="date" {...register("planned_start")} />
      </Label>

      <Label title="Prazo">
        <input type="date" {...register("due")} />
      </Label>
    </>
  );

  const additionalOptionsBlock = (
    <details className="card-disclosure" open={Boolean(errors.parent_id || hasEmptyLabel || hasDuplicateLabels)}>
      <summary>Opções adicionais</summary>
      <div className="card-disclosure-content">
        {!task && (
          <Label title="Horas previstas no card">
            <select value={estimatePolicy} onChange={(event) => setEstimatePolicy(event.target.value)}>
              <option value="absent">Não incluir</option>
              <option value="optional">Incluir · resposta opcional</option>
              <option value="required">Incluir · obrigatório antes de Fazendo</option>
            </select>
          </Label>
        )}
        <fieldset className="label-builder">
          <legend>Etiquetas do card</legend>
          {labels.map((label, index) => (
            <div className="label-editor-row" key={index}>
              <Label title={`Texto da etiqueta ${index + 1}`}>
                <input
                  maxLength={40}
                  value={label.text}
                  onChange={(event) =>
                    setLabels((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, text: event.target.value } : item,
                      ),
                    )
                  }
                />
              </Label>
              <Label title="Cor da etiqueta">
                <input
                  type="color"
                  value={label.color}
                  onChange={(event) =>
                    setLabels((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, color: event.target.value } : item,
                      ),
                    )
                  }
                />
              </Label>
              <button
                type="button"
                className="label-remove"
                aria-label={`Remover etiqueta ${label.text || index + 1}`}
                onClick={() => setLabels((current) => current.filter((_, i) => i !== index))}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
          <div className="label-quick-actions">
            <button
              type="button"
              className="label-add"
              disabled={labels.length >= 8}
              onClick={() => setLabels((current) => [...current, { text: "", color: "#2B4EDA" }])}
            >
              + Nova etiqueta
            </button>
          </div>
          <small>Até 8 etiquetas livres por card. As identificações de sprint e projeto são automáticas.</small>
        </fieldset>
        <div className="card-form-grid">
          <Label title="Tipo de trabalho">
            <select
              {...workTypeField}
              onChange={(event) => {
                const nextType = event.target.value;
                if (nextType === "epic" || (nextType === "subtask") !== (selectedWorkType === "subtask")) {
                  setValue("parent_id", "", { shouldDirty: true });
                }
                if (nextType === "subtask" && pendingSubtasks.length > 0) {
                  onClearPendingSubtasks?.();
                  setSubtaskComposerOpen(false);
                }
                void workTypeField.onChange(event);
              }}
            >
              <option value="epic">Épico</option>
              <option value="story">História</option>
              <option value="task">Tarefa</option>
              <option value="bug">Bug</option>
              <option value="subtask">Subtarefa</option>
            </select>
          </Label>
          {selectedWorkType !== "epic" && (
            <div>
              <TaskParentField
                taskId={task?.id}
                value={selectedParent}
                required={selectedWorkType === "subtask"}
                onChange={(parent) => setValue("parent_id", parent, { shouldDirty: true, shouldValidate: true })}
              />
              {errors.parent_id && <small role="alert" className="rejection">{errors.parent_id.message}</small>}
            </div>
          )}
          {canEditInternalAssignee && (
            <Label title="Responsável de gestão (opcional)">
              <select {...register("assignee_user_id")}>
                <option value="">Não atribuído</option>
                {assignees.data?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.username} · {roleLabel(row.role)}
                  </option>
                ))}
              </select>
            </Label>
          )}
        </div>
      </div>
    </details>
  );

  const visibleSubmitError = submitError || localError;
  const validationHints = [
    hasEmptyLabel ? "Há etiqueta sem texto preenchido." : "",
    hasDuplicateLabels ? "Existem etiquetas com nomes repetidos." : "",
    missingMandatorySprint ? "Selecione ao menos uma sprint para esta coluna." : "",
  ].filter(Boolean);

  const saveButton = (
    <button
      className="primary"
      disabled={isSubmitting || !availableProjects.length}
    >
      {isSubmitting ? "Salvando…" : submitLabel ?? "Salvar atividade"}
    </button>
  );

  return (
    <form className={jiraCreateLayout ? "card-editor jira-modal-grid" : "card-editor"} onSubmit={submitForm}>
      <div className={jiraCreateLayout ? "jira-main-col" : undefined}>
        {visibleSubmitError && <p role="alert" className="jira-inline-error">{visibleSubmitError}</p>}
        <Label title={task ? "Título" : "Nome da atividade"}>
          <input
            className={jiraCreateLayout ? "jira-title-input" : undefined}
            {...register("title")}
            required
            maxLength={240}
            placeholder="Resumo claro da atividade…"
            data-modal-initial-focus
          />
        </Label>
        {errors.title && <small role="alert" className="rejection">{errors.title.message}</small>}

        <div>
          <label htmlFor={descInputId} className="jira-section-label">Descrição</label>
          <JiraRichTextarea
            id={descInputId}
            name={descriptionField.name}
            onBlur={descriptionField.onBlur}
            value={descriptionValue}
            onChange={(next) => setValue("description", next, { shouldValidate: true, shouldDirty: true })}
            required
            maxLength={10000}
            rows={4}
            ariaLabel="Descrição"
            placeholder="Descreva o contexto, escopo e critérios de entrega…"
            resetKey={task ? `${task.id}-${task.version}` : "create"}
            onTriggerAttachment={
              jiraCreateLayout
                ? () => {
                    setShowAttachments(true);
                    createFileInputRef.current?.click();
                  }
                : undefined
            }
          />
          {errors.description && <small role="alert" className="rejection">{errors.description.message}</small>}
        </div>

        {jiraCreateLayout && (
          <>
            <div className="jira-quick-bar">
              <button
                type="button"
                className="jira-quick-pill"
                onClick={() => {
                  setShowAttachments(true);
                  createFileInputRef.current?.click();
                }}
              >
                <Paperclip size={13} aria-hidden="true" /> Adicionar anexo
              </button>
              <button
                type="button"
                className="jira-quick-pill"
                onClick={() => setShowChecklist((prev) => !prev || checklist.length > 0)}
              >
                <CheckSquare size={13} aria-hidden="true" /> Lista de verificação
              </button>
              {selectedWorkType !== "subtask" && (
                <button
                  type="button"
                  className="jira-quick-pill"
                  onClick={() => setSubtaskComposerOpen((prev) => !prev)}
                >
                  <GitBranchPlus size={13} aria-hidden="true" /> Adicionar subtarefa
                </button>
              )}
            </div>

            <JiraAttachmentsSection
              taskId={null}
              queuedFiles={pendingFiles}
              onQueueFiles={onQueueFiles}
              onRemoveQueuedFile={onRemoveQueuedFile}
              fileInputRef={createFileInputRef}
              forceOpen={showAttachments}
              onPickerCancel={() => {
                if (pendingFiles.length === 0) setShowAttachments(false);
              }}
            />
          </>
        )}

        {(showChecklist || checklist.length > 0 || !jiraCreateLayout) && (
          <ChecklistEditor items={checklist} onChange={setChecklist} />
        )}

        {jiraCreateLayout && (
          <>
            <JiraSubtasksSection
              parentTask={null}
              parentWorkType={selectedWorkType as Task["work_type"]}
              boardId={boardId}
              orderCode={lockedOrderCode}
              defaultProjectId={selectedProjectObj?.id ?? null}
              defaultProjectName={selectedProjectObj?.name ?? ""}
              defaultService={selectedService ?? ""}
              defaultSupplierId={selectedSupplierId ? Number(selectedSupplierId) : null}
              defaultPriority={Number(selectedPriority) || 3}
              defaultSprintIds={selectedSprintIds}
              suppliers={suppliers}
              selfAssigned={selfAssigned}
              pendingSubtasks={pendingSubtasks}
              onAddPendingSubtask={onAddPendingSubtask}
              onUpdatePendingSubtask={onUpdatePendingSubtask}
              onRemovePendingSubtask={onRemovePendingSubtask}
              composerOpen={subtaskComposerOpen}
              onComposerOpenChange={setSubtaskComposerOpen}
            />
            <JiraActivityFeed
              taskId={null}
              canViewHistory={false}
              readOnly={false}
              shortcutEnabled={false}
              mentionPeople={suppliers.map((s) => ({ id: s.id, name: s.name, photo_url: s.photo_url }))}
              currentUser={
                account
                  ? {
                      name: account.display_name || account.username,
                      photo_url: account.photo_url ?? null,
                      role: account.role,
                    }
                  : undefined
              }
              queuedMessages={pendingMessages}
              onQueueMessage={onQueueMessage}
              onRemoveQueuedMessage={onRemoveQueuedMessage}
              draftValue={draftMessage}
              onDraftChange={onDraftMessageChange}
              avatarInitial={initialsFor}
              avatarColor={avatarColorFor}
              roleLabels={chatRoleLabels}
            />
          </>
        )}

        {!jiraCreateLayout && (
          <>
            <div className="card-form-grid">{coreMetadataFields}</div>
            {task?.report_project && !existingProject && (
              <p className="muted">
                Vínculo anterior: {task.report_os} · {task.report_project}. Selecione a O.S. e o projeto do catálogo para salvar.
              </p>
            )}
            {additionalOptionsBlock}
            {validationHints.map((hint) => (
              <small key={hint} role="alert" className="jira-inline-error">{hint}</small>
            ))}
            <div className="actions card-editor-actions">{saveButton}</div>
          </>
        )}
      </div>

      {jiraCreateLayout && (
        <aside className="jira-sidebar-col">
          <div className="jira-info-card">
            <div className="jira-info-card-header">
              <h4>Informações</h4>
            </div>
            {coreMetadataFields}
          </div>

          {additionalOptionsBlock}

          {validationHints.map((hint) => (
            <small key={hint} role="alert" className="jira-inline-error">{hint}</small>
          ))}

          <div className="jira-sidebar-footer">{saveButton}</div>
        </aside>
      )}
    </form>
  );
}
function tagForeground(color: string) {
  const safeColor = /^#[0-9a-f]{6}$/i.test(color) ? color : "#2B4EDA";
  const rgb = [1, 3, 5].map((offset) =>
    parseInt(safeColor.slice(offset, offset + 2), 16) / 255,
  );
  const channels = rgb.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  const luminance =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return { backgroundColor: safeColor, color: luminance > 0.42 ? "#14213D" : "#FFFFFF" };
}

function TaskLabels({ labels }: { labels?: TaskLabel[] }) {
  if (!labels?.length) return null;
  return (
    <div className="task-labels" aria-label="Etiquetas do card">
      {labels.map((label, index) => (
        <span key={index} style={tagForeground(label.color)}>
          {label.text}
        </span>
      ))}
    </div>
  );
}

function PriorityIcon({ priority }: { priority: number }) {
  const meta = priorityMeta(priority);
  if (meta.key === "urgent") return <BellRing size={14} className="prio-icon urgent" aria-hidden="true" />;
  if (meta.key === "important") return <AlertCircle size={14} className="prio-icon important" aria-hidden="true" />;
  if (meta.key === "medium") return <span className="prio-dot medium" aria-hidden="true" />;
  return <ArrowDown size={14} className="prio-icon low" aria-hidden="true" />;
}

function PriorityQuickMenu({
  priority,
  disabled,
  onSelect,
}: {
  priority: number;
  disabled?: boolean;
  onSelect: (value: number) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  useDismissiblePopover(pickerRef, menuOpen && !disabled, () => setMenuOpen(false));
  const meta = priorityMeta(priority);
  return (
    <div className="prio-picker" ref={pickerRef}>
      <button
        type="button"
        className={`prio-trigger ${meta.key}`}
        title={`Prioridade: ${meta.label}`}
        aria-label={`Prioridade: ${meta.label}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          setMenuOpen((value) => !value);
        }}
      >
        <PriorityIcon priority={priority} />
        <span>{meta.label}</span>
      </button>
      {menuOpen && !disabled && (
        <div className="prio-menu" role="menu" onClick={(event) => event.stopPropagation()}>
          {PRIORITIES.map((item) => (
            <button
              key={item.value}
              type="button"
              role="menuitem"
              className={item.value === meta.value ? "active" : ""}
              onClick={() => {
                setMenuOpen(false);
                if (item.value !== meta.value) onSelect(item.value);
              }}
            >
              <PriorityIcon priority={item.value} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AssigneeAvatar({ src, name }: { src?: string | null; name: string }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  return src && src !== failedSource
    ? <img className="assignee-avatar-img" src={src} alt={name} loading="lazy" onError={() => setFailedSource(src)} />
    : <span className="assignee-avatar-initial" style={{ background: avatarColorFor(name) }} aria-label={name}>{initialsFor(name)}</span>;
}

function canDeleteCard(account: Account, task: Task, suppliers: Supplier[]) {
  if (task.board_read_only) return false;
  if (task.can_delete !== undefined) return task.can_delete;
  return account.role === "admin" || account.role === "manager" || account.role === "supplier" && suppliers.some((supplier) => supplier.id === task.supplier_id && supplier.user_id === account.id);
}

function AssigneeQuickMenu({
  task,
  boardSuppliers,
  allSuppliers,
  disabled = false,
  onSelect,
}: {
  task: Task;
  boardSuppliers: Supplier[];
  allSuppliers: Supplier[];
  disabled?: boolean;
  onSelect: (supplierId: number | null) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen]);

  const assignedSupplier = allSuppliers.find((s) => s.id === task.supplier_id);
  const assignedName = task.supplier_name ?? assignedSupplier?.name ?? null;
  const photoUrl = task.responsible_photo_url ?? assignedSupplier?.photo_url ?? null;
  const lockedByWork = task.status === "done" || task.used_minutes > 0 || task.hours_version > 0;
  const triggerTitle = assignedName
    ? lockedByWork
      ? `Responsável: ${assignedName} (troca bloqueada após apontamento/conclusão)`
      : `Responsável: ${assignedName}`
    : "Atribuir profissional";

  const needle = search.trim().toLocaleLowerCase("pt-BR");
  const filteredSuppliers = boardSuppliers.filter((sup) => {
    if (!needle) return true;
    return (
      sup.name.toLocaleLowerCase("pt-BR").includes(needle) ||
      (sup.function ?? "").toLocaleLowerCase("pt-BR").includes(needle) ||
      (sup.email ?? "").toLocaleLowerCase("pt-BR").includes(needle)
    );
  });

  return (
    <div
      className="assignee-picker"
      ref={containerRef}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={`assignee-trigger${assignedName ? "" : " unassigned"}`}
        title={triggerTitle}
        aria-label={triggerTitle}
        aria-expanded={menuOpen}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          setSearch("");
          setMenuOpen((value) => !value);
        }}
      >
        {photoUrl || assignedName ? <AssigneeAvatar src={photoUrl} name={assignedName ?? "Responsável"} /> : <UserPlus size={14} aria-hidden="true" />}
      </button>
      {menuOpen && !disabled && (
        <div className="assignee-menu" role="dialog" aria-label="Atribuir profissional">
          <input
            type="search"
            aria-label="Buscar profissional"
            className="assignee-menu-search"
            placeholder="Buscar profissional…"
            value={search}
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="assignee-menu-list" role="menu" aria-label="Lista de profissionais">
            <button
              type="button"
              role="menuitem"
              className={`assignee-menu-item${task.supplier_id === null ? " active" : ""}`}
              onClick={() => {
                setMenuOpen(false);
                if (task.supplier_id !== null) onSelect(null);
              }}
            >
              <span className="assignee-menu-avatar-empty">
                <UserRound size={14} aria-hidden="true" />
              </span>
              <span className="assignee-menu-item-text">
                <strong>Não atribuído</strong>
              </span>
              {task.supplier_id === null && <Check size={14} aria-hidden="true" />}
            </button>
            {filteredSuppliers.map((sup) => (
              <button
                key={sup.id}
                type="button"
                role="menuitem"
                className={`assignee-menu-item${sup.id === task.supplier_id ? " active" : ""}`}
                onClick={() => {
                  setMenuOpen(false);
                  if (sup.id !== task.supplier_id) onSelect(sup.id);
                }}
              >
                <AssigneeAvatar src={sup.photo_url} name={sup.name} />
                <span className="assignee-menu-item-text">
                  <strong>{sup.name}</strong>
                  {sup.function && <small>{sup.function}</small>}
                </span>
                {sup.id === task.supplier_id && <Check size={14} aria-hidden="true" />}
              </button>
            ))}
            {filteredSuppliers.length === 0 && (
              <small className="assignee-menu-empty">Nenhum profissional disponível.</small>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DraggableTask({
  task,
  suppliers,
  boardSuppliers,
  sprintNames = [],
  sprintColors = [],
  onPriority,
  onAssign,
  onDelete,
  open,
}: {
  task: Task;
  suppliers: Supplier[];
  boardSuppliers: Supplier[];
  sprintNames?: string[];
  sprintColors?: (string | undefined)[];
  onPriority?: (task: Task, priority: number) => void;
  onAssign?: (task: Task, supplierId: number | null) => void;
  onDelete?: (task: Task) => Promise<void>;
  open: (task: Task) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({
    id: task.id,
    disabled: task.board_read_only,
  });
  return (
    <article
      ref={setNodeRef}
      className={"kanban-card" + (isDragging ? " kanban-card-source-dragging" : "")}
      style={{ transform: CSS.Translate.toString(transform) }}
    >
      <div className="card-top">
        <div className="card-top-badges">
          {sprintNames.map((name, index) => (
            <span key={name} className="kanban-sprint-tag" style={sprintColorStyle(sprintColors[index])} title={`Sprint: ${name}`}>{name}</span>
          ))}
          {task.report_project && <span className="kanban-product-tag" title={`Produto: ${task.report_project}`}>{task.report_project}</span>}
          {task.work_type === "subtask" && <span className="kanban-subtask-badge">Subtarefa</span>}
          <small>{activityLabel(task.activity_number)}</small>
        </div>
        <div className="kanban-card-actions">
          {onDelete && <button type="button" className="kanban-card-delete" title="Excluir tarefa" aria-label={`Excluir atividade ${task.title}`} disabled={deleting} onPointerDown={(event) => event.stopPropagation()} onClick={async (event) => {
            event.stopPropagation();
            if (!await confirmAction(`Excluir a atividade “${task.title}”? O histórico e os apontamentos serão preservados.`)) return;
            setDeleting(true);
            try { await onDelete(task); } finally { setDeleting(false); }
          }}><Trash2 size={16} aria-hidden="true" /></button>}
          {!task.board_read_only && <button {...listeners} {...attributes} aria-label={"Arrastar " + task.title}><GripVertical size={18} aria-hidden="true" /></button>}
        </div>
      </div>
      {task.board_read_only ? <strong className="card-title">{task.title}</strong> : (
        <button className="card-title" onClick={() => open(task)}>{task.title}</button>
      )}
      <small className="card-supplier">
        Profissional responsável: {task.supplier_name ?? suppliers.find((row) => row.id === task.supplier_id)?.name ?? "Não atribuído"}
      </small>
      <TaskLabels labels={task.labels?.filter((label) => !isDuplicateSprintLabel(label.text, sprintNames))} />
      <p>{plainDescriptionPreview(task.description).slice(0, 95)}</p>
      <div className="kanban-card-meta">
        <PriorityQuickMenu
          priority={task.priority}
          disabled={task.board_read_only || !onPriority}
          onSelect={(value) => onPriority?.(task, value)}
        />
        {task.fields.some(
          (field) => field.native_key === "estimated_minutes",
        ) && (
          <span className="badge">
            {hourInput(task.estimated_minutes)}h previstas
          </span>
        )}
        {task.planned_start && (
          <span className="kanban-start-date" title="Data de início da atividade">
            <CalendarDays size={12} aria-hidden="true" /> Início {formatDatePtBr(task.planned_start)}
          </span>
        )}
        {task.checklist && task.checklist.length > 0 && (
          <span className="kanban-checklist-badge" title="Lista de verificação">
            <ListChecks size={13} aria-hidden="true" />
            {task.checklist.filter((item) => item.done).length}/{task.checklist.length}
          </span>
        )}
        {task.approval === "rejected" && (
          <span className="rejection">Corrigir horas</span>
        )}
      </div>
      <footer className="kanban-card-footer">
        <small>{task.due ? "Prazo " + formatDatePtBr(task.due) : "Sem prazo"}</small>
        <AssigneeQuickMenu
          task={task}
          boardSuppliers={boardSuppliers}
          allSuppliers={suppliers}
          disabled={task.board_read_only || !onAssign || task.status === "done" || task.used_minutes > 0 || task.hours_version > 0}
          onSelect={(supplierId) => onAssign?.(task, supplierId)}
        />
      </footer>
    </article>
  );
}
function Column({
  status,
  title,
  category,
  children,
  count,
  summary,
  canManage,
  isFirst,
  isLast,
  onRename,
  onCategory,
  onDelete,
  onMove,
  onDragStart,
  onDrop,
  canCreate,
  onAddTask,
  editing,
  onEdit,
}: {
  status: string;
  title: string;
  category: "todo" | "in_progress" | "done";
  children: React.ReactNode;
  count: number;
  summary: string;
  canManage: boolean;
  isFirst: boolean;
  isLast: boolean;
  onRename: (title: string) => void;
  onCategory: (category: "todo" | "in_progress") => void;
  onDelete: () => void;
  onMove: (delta: number) => void;
  onDragStart: () => void;
  onDrop: () => void;
  canCreate?: boolean;
  onAddTask?: () => void;
  editing: boolean;
  onEdit: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const [draft, setDraft] = useState(title);
  useEffect(() => setDraft(title), [title]);
  return (
    <section
      ref={setNodeRef}
      className={"kanban-column " + (isOver ? "over" : "")}
    >
      <header className="kanban-column-header" draggable={canManage} onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", status); onDragStart(); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); onDrop(); }}>
        <div className="kanban-column-heading">
          <i className={status} />
          {editing ? <input aria-label="Título da coluna" autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={(event) => onRename(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "Escape") { event.currentTarget.value = title; setDraft(title); event.currentTarget.blur(); } }} /> : <h3><button className="kanban-column-title" title={title} onClick={() => canManage && onEdit()}>{title}</button></h3>}
          <span className="kanban-card-count" aria-label={`${count} cards visíveis`}>{count}</span>
        </div>
        {(canManage || summary) && <div className="kanban-column-controls">
          {canManage && <>
            <select className="kanban-column-category" aria-label={`Categoria da coluna ${title}`} value={category === "done" ? "done" : category} disabled={status === "done"} onChange={(event) => onCategory(event.target.value as "todo" | "in_progress")}>
              <option value="todo">A fazer</option><option value="in_progress">Em andamento</option>{status === "done" && <option value="done">Concluído</option>}
            </select>
            <div className="kanban-column-tools">
              <button aria-label={`Mover ${title} para a esquerda`} disabled={isFirst} onClick={() => onMove(-1)}><ArrowLeft size={14} aria-hidden="true" /></button>
              <button aria-label={`Mover ${title} para a direita`} disabled={isLast} onClick={() => onMove(1)}><ArrowRight size={14} aria-hidden="true" /></button>
              <button aria-label={`Editar ${title}`} onClick={onEdit}><Pencil size={14} aria-hidden="true" /></button>
              {status.startsWith("custom_") ? <button aria-label={`Excluir ${title}`} onClick={onDelete}><Trash2 size={14} aria-hidden="true" /></button> : <span className="kanban-column-tool-placeholder" aria-hidden="true" />}
            </div>
          </>}
          {summary && <small className="kanban-column-sum">{summary}</small>}
        </div>}
      </header>
      {canCreate && onAddTask && (
        <button type="button" className="kanban-column-add-task" onClick={onAddTask}>
          <Plus size={14} aria-hidden="true" /> Adicionar tarefa
        </button>
      )}
      {children}
    </section>
  );
}
function KanbanScrollArea({ children }: { children: React.ReactNode }) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [limits, setLimits] = useState({ position: 0, maximum: 0 });

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const sync = () => {
      const maximum = Math.max(0, board.scrollWidth - board.clientWidth);
      const position = Math.min(maximum, Math.max(0, Math.round(board.scrollLeft)));
      setLimits((current) => current.position === position && current.maximum === maximum
        ? current
        : { position, maximum });
    };
    const observer = new ResizeObserver(sync);
    const observeColumns = () => {
      observer.disconnect();
      observer.observe(board);
      for (const column of board.children) observer.observe(column);
      sync();
    };
    const changes = new MutationObserver(observeColumns);
    changes.observe(board, { childList: true });
    board.addEventListener("scroll", sync, { passive: true });
    observeColumns();
    return () => {
      changes.disconnect();
      observer.disconnect();
      board.removeEventListener("scroll", sync);
    };
  }, []);

  return (
    <div className="kanban-scroll-area">
      {limits.maximum > 0 && (
        <div className="kanban-scroll-navigation">
          <label htmlFor="kanban-scroll-position">Navegar pelas colunas</label>
          <input
            id="kanban-scroll-position"
            type="range"
            min={0}
            max={limits.maximum}
            value={limits.position}
            aria-controls="kanban-columns"
            aria-valuetext={`${Math.round(limits.position / limits.maximum * 100)}% do percurso`}
            onChange={(event) => {
              const board = boardRef.current;
              if (board) board.scrollLeft = event.currentTarget.valueAsNumber;
            }}
          />
        </div>
      )}
      <div id="kanban-columns" className="kanban" ref={boardRef} role="region" aria-labelledby="kanban-heading" tabIndex={0}>
        {children}
      </div>
    </div>
  );
}

export function Board({
  query,
  suppliers: initialSuppliers = [],
  sprints = [],
  account,
  run,
  boardName,
  boardId,
  onShareBoard,
  onDeleteBoard,
  open,
}: {
  query: string;
  suppliers?: Supplier[];
  sprints?: Sprint[];
  account: Account;
  run: Run;
  boardName?: string;
  boardId?: number;
  onShareBoard?: () => void;
  onDeleteBoard?: () => void;
  open: (task: Task) => void;
}) {
  const activeBoardId = boardId ?? account.active_board_id;
  const boardSupplierQuery = useQuery({
    queryKey: ["board-suppliers", activeBoardId],
    queryFn: () => api<Supplier[]>(`/boards/${activeBoardId}/suppliers`),
    enabled: Number.isInteger(activeBoardId) && activeBoardId > 0,
  });
  const assignablePeople = useQuery({
    queryKey: ["assignable-board-suppliers", activeBoardId],
    queryFn: () => api<Supplier[]>(`/boards/${activeBoardId}/suppliers?assignable=true`),
    enabled: Number.isInteger(activeBoardId) && activeBoardId > 0,
  });
  const boardSuppliers = (boardSupplierQuery.data ?? []).filter((supplier) => supplier.active).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const suppliers = [...new Map([...initialSuppliers, ...boardSuppliers].map((supplier) => [supplier.id, supplier])).values()];
  const [creating, setCreating] = useState(false);
  const [creatingDirty, setCreatingDirty] = useState(false);
  const [creatingColumn, setCreatingColumn] = useState<string | null>(null);
  const eligibleSprints = sprints;
  const [pendingSprintMove, setPendingSprintMove] = useState<{ task: Task; status: string } | null>(null);
  const [modalSprintIds, setModalSprintIds] = useState<number[]>([]);
  const [viewPrompt, setViewPrompt] = useState<{ mode: "duplicate" | "rename"; currentName: string; view?: SavedProjectView } | null>(null);
  const [advancedQuery, setAdvancedQuery] = useState("");
  const [appliedAdvancedQuery, setAppliedAdvancedQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedAdvancedQuery(advancedQuery), 300);
    return () => window.clearTimeout(timer);
  }, [advancedQuery]);
  const [layout, setLayout] = useState<ViewLayout>("board");
  const showBoardCards = account.role === "supplier" && layout === "board";
  const rows = useQuery({
    queryKey: ["board", activeBoardId, query, appliedAdvancedQuery, showBoardCards],
    queryFn: async () => {
      const all: Task[] = [];
      let offset = 0;
      while (true) {
        const params = new URLSearchParams(query);
        params.set("limit", "200");
        params.set("offset", String(offset));
        if (showBoardCards) params.set("kanban", "true");
        if (appliedAdvancedQuery.trim()) params.set("jql", appliedAdvancedQuery.trim());
        else params.delete("jql");
        const page = await api<Task[]>(`/tasks?${params.toString()}`);
        all.push(...page);
        if (page.length < 200) return all;
        offset += page.length;
      }
    },
  });
  const columnQuery = useQuery({ queryKey: ["board-columns", activeBoardId], queryFn: () => api<ProjectColumn[]>("/board/columns") });
  const viewQuery = useQuery({ queryKey: ["board-views", activeBoardId], queryFn: () => api<SavedProjectView[]>("/board/views") });
  const shareGroups = { data: [] as { id: number; name: string }[] };
  const defaults: ProjectColumn[] = Object.entries(stages).map(([key, title], view_order) => ({ key, title, is_system: true, category: key === "done" ? "done" : key === "backlog" || key === "todo" ? "todo" : "in_progress", view_order }));
  const columns = [...(columnQuery.data?.length ? columnQuery.data : defaults)].sort((a, b) => a.view_order - b.view_order);
  const [activeViewId, setActiveViewId] = useState<number | null>(null);
  const [calendarFeedSecret, setCalendarFeedSecret] = useState("");
  const calendarFeed = useQuery({
    queryKey: ["calendar-feed"],
    queryFn: () => api<{ enabled: boolean; created_at: string | null }>("/me/calendar-feed"),
    enabled: layout === "calendar",
  });
  const calendarFeedUrl = `${window.location.origin}/api/v1/calendar/feed.ics`;
  const createCalendarFeed = () => run(async () => {
    if (calendarFeed.data?.enabled && !await confirmAction("Gerar uma nova chave invalida o endereço de assinatura atual. Continuar?")) return;
    const issued = await api<{ token: string }>("/me/calendar-feed", "POST", {});
    setCalendarFeedSecret(issued.token);
    await calendarFeed.refetch();
  });
  const revokeCalendarFeed = () => run(async () => {
    if (!await confirmAction("Revogar o feed interrompe a sincronização em todos os calendários conectados. Continuar?")) return;
    await api("/me/calendar-feed", "DELETE");
    setCalendarFeedSecret("");
    await calendarFeed.refetch();
  });
  const [filterQuery, setFilterQuery] = useState("");
  const [quickFilterIds, setQuickFilterIds] = useState<string[]>([]);
  const [quickFilterDefinitions, setQuickFilterDefinitions] = useState<BoardQuickFilter[]>(boardQuickFilters);
  const [quickSupplierId, setQuickSupplierId] = useState("");
  useEffect(() => { setQuickSupplierId(""); }, [activeBoardId]);
  useEffect(() => {
    if (!boardSupplierQuery.isSuccess) return;
    setQuickSupplierId((selected) => boardSupplierQuery.data.some((supplier) => supplier.active && String(supplier.id) === selected) ? selected : "");
  }, [boardSupplierQuery.data, boardSupplierQuery.isSuccess]);
  const [groupBy, setGroupBy] = useState("");
  const [sortBy, setSortBy] = useState("");
  const [zoom, setZoom] = useState<"month" | "quarter" | "year">("quarter");
  const [sliceBy, setSliceBy] = useState("");
  const [sliceValue, setSliceValue] = useState("");
  useEffect(() => {
    if (sliceBy !== "supplier" || !boardSupplierQuery.isSuccess) return;
    setSliceValue((selected) => boardSupplierQuery.data.some((supplier) => supplier.active && String(supplier.id) === selected) ? selected : "");
  }, [sliceBy, boardSupplierQuery.data, boardSupplierQuery.isSuccess]);
  const [sumBy, setSumBy] = useState("");
  const [descending, setDescending] = useState(false);
  const [visibleFields, setVisibleFields] = useState<string[]>([]);
  const [sharedView, setSharedView] = useState(false);
  const [sharedRoles, setSharedRoles] = useState<string[]>([]);
  const [sharedGroupIds, setSharedGroupIds] = useState<number[]>([]);
  const [editingColumn, setEditingColumn] = useState<string | null>(null);
  const [draggedColumn, setDraggedColumn] = useState<string | null>(null);
  const canManage = account.role === "admin" || account.role === "manager";
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragEnd = (event: DragEndEvent) => {
    setActiveTask(null);
    const task = rows.data?.find((row) => row.id === event.active.id);
    if (!task || task.board_read_only || !event.over) return;
    const target = typeof event.over.id === "number" ? rows.data?.find((row) => row.id === event.over!.id) : undefined;
    if (target?.board_read_only) return;
    if (!target && String(event.over.id) === task.status) return;
    if (
      target &&
      target.status === task.status &&
      target.sprint_id === task.sprint_id
    ) {
      const column = rows.data!.filter(
        (row) => !row.board_read_only && row.status === task.status && row.sprint_id === task.sprint_id,
      );
      const ordered = arrayMove(
        column,
        column.findIndex((row) => row.id === task.id),
        column.findIndex((row) => row.id === target.id),
      );
      run(() =>
        api(
          "/tasks/reorder",
          "POST",
          ordered.map((row) => ({ id: row.id, version: row.version })),
        ),
      );
    } else {
      const nextStatus = target?.status ?? String(event.over!.id);
      if (columnRequiresSprint(nextStatus) && taskSprintIds(task).length === 0) {
        const first = eligibleSprints[0];
        setModalSprintIds(first ? [first.id] : []);
        setPendingSprintMove({ task, status: nextStatus });
        return;
      }
      run(() =>
        api(`/tasks/${task.id}/move`, "POST", {
          version: task.version,
          status: nextStatus,
          priority: task.priority,
        }),
      );
    }
  };
  const onDragStart = (event: DragStartEvent) => {
    setActiveTask(rows.data?.find((row) => row.id === event.active.id) ?? null);
  };
  const selectView = (view: SavedProjectView | null) => {
    setActiveViewId(view?.id ?? null);
    setSharedView(Boolean(view?.shared));
    setSharedRoles(view?.shared_roles ?? []);
    setSharedGroupIds([]);
    const config = view?.config ?? {};
    setLayout(view?.layout ?? "board");
    setFilterQuery(String(config.query ?? ""));
    const definitions = Array.isArray(config.quickFilterDefinitions)
      ? config.quickFilterDefinitions.filter((filter: unknown): filter is BoardQuickFilter =>
          typeof filter === "object" && filter !== null &&
          typeof (filter as BoardQuickFilter).id === "string" &&
          (filter as BoardQuickFilter).id !== "pending-approval" &&
          (filter as BoardQuickFilter).id.length > 0 && (filter as BoardQuickFilter).id.length <= 80 &&
          typeof (filter as BoardQuickFilter).label === "string" &&
          (filter as BoardQuickFilter).label.trim().length > 0 && (filter as BoardQuickFilter).label.length <= 40 &&
          typeof (filter as BoardQuickFilter).query === "string" &&
          (filter as BoardQuickFilter).query.length <= 300 &&
          isQuickFilterQueryAllowed((filter as BoardQuickFilter).query),
        ).slice(0, 20)
      : boardQuickFilters;
    setQuickFilterDefinitions(definitions);
    setQuickFilterIds(Array.isArray(config.quickFilters) ? config.quickFilters.filter((id: unknown): id is string => typeof id === "string" && id !== "pending-approval" && definitions.some((item) => item.id === id)) : []);
    setAdvancedQuery(String(config.jql ?? ""));
    setGroupBy(String(config.groupBy ?? ""));
    setSortBy(String(config.sortBy ?? ""));
    setZoom(config.zoom === "month" || config.zoom === "year" ? config.zoom : "quarter");
    setSliceBy(String(config.sliceBy ?? ""));
    setSliceValue(String(config.sliceValue ?? ""));
    setSumBy(config.sumBy === "cost_cents" && !(account.role !== "supplier" && account.permissions.includes("view_financial")) ? "" : String(config.sumBy ?? ""));
    setDescending(Boolean(config.descending));
    setVisibleFields(Array.isArray(config.visibleFields) ? config.visibleFields : []);
    if (!view) { setQuickFilterIds([]); setQuickSupplierId(""); setSliceBy(""); setSliceValue(""); setSumBy(""); setDescending(false); }
  };
  const viewConfig = () => ({ query: filterQuery, quickFilters: quickFilterIds, quickFilterDefinitions, jql: advancedQuery, groupBy, sortBy, zoom, visibleFields, sliceBy, sliceValue, sumBy, descending });
  const saveView = (name?: string) => run(async () => {
    if (!name && activeViewId === null) return;
    if (name) {
      const view = await api<SavedProjectView>("/board/views", "POST", { name, layout, config: viewConfig(), shared: sharedView, shared_roles: sharedRoles, shared_group_ids: sharedGroupIds, position: viewQuery.data?.length ?? 0 });
      setActiveViewId(view.id);
    } else {
      await api(`/board/views/${activeViewId}`, "PUT", { name: viewQuery.data?.find((view) => view.id === activeViewId)?.name ?? "Visualização", layout, config: viewConfig(), shared: sharedView, shared_roles: sharedRoles, shared_group_ids: sharedGroupIds, position: viewQuery.data?.find((view) => view.id === activeViewId)?.position ?? 0 });
    }
  });
  const duplicateView = () => {
    const current = viewQuery.data?.find((view) => view.id === activeViewId);
    setViewPrompt({
      mode: "duplicate",
      currentName: current ? `${current.name} (cópia)` : "Nova visualização",
    });
  };
  const renameView = () => {
    const current = viewQuery.data?.find((view) => view.id === activeViewId);
    if (!current) return;
    setViewPrompt({
      mode: "rename",
      currentName: current.name,
      view: current,
    });
  };
  const moveView = (identity: number, delta: number) => run(async () => {
    const current = [...(viewQuery.data ?? [])].filter((view) => view.owner_id === account.id).sort((a, b) => a.position - b.position);
    const from = current.findIndex((view) => view.id === identity); const to = from + delta;
    if (from < 0 || to < 0 || to >= current.length) return;
    [current[from], current[to]] = [current[to], current[from]];
    await api("/board/views/order", "PUT", { ids: current.map((view) => view.id) });
  });
  const deleteView = () => run(async () => {
    if (activeViewId === null || !await confirmAction("Excluir esta visualização salva?")) return;
    await api(`/board/views/${activeViewId}`, "DELETE");
    setActiveViewId(null);
    setLayout("board"); setFilterQuery(""); setQuickFilterIds([]); setQuickFilterDefinitions(boardQuickFilters); setQuickSupplierId(""); setAdvancedQuery(""); setGroupBy(""); setSortBy(""); setSliceBy(""); setSliceValue(""); setSumBy(""); setVisibleFields([]); setDescending(false);
  });
  const updateColumnOrder = (ordered: ProjectColumn[]) => run(() => api("/board/columns/order", "PUT", { keys: ordered.map((column) => column.key) }));
  const addColumn = () => run(async () => {
    const created = await api<ProjectColumn>("/board/columns", "POST", { title: "Título coluna" });
    setEditingColumn(created.key);
  });
  const renameColumn = (column: ProjectColumn, title: string) => {
    setEditingColumn(null);
    if (title.trim() && title.trim() !== column.title) void run(() => api(`/board/columns/${column.key}`, "PUT", { title: title.trim() }));
  };
  const changeColumnCategory = (column: ProjectColumn, category: "todo" | "in_progress") => run(() => api(`/board/columns/${column.key}`, "PUT", { category }));
  const removeColumn = (column: ProjectColumn) => run(async () => {
    if (await confirmAction(`Excluir a coluna “${column.title}”? Ela precisa estar vazia.`)) await api(`/board/columns/${column.key}`, "DELETE");
  });
  const allTasks = rows.data ?? [];
  const meSupplierId = suppliers.find((supplier) => supplier.user_id === account.id)?.id;
  const quickFilterSuppliers = boardSuppliers;
  const scopedQuickSupplierId = boardSuppliers.some((supplier) => String(supplier.id) === quickSupplierId) ? quickSupplierId : "";
  const quickFilterQuery = quickFilterDefinitions.filter((filter) => quickFilterIds.includes(filter.id)).map((filter) => filter.query).join(" ");
  let filteredTasks = filterBoardTasks(allTasks, [filterQuery, quickFilterQuery].filter(Boolean).join(" "), columns, suppliers, sprints, meSupplierId);
  if (scopedQuickSupplierId) {
    filteredTasks = filteredTasks.filter((task) => String(task.supplier_id ?? "") === scopedQuickSupplierId);
  }
  if (sliceBy && sliceValue) filteredTasks = filteredTasks.filter((task) => {
    if (sliceBy === "sprint") return taskSprintIds(task).some((id) => String(id) === sliceValue);
    const value = sliceBy === "status" ? task.status : sliceBy === "supplier" ? task.supplier_id : sliceBy === "priority" ? normalizePriority(task.priority) : sliceBy === "report_project" ? task.report_project : sliceBy === "approval" ? task.approval : task.labels?.map((label) => label.text).includes(sliceValue) ? sliceValue : null;
    return String(value ?? "") === sliceValue;
  });
  const getSortValue = (task: Task) => sortBy === "title" ? task.title.toLocaleLowerCase("pt-BR") : sortBy === "priority" ? task.priority : sortBy === "due" ? task.due ?? "9999" : sortBy === "created_at" ? task.created_at ?? "" : sortBy === "supplier" ? suppliers.find((supplier) => supplier.id === task.supplier_id)?.name ?? "" : groupBy === "supplier" ? suppliers.find((supplier) => supplier.id === task.supplier_id)?.name ?? "" : groupBy === "priority" ? task.priority : groupBy === "sprint" ? task.sprint_id ?? 0 : groupBy === "approval" ? task.approval : groupBy === "status" ? task.status_title ?? task.status : groupBy === "parent" ? task.parent_id ?? 0 : groupBy === "work_type" ? task.work_type ?? "task" : groupBy === "report_os" ? task.report_os ?? "" : groupBy === "report_project" ? task.report_project ?? "" : task.priority;
  if (sortBy || groupBy) filteredTasks = [...filteredTasks].sort((a, b) => (String(getSortValue(a)).localeCompare(String(getSortValue(b)), "pt-BR", { numeric: true })) * (descending ? -1 : 1));
  const exportCalendar = () => run(async () => {
    if (filteredTasks.length > 5000) throw new Error("Exporte até 5.000 cards por vez; refine os filtros do calendário.");
    await downloadPost("/calendar.ics", { task_ids: filteredTasks.map((task) => task.id) });
  });
  const sliceOptions = sliceBy === "status" ? columns.map((column) => ({ value: column.key, label: column.title })) : sliceBy === "supplier" ? boardSuppliers.map((supplier) => ({ value: String(supplier.id), label: supplier.name })) : sliceBy === "sprint" ? Array.from(new Set(allTasks.flatMap((task) => taskSprintIds(task)))).map((id) => ({ value: String(id), label: sprints.find((s) => s.id === id)?.name ?? `Sprint ${id}` })) : sliceBy === "priority" ? PRIORITIES.map((item) => ({ value: String(item.value), label: item.label })) : sliceBy === "approval" ? Array.from(new Set(allTasks.map((task) => task.approval))).map((approval) => ({ value: approval, label: approvals[approval] ?? approval })) : sliceBy === "label" ? Array.from(new Set(allTasks.flatMap((task) => task.labels?.map((label) => label.text) ?? []))).map((label) => ({ value: label, label })) : sliceBy === "report_project" ? Array.from(new Set(allTasks.map((task) => task.report_project).filter((value): value is string => Boolean(value)))).map((value) => ({ value, label: value })) : [];
  const customFieldMap = new Map<string, { key: string; label: string }>();
  for (const task of allTasks) for (const field of task.fields) customFieldMap.set(field.id, { key: field.id, label: field.label });
  const availableFields: { key: string; label: string }[] = [
    { key: "title", label: "Card" }, { key: "status", label: "Status" }, { key: "supplier", label: "Profissional" }, { key: "sprint", label: "Sprint" },
    { key: "priority", label: "Prioridade" }, { key: "labels", label: "Etiquetas" }, { key: "due", label: "Prazo" }, { key: "approval", label: "Aprovação" },
    { key: "created_at", label: "Criado em" }, { key: "description", label: "Descrição" }, { key: "estimated_minutes", label: "Horas previstas" }, { key: "used_minutes", label: "Horas utilizadas" },
    { key: "parent", label: "Card pai" }, { key: "work_type", label: "Tipo de card" },
    { key: "report_os", label: "O.S." }, { key: "report_project", label: "Projeto" },
    ...customFieldMap.values(),
    ...(account.role !== "supplier" && account.permissions.includes("view_financial") ? [{ key: "cost_cents", label: "Custo aprovado" }] : []),
  ];
  const displayedFields = visibleFields.length ? visibleFields : availableFields.slice(0, 8).map((field) => field.key);
  const saveSchedule = (task: Task, planned_start: string, due: string) => run(() => api(`/tasks/${task.id}/schedule`, "PUT", { version: task.version, planned_start: planned_start || null, due: due || null }));
  const canCreateCard = account.role === "admin" || account.role === "supplier" || account.permissions.includes("create_tasks");
  const canAssignCard = account.role !== "supplier" && account.permissions.includes("create_tasks");
  const tasksByColumn = useMemo(() => {
    const grouped = new Map<string, Task[]>();
    for (const column of columns) grouped.set(column.key, []);
    for (const task of filteredTasks) {
      const bucket = grouped.get(task.status);
      if (bucket) bucket.push(task);
      else grouped.set(task.status, [task]);
    }
    return grouped;
  }, [columns, filteredTasks]);
  const closeCreateModal = async () => {
    if (creatingDirty && !await confirmAction("Descartar o preenchimento desta tarefa?")) return;
    setCreating(false);
    setCreatingColumn(null);
    setCreatingDirty(false);
  };
  const sprintColorById = new Map(sprints.map((sprint) => [sprint.id, sprint.color]));
  const sprintNameById = new Map(sprints.map((sprint) => [sprint.id, sprint.name]));
  return (
    <>
      <div className="page-intro">
        <div className="plan-page-navigation">
          <Link to="/planos" className="plan-breadcrumb-root">Meus quadros</Link>
        </div>
        <div className="plan-header-actions">
          {canCreateCard && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                setCreatingColumn("backlog");
                setCreatingDirty(false);
                setCreating(true);
              }}
            >
              <Plus size={15} aria-hidden="true" /> Nova tarefa
            </button>
          )}
          {onShareBoard && (
            <button type="button" className="primary" onClick={onShareBoard}>
              <Share2 size={15} aria-hidden="true" /> Compartilhar
            </button>
          )}
          {onDeleteBoard && <button type="button" className="danger" onClick={onDeleteBoard}>Excluir quadro</button>}
        </div>
      </div>
      <div className="plan-view-pills" role="tablist" aria-label="Visualizações do quadro">
        {(
          [
            ["table", "Grade", Table2],
            ["board", "Quadro", Columns3],
            ["calendar", "Calendário", CalendarDays],
            ["charts", "Gráficos", BarChart3],
          ] as const
        ).map(([key, label, Icon], index, items) => (
          <button
            key={key}
            type="button"
            role="tab"
            tabIndex={layout === key ? 0 : -1}
            aria-selected={layout === key}
            className={"plan-view-pill" + (layout === key ? " active" : "")}
            onClick={() => setLayout(key)}
            onKeyDown={(event) => {
              let nextIndex = -1;
              if (event.key === "ArrowRight") nextIndex = (index + 1) % items.length;
              else if (event.key === "ArrowLeft") nextIndex = (index - 1 + items.length) % items.length;
              else if (event.key === "Home") nextIndex = 0;
              else if (event.key === "End") nextIndex = items.length - 1;
              if (nextIndex < 0) return;
              event.preventDefault();
              setLayout(items[nextIndex][0]);
              const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]');
              buttons?.[nextIndex]?.focus();
            }}
          >
            <Icon size={15} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      <ModalDialog
        open={creating}
        ariaLabel="Nova tarefa"
        className="planner-modal jira-modal"
        focusKey={creatingColumn ?? "new"}
        onRequestClose={() => void closeCreateModal()}
      >
        <div className="jira-modal-topbar">
          <div className="jira-breadcrumb">
            <span className="jira-key-badge">{boardName ?? "Kanban"}</span>
            <span>/</span>
            <strong>
              {creatingColumn
                ? `Nova tarefa em ${columns.find((col) => col.key === creatingColumn)?.title ?? creatingColumn}`
                : "Nova tarefa"}
            </strong>
          </div>
          <div className="jira-topbar-actions">
            <button
              type="button"
              className="jira-icon-btn"
              aria-label="Fechar"
              onClick={() => void closeCreateModal()}
            >
              <X size={18} aria-hidden="true" /> Fechar
            </button>
          </div>
        </div>
        <CreateTaskForm
          account={account}
          suppliers={suppliers}
          boardId={activeBoardId}
          selfAssigned={account.role === "supplier"}
          initialStatus={creatingColumn}
          run={run}
          onDirtyChange={setCreatingDirty}
          close={() => {
            setCreating(false);
            setCreatingColumn(null);
            setCreatingDirty(false);
          }}
        />
      </ModalDialog>
      <ViewTools views={viewQuery.data ?? []} activeId={activeViewId} currentUserId={account.id} layout={layout} query={filterQuery} groupBy={groupBy} sortBy={sortBy} zoom={zoom} fields={availableFields} visibleFields={displayedFields} sliceBy={sliceBy} sliceValue={sliceValue} sliceOptions={sliceOptions} sumBy={sumBy} descending={descending} financial={account.role !== "supplier" && account.permissions.includes("view_financial")} shared={sharedView} sharedRoles={sharedRoles} sharedGroupIds={sharedGroupIds} groups={shareGroups.data ?? []} canShare={account.permissions.includes("manage_planning")}
          onSelect={selectView} onLayout={setLayout} onQuery={setFilterQuery} onGroup={setGroupBy} onSort={setSortBy} onZoom={setZoom}
          onSliceBy={setSliceBy} onSliceValue={setSliceValue} onSum={setSumBy} onDirection={() => setDescending((current) => !current)} onShared={(value) => { setSharedView(value); setSharedRoles(value ? ["admin", "manager"] : []); if (!value) setSharedGroupIds([]); }} onSharedRoles={setSharedRoles} onSharedGroupIds={setSharedGroupIds}
          onToggleField={(field) => setVisibleFields(() => displayedFields.includes(field) ? displayedFields.filter((key) => key !== field) : [...displayedFields, field])}
          onMoveField={(field, delta) => setVisibleFields(() => { const next = [...displayedFields]; const from = next.indexOf(field); const to = from + delta; if (to >= 0 && to < next.length) [next[from], next[to]] = [next[to], next[from]]; return next; })}
          onSave={saveView} onDuplicate={duplicateView} onDelete={deleteView} onRename={renameView} onMoveView={moveView} />
      {boardSupplierQuery.isPending && <p role="status" className="muted">Carregando profissionais do quadro…</p>}
      {boardSupplierQuery.isError && <p role="alert">Não foi possível carregar os profissionais do quadro. <button type="button" onClick={() => void boardSupplierQuery.refetch()}>Tentar novamente</button></p>}
      {layout === "board" && (
        <QuickFilters
          filters={quickFilterDefinitions}
          active={quickFilterIds}
          suppliers={quickFilterSuppliers}
          selectedSupplierId={scopedQuickSupplierId}
          onSupplierChange={setQuickSupplierId}
          onChange={setQuickFilterIds}
          onFiltersChange={setQuickFilterDefinitions}
        />
      )}
      {rows.isPending ? (
        <Empty>Carregando quadro…</Empty>
      ) : rows.isError ? (
        <Empty>{rows.error.message}</Empty>
      ) : (
        <>
        {layout === "charts" ? <PlanChartsView tasks={filteredTasks} columns={columns} suppliers={suppliers} /> : layout === "table" ? <ProjectTable tasks={filteredTasks} columns={columns} suppliers={suppliers} sprints={sprints} fields={availableFields} visibleFields={displayedFields} groupBy={groupBy} sumBy={sumBy} open={open} /> : layout === "timeline" ? <TimelineView tasks={filteredTasks} columns={columns} suppliers={suppliers} sprints={sprints} zoom={zoom} account={account} saveSchedule={saveSchedule} open={open} /> : layout === "calendar" ? <CalendarView tasks={filteredTasks} sprints={sprints} open={open} canSchedule={account.permissions.includes("create_tasks")} saveSchedule={saveSchedule} onExportCalendar={exportCalendar} calendarFeedActive={calendarFeed.data?.enabled ?? false} calendarFeedLoading={calendarFeed.isPending} calendarFeedUrl={calendarFeedUrl} calendarFeedSecret={calendarFeedSecret} onCreateCalendarFeed={createCalendarFeed} onRevokeCalendarFeed={revokeCalendarFeed} onCopyCalendarFeedUrl={() => run(() => navigator.clipboard.writeText(calendarFeedUrl))} onCopyCalendarFeedSecret={() => run(() => navigator.clipboard.writeText(calendarFeedSecret))} /> : <DndContext
          sensors={sensors}
          autoScroll={{ acceleration: 2, interval: 20, threshold: { x: 0.08, y: 0.08 }, layoutShiftCompensation: false, canScroll: (element) => element.classList.contains("kanban") }}
          collisionDetection={(args) => {
            const columnKeys = new Set(columns.map((column) => column.key));
            const columnContainers = args.droppableContainers.filter((container) => columnKeys.has(String(container.id)));
            const hit = pointerWithin({ ...args, droppableContainers: columnContainers });
            const activeTask = rows.data?.find((row) => row.id === args.active.id);
            if (!hit.length) return closestCorners({ ...args, droppableContainers: columnContainers });
            // Dentro de outra coluna, qualquer ponto vale: solta na coluna, mesmo sobre outro card.
            if (!activeTask || String(hit[0].id) !== activeTask.status) return [hit[0]];
            // Na mesma coluna, reordena pelos cards.
            const cards = args.droppableContainers.filter((container) => container.id !== args.active.id && !columnKeys.has(String(container.id)) && rows.data?.find((row) => row.id === container.id)?.status === activeTask.status);
            const near = closestCenter({ ...args, droppableContainers: cards });
            return near.length ? near : [hit[0]];
          }}
          onDragEnd={onDragEnd}
          onDragStart={onDragStart}
          onDragCancel={() => setActiveTask(null)}
        >
          <div data-board-dragging={activeTask ? "true" : undefined} style={{ display: "contents" }}><KanbanScrollArea>
            {columns.map((column, columnIndex) => {
              const columnTasks = tasksByColumn.get(column.key) ?? [];
              return (
              <Column
                key={column.key}
                status={column.key}
                title={column.title}
                category={column.category ?? (column.key === "done" ? "done" : "in_progress")}
                canManage={canManage}
                isFirst={columnIndex === 0}
                isLast={columnIndex === columns.length - 1}
                editing={editingColumn === column.key}
                onEdit={() => setEditingColumn(column.key)}
                onRename={(title) => renameColumn(column, title)}
                onCategory={(category) => changeColumnCategory(column, category)}
                onDelete={() => removeColumn(column)}
                onMove={(delta) => {
                  const next = [...columns]; const target = columnIndex + delta;
                  if (target < 0 || target >= next.length) return;
                  [next[columnIndex], next[target]] = [next[target], next[columnIndex]];
                  updateColumnOrder(next);
                }}
                onDragStart={() => setDraggedColumn(column.key)}
                onDrop={() => {
                  if (!draggedColumn || draggedColumn === column.key) return;
                  const next = [...columns]; const from = next.findIndex((item) => item.key === draggedColumn); const to = next.findIndex((item) => item.key === column.key);
                  next.splice(to, 0, next.splice(from, 1)[0]); setDraggedColumn(null); updateColumnOrder(next);
                }}
                canCreate={canCreateCard && isCreationColumnAllowed(column.key)}
                onAddTask={() => {
                  setCreatingColumn(column.key);
                  setCreatingDirty(false);
                  setCreating(true);
                }}
                count={columnTasks.length}
                summary={sumBy === "estimated_minutes" ? `${new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(columnTasks.reduce((sum, task) => sum + task.estimated_minutes, 0) / 60)} h previstas` : sumBy === "used_minutes" ? `${new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(columnTasks.reduce((sum, task) => sum + task.used_minutes, 0) / 60)} h utilizadas` : sumBy === "cost_cents" && account.role !== "supplier" && account.permissions.includes("view_financial") ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(columnTasks.reduce((sum, task) => sum + (task.cost_cents ?? 0), 0) / 100) : sumBy === "count" ? `${columnTasks.length} cards` : ""}
              >
                {
                  <SortableContext
                    items={columnTasks.map((task) => task.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {columnTasks.map((task) => (
                      <DraggableTask
                        key={task.id}
                        task={task}
                        suppliers={suppliers}
                        boardSuppliers={assignablePeople.data ?? []}
                        sprintColors={taskSprintIds(task).map((id) => sprintColorById.get(id))}
                        sprintNames={taskSprintIds(task).map((id) => sprintNameById.get(id) ?? `Sprint #${id}`)}
                        onPriority={account.role !== "supplier" && task.status !== "done" ? (item, priority) =>
                          run(() =>
                            api(`/tasks/${item.id}/move`, "POST", {
                              version: item.version,
                              status: item.status,
                              priority,
                            }),
                          )
                          : undefined}
                        onAssign={canAssignCard && task.status !== "done" ? (item, supplierId) =>
                          run(() =>
                            api(`/tasks/${item.id}/supplier`, "PUT", {
                              version: item.version,
                              supplier_id: supplierId,
                            }),
                          )
                          : undefined}
                        onDelete={canDeleteCard(account, task, suppliers) ? (item) => run(() => deleteTask(item)) : undefined}
                        open={open}
                      />
                    ))}
                  </SortableContext>
                }
              </Column>
              );
            })}
            {canManage && <button className="kanban-add-column" aria-label="Adicionar coluna ao Kanban" title="Adicionar coluna" onClick={addColumn}><Plus size={22} aria-hidden="true" /></button>}
          </KanbanScrollArea></div>
          <DragOverlay dropAnimation={{ duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
            {activeTask ? (
              <article className="kanban-card kanban-card-overlay" aria-hidden="true">
                <div className="card-top">
                  <div className="card-top-badges">
                    {taskSprintIds(activeTask).map((id) => (
                      <span key={id} className="kanban-sprint-tag" style={sprintColorStyle(sprintColorById.get(id))}>
                        {sprintNameById.get(id) ?? `Sprint #${id}`}
                      </span>
                    ))}
                    <small>{activityLabel(activeTask.activity_number)}</small>
                  </div>
                  <GripVertical size={18} aria-hidden="true" />
                </div>
                <div className="card-title">{activeTask.title}</div>
                <small className="card-supplier">
                  Profissional responsável: {suppliers.find((row) => row.id === activeTask.supplier_id)?.name ?? "Não atribuído"}
                </small>
                <TaskLabels
                  labels={activeTask.labels?.filter(
                    (label) =>
                      !isDuplicateSprintLabel(
                        label.text,
                        taskSprintIds(activeTask).map((id) => sprintNameById.get(id) ?? `Sprint #${id}`),
                      ),
                  )}
                />
                <p>{plainDescriptionPreview(activeTask.description).slice(0, 95)}</p>
                <div>
                  {activeTask.fields.some((field) => field.native_key === "estimated_minutes") && (
                    <span className="badge">{hourInput(activeTask.estimated_minutes)}h previstas</span>
                  )}
                  {activeTask.approval === "rejected" && <span className="rejection">Corrigir horas</span>}
                </div>
                <div className="kanban-card-dates">
                  {activeTask.planned_start && (
                    <span className="kanban-start-date">Início {formatDatePtBr(activeTask.planned_start)}</span>
                  )}
                  <small>{activeTask.due ? "Prazo " + formatDatePtBr(activeTask.due) : "Sem prazo"}</small>
                </div>
              </article>
            ) : null}
          </DragOverlay>
        </DndContext>}
        </>
      )}
      <ModalDialog
        open={Boolean(pendingSprintMove)}
        ariaLabel="Vincular Sprint"
        className="planner-modal"
        style={{ width: "min(520px, 100%)" }}
        focusKey={pendingSprintMove ? `${pendingSprintMove.task.id}-${pendingSprintMove.status}` : undefined}
        onRequestClose={() => setPendingSprintMove(null)}
      >
        {pendingSprintMove && (
          <>
            <div className="planner-modal-topbar">
              <div className="planner-modal-topbar-left">
                <span className="eyebrow">VÍNCULO DE SPRINT</span>
                <strong>Vincular Sprint obrigatória</strong>
              </div>
              <button type="button" aria-label="Fechar" onClick={() => setPendingSprintMove(null)}>
                <X size={18} aria-hidden="true" /> Fechar
              </button>
            </div>
            <div style={{ padding: "20px 24px", overflowY: "auto" }}>
              <p className="muted" style={{ marginTop: 0 }}>
                Para mover <strong>{pendingSprintMove.task.title}</strong> para{" "}
                <strong>{columns.find((col) => col.key === pendingSprintMove.status)?.title ?? pendingSprintMove.status}</strong>, selecione uma ou mais sprints:
              </p>
              {eligibleSprints.length > 0 ? (
                <>
                  <div className="field-block">
                    <span className="field-title">Sprints</span>
                    <div className="os-chip-picker">
                      {eligibleSprints.map((sprint) => {
                        const active = modalSprintIds.includes(sprint.id);
                        return (
                          <button
                            key={sprint.id}
                            type="button"
                            className={`os-chip${active ? " active" : ""}`}
                            aria-pressed={active}
                            onClick={() =>
                              setModalSprintIds((prev) =>
                                prev.includes(sprint.id) ? prev.filter((id) => id !== sprint.id) : [...prev, sprint.id],
                              )
                            }
                            style={sprintColorStyle(sprint.color)}
                            title={`${sprint.name} (${formatDatePtBr(sprint.starts)} a ${formatDatePtBr(sprint.ends)})`}
                          >
                            {active && <Check size={14} aria-hidden="true" />} {sprint.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="actions" style={{ justifyContent: "flex-end", marginTop: "16px" }}>
                    <button type="button" onClick={() => setPendingSprintMove(null)}>
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="primary"
                      disabled={modalSprintIds.length === 0}
                      onClick={() => {
                        const moveReq = pendingSprintMove;
                        const chosenIds = [...modalSprintIds];
                        setPendingSprintMove(null);
                        void run(() =>
                          api(`/tasks/${moveReq.task.id}/move`, "POST", {
                            version: moveReq.task.version,
                            status: moveReq.status,
                            priority: moveReq.task.priority,
                            sprint_ids: chosenIds,
                            sprint_id: chosenIds[chosenIds.length - 1],
                          }),
                        );
                      }}
                    >
                      Vincular e mover
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>Nenhuma sprint cadastrada encontrada.</p>
                  <div className="actions" style={{ justifyContent: "flex-end", marginTop: "16px" }}>
                    <button type="button" onClick={() => setPendingSprintMove(null)}>
                      Fechar
                    </button>
                    <Link className="primary" to="/sprints" onClick={() => setPendingSprintMove(null)}>
                      Ir para Configuração de Sprints
                    </Link>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </ModalDialog>
      <PromptDialog
        open={Boolean(viewPrompt)}
        eyebrow="VISUALIZAÇÃO"
        title={viewPrompt?.mode === "duplicate" ? "Duplicar visualização" : "Renomear visualização"}
        fieldLabel={viewPrompt?.mode === "duplicate" ? "Nome da cópia" : "Novo nome da visualização"}
        initialValue={viewPrompt?.currentName ?? ""}
        confirmLabel="Salvar"
        maxLength={80}
        onCancel={() => setViewPrompt(null)}
        onConfirm={(value) => {
          const promptState = viewPrompt;
          setViewPrompt(null);
          if (!promptState) return;
          if (promptState.mode === "duplicate") {
            void run(async () => {
              const created = await api<SavedProjectView>("/board/views", "POST", {
                name: value,
                layout,
                config: viewConfig(),
                shared: false,
                shared_roles: [],
                shared_group_ids: [],
                position: viewQuery.data?.length ?? 0,
              });
              setActiveViewId(created.id);
            });
          } else if (promptState.view && value !== promptState.view.name) {
            const view = promptState.view;
            void run(() =>
              api(`/board/views/${view.id}`, "PUT", {
                name: value,
                layout: view.layout,
                config: view.config,
                shared: view.shared ?? false,
                shared_roles: view.shared_roles ?? [],
                shared_group_ids: view.shared_group_ids ?? [],
                position: view.position,
              }),
            );
          }
        }}
      />
    </>
  );
}
export function TaskDetail({
  identity,
  account,
  suppliers,
  run,
  close,
  onOpenTask,
}: {
  identity: number;
  account: Account;
  suppliers: Supplier[];
  run: Run;
  close: () => void;
  onOpenTask?: (taskId: number) => void;
}) {
  const detail = useQuery({
    queryKey: ["task", identity],
    queryFn: () => api<Task>("/tasks/" + identity),
  });
  const watchState = useQuery({
    queryKey: ["task-watch", identity],
    queryFn: () => api<{ watching: boolean }>(`/tasks/${identity}/watch`),
  });
  const sprintOptionsQuery = useQuery(sprintCreationOptionsQueryOptions());
  const boardColumnsQuery = useQuery(boardColumnsQueryOptions(account.active_board_id));
  const workCatalog = useWorkCatalog();
  const assignableQuery = useQuery({
    queryKey: ["assignable-board-suppliers", account.active_board_id],
    queryFn: () => api<Supplier[]>(`/boards/${account.active_board_id}/suppliers?assignable=true`),
    enabled: Number.isInteger(account.active_board_id) && account.active_board_id > 0,
  });
  const [tab, setTab] = useState("activity");
  const [actionError, setActionError] = useState("");
  const [pendingCompletion, setPendingCompletion] = useState(false);
  const [resolutionDraft, setResolutionDraft] = useState<NonNullable<Task["resolution"]>>("Done");
  const [pendingStatusMove, setPendingStatusMove] = useState<string | null>(null);
  const [statusModalSprintIds, setStatusModalSprintIds] = useState<number[]>([]);
  const [reopenPromptStatus, setReopenPromptStatus] = useState<string | null>(null);
  const [rejectPromptOpen, setRejectPromptOpen] = useState(false);
  const [unsavedCloseOpen, setUnsavedCloseOpen] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState("");
  const [supplierDraft, setSupplierDraft] = useState<number | null>(null);
  const [priorityDraft, setPriorityDraft] = useState<number>(3);
  const [sprintIdsDraft, setSprintIdsDraft] = useState<number[]>([]);
  const [projectIdDraft, setProjectIdDraft] = useState<number | null>(null);
  const [serviceDraft, setServiceDraft] = useState("");
  const [plannedStartDraft, setPlannedStartDraft] = useState("");
  const [dueDraft, setDueDraft] = useState("");
  const [labelsDraft, setLabelsDraft] = useState<TaskLabel[]>([]);
  const [checklistDraft, setChecklistDraft] = useState<ChecklistItem[]>([]);
  const [newLabelText, setNewLabelText] = useState("");
  const [chatDraft, setChatDraft] = useState("");
  const [hoursDirty, setHoursDirty] = useState(false);
  const [fieldBuilderDirty, setFieldBuilderDirty] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [showPlanning, setShowPlanning] = useState(false);
  const [subtaskComposerOpen, setSubtaskComposerOpen] = useState(false);
  const [editingFields, setEditingFields] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useDismissiblePopover(moreMenuRef, moreMenuOpen, () => setMoreMenuOpen(false));

  useEffect(() => {
    setActionError("");
    setEditingTitle(false);
    setEditingDesc(false);
    setEditingFields(false);
    setNewLabelText("");
    setChatDraft("");
    setHoursDirty(false);
    setFieldBuilderDirty(false);
    setUnsavedCloseOpen(false);
    setPendingCompletion(false);
    setPendingStatusMove(null);
    setReopenPromptStatus(null);
    setRejectPromptOpen(false);
    setShowChecklist(false);
    setShowAttachments(false);
    setShowPlanning(false);
    setSubtaskComposerOpen(false);
    setMoreMenuOpen(false);
  }, [identity]);

  useEffect(() => {
    const source = detail.data;
    if (!source) return;
    setTitleDraft(source.title);
    setDescDraft(source.description ?? "");
    setSupplierDraft(source.supplier_id ?? null);
    setPriorityDraft(normalizePriority(source.priority));
    setSprintIdsDraft(taskSprintIds(source));
    setProjectIdDraft(source.project_id ?? null);
    setServiceDraft(source.report_service ?? "");
    setPlannedStartDraft(source.planned_start ?? "");
    setDueDraft(source.due ?? "");
    setLabelsDraft(source.labels ?? []);
    setChecklistDraft(source.checklist ?? []);
    setNewLabelText("");
  }, [detail.data]);

  const anyDialogOverlayOpen =
    pendingCompletion ||
    unsavedCloseOpen ||
    Boolean(pendingStatusMove) ||
    Boolean(reopenPromptStatus) ||
    rejectPromptOpen;

  useEffect(() => {
    const taskData = detail.data;
    if (!taskData || taskData.status === "done" || taskData.work_type === "subtask") return;
    if (editingTitle || editingDesc || editingFields || anyDialogOverlayOpen) return;
    if (!account.permissions.includes("create_tasks")) return;
    const onShiftC = (event: KeyboardEvent) => {
      if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key !== "C" && event.key !== "c") return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      event.preventDefault();
      setSubtaskComposerOpen(true);
    };
    window.addEventListener("keydown", onShiftC);
    return () => window.removeEventListener("keydown", onShiftC);
  }, [detail.data, account.permissions, editingTitle, editingDesc, editingFields, anyDialogOverlayOpen]);

  const loadedTask = detail.data;
  const loadedSprintIds = loadedTask ? taskSprintIds(loadedTask) : [];
  const titleChanged = Boolean(loadedTask) && titleDraft.trim() !== loadedTask!.title;
  const descChanged = Boolean(loadedTask) && descDraft.trim() !== (loadedTask!.description ?? "").trim();
  const supplierChanged = Boolean(loadedTask) && supplierDraft !== (loadedTask!.supplier_id ?? null);
  const priorityChanged = Boolean(loadedTask) && priorityDraft !== normalizePriority(loadedTask!.priority);
  const sprintsChanged = Boolean(loadedTask) && JSON.stringify(sprintIdsDraft) !== JSON.stringify(loadedSprintIds);
  const projectChanged = Boolean(loadedTask) && projectIdDraft !== (loadedTask!.project_id ?? null);
  const serviceChanged = Boolean(loadedTask) && serviceDraft !== (loadedTask!.report_service ?? "");
  const plannedStartChanged = Boolean(loadedTask) && plannedStartDraft !== (loadedTask!.planned_start ?? "");
  const dueChanged = Boolean(loadedTask) && dueDraft !== (loadedTask!.due ?? "");
  const scheduleChanged = plannedStartChanged || dueChanged;
  const labelsChanged = Boolean(loadedTask) && JSON.stringify(labelsDraft) !== JSON.stringify(loadedTask!.labels ?? []);
  const checklistChanged = Boolean(loadedTask) && JSON.stringify(checklistDraft) !== JSON.stringify(loadedTask!.checklist ?? []);

  const hasCardFieldChanges =
    titleChanged ||
    descChanged ||
    supplierChanged ||
    priorityChanged ||
    sprintsChanged ||
    projectChanged ||
    serviceChanged ||
    scheduleChanged ||
    labelsChanged ||
    checklistChanged;

  const hasUnsavedChanges =
    hasCardFieldChanges ||
    editingFields ||
    Boolean(newLabelText.trim()) ||
    Boolean(chatDraft.trim()) ||
    hoursDirty ||
    fieldBuilderDirty;

  const requestCloseDetail = () => {
    if (hasUnsavedChanges) {
      setUnsavedCloseOpen(true);
      return;
    }
    close();
  };

  if (!loadedTask)
    return (
      <ModalDialog open={true} ariaLabel="Carregando atividade" focusKey={identity} onRequestClose={close}>
        <div className="jira-modal-topbar">
          <strong>Carregando card</strong>
          <button type="button" className="jira-icon-btn" onClick={close}>
            <X size={18} aria-hidden="true" /> Fechar
          </button>
        </div>
        <div style={{ padding: "24px" }}>
          <Empty>{detail.error?.message ?? "Carregando card…"}</Empty>
        </div>
      </ModalDialog>
    );
  const task = loadedTask;
  const runDetailAction: Run = async (action, options) => {
    setActionError("");
    try {
      await run(action, { rethrow: true });
    } catch (error) {
      setActionError((error as Error).message || "Não foi possível concluir a operação.");
      if (options?.rethrow) throw error;
    }
  };
  const canConfigure =
    account.permissions.includes("configure_cards") ||
    account.permissions.includes("create_tasks");
  const canEditTask = account.permissions.includes("create_tasks") && task.status !== "done";
  const allSprints = sprintOptionsQuery.data ?? [];
  const boardColumns = [...(boardColumnsQuery.data?.length
    ? boardColumnsQuery.data
    : Object.entries(stages).map(([key, title], view_order) => ({
        key,
        title,
        is_system: true,
        category: key === "done" ? "done" : key === "backlog" || key === "todo" ? "todo" : "in_progress",
        view_order,
      })))]
    .sort((a, b) => a.view_order - b.view_order);
  const currentSprintIds = taskSprintIds(task);
  const sprintById = new Map(allSprints.map((s) => [s.id, s]));
  const availableToAdd = allSprints.filter((s) => !sprintIdsDraft.includes(s.id));
  const canEditSprints = task.status !== "done";
  const requiresAtLeastOne = columnRequiresSprint(task.status);
  const assignableSuppliers = (assignableQuery.data?.length ? assignableQuery.data : suppliers)
    .filter((s) => s.active || s.id === task.supplier_id);
  const displayedSupplierId = supplierDraft ?? task.supplier_id;
  const assignedSupplier = suppliers.find((s) => s.id === displayedSupplierId)
    ?? assignableSuppliers.find((s) => s.id === displayedSupplierId);
  const assignedName =
    (displayedSupplierId === task.supplier_id ? task.supplier_name : undefined) ??
    assignedSupplier?.name ??
    "Não atribuído";
  const assignedPhoto =
    (displayedSupplierId === task.supplier_id ? task.responsible_photo_url : undefined) ??
    assignedSupplier?.photo_url ??
    null;
  const ownSupplierId =
    suppliers.find((s) => s.user_id === account.id)?.id ??
    assignableSuppliers.find((s) => s.user_id === account.id)?.id;
  const canChangeResponsible =
    canEditTask && task.used_minutes === 0 && task.hours_version === 0 && account.role !== "supplier";
  const canEditStartDate =
    task.status !== "done" &&
    (canEditTask || (account.role === "supplier" && ownSupplierId != null && task.supplier_id === ownSupplierId));
  const canSaveAnyField = task.status !== "done" && (canEditTask || canEditStartDate || canEditSprints);
  const todayIso = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const effectiveDue = dueDraft || (!dueChanged ? task.due ?? "" : "");
  const isOverdue = Boolean(effectiveDue && effectiveDue < todayIso && task.status !== "done");
  const workTypeLabels: Record<string, string> = {
    epic: "Épico",
    story: "História",
    task: "Tarefa",
    bug: "Bug",
    subtask: "Subtarefa",
  };
  const visibleLabels = labelsDraft.filter(
    (label) =>
      !isDuplicateSprintLabel(
        label.text,
        sprintIdsDraft.map((id) => sprintById.get(id)?.name ?? ""),
      ),
  );
  const catalogOrders = workCatalog.data?.orders ?? [];
  const catalogProjects = workCatalog.data?.projects ?? [];
  const catalogServices = workCatalog.data?.services ?? [];
  const taskOrder = catalogOrders.find((order) => order.code === task.report_os);
  const orderProjects = taskOrder
    ? catalogProjects.filter((project) => project.order_id === taskOrder.id)
    : [];
  const buildTaskPutPayload = (base: Task, overrides: Record<string, unknown>) => ({
    version: base.version,
    title: base.title,
    description: base.description ?? "",
    report_os: base.report_os ?? "",
    report_project: base.report_project ?? "",
    project_id: base.project_id ?? null,
    report_service: base.report_service ?? "",
    supplier_id: base.supplier_id,
    assignee_user_id: base.assignee_user_id ?? null,
    due: base.due ?? null,
    planned_start: base.planned_start ?? null,
    priority: normalizePriority(base.priority),
    work_type: base.work_type ?? "task",
    parent_id: base.parent_id ?? null,
    labels: base.labels ?? [],
    ...overrides,
  });

  const saveAllPendingChanges = async (): Promise<boolean> => {
    if (!hasCardFieldChanges || savingAll) return true;
    setActionError("");
    if (titleChanged && !titleDraft.trim()) {
      setActionError("Informe o título da atividade antes de salvar.");
      return false;
    }
    if (descChanged && !descDraft.trim()) {
      setActionError("Informe uma descrição antes de salvar.");
      return false;
    }
    if (plannedStartDraft && dueDraft && plannedStartDraft > dueDraft) {
      setActionError("A data de início não pode ser posterior ao prazo.");
      return false;
    }
    if (sprintsChanged && requiresAtLeastOne && sprintIdsDraft.length === 0) {
      setActionError("Esta coluna exige ao menos uma sprint vinculada.");
      return false;
    }
    const putPayloadNeeded =
      canEditTask &&
      (titleChanged || descChanged || projectChanged || serviceChanged || labelsChanged);
    const chosenProject = orderProjects.find((p) => p.id === projectIdDraft);
    const resolvedProjectName = chosenProject?.name ?? task.report_project ?? "";
    const resolvedServiceName = serviceDraft || task.report_service || "";
    const resolvedSupplierId = supplierDraft ?? task.supplier_id;
    if (
      putPayloadNeeded &&
      (!task.report_os || !resolvedProjectName || !resolvedServiceName || !resolvedSupplierId)
    ) {
      setEditingFields(true);
      setActionError("Preencha O.S., projeto, serviço e responsável nos campos estruturais antes de salvar.");
      return false;
    }

    setSavingAll(true);
    try {
      await runDetailAction(
        async () => {
          let latestTask = task;
          if (supplierChanged && canChangeResponsible) {
            latestTask = await api<Task>(`/tasks/${identity}/supplier`, "PUT", {
              version: latestTask.version,
              supplier_id: supplierDraft,
            });
          }
          if (putPayloadNeeded) {
            latestTask = await api<Task>(
              `/tasks/${identity}`,
              "PUT",
              buildTaskPutPayload(latestTask, {
                version: latestTask.version,
                title: titleDraft.trim() || latestTask.title,
                description: descDraft.trim() || latestTask.description,
                project_id: projectIdDraft,
                report_project: resolvedProjectName,
                report_service: resolvedServiceName,
                labels: labelsDraft,
                priority: priorityDraft,
                planned_start: plannedStartDraft || null,
                due: dueDraft || null,
                supplier_id: supplierDraft ?? latestTask.supplier_id,
              }),
            );
          } else {
            if (scheduleChanged) {
              latestTask = await api<Task>(`/tasks/${identity}/schedule`, "PUT", {
                version: latestTask.version,
                planned_start: plannedStartDraft || null,
                due: canEditTask ? (dueDraft || null) : (latestTask.due ?? null),
              });
            }
            if (priorityChanged && canEditTask) {
              latestTask = await api<Task>(`/tasks/${identity}/move`, "POST", {
                version: latestTask.version,
                status: latestTask.status,
                priority: priorityDraft,
              });
            }
          }
          if (sprintsChanged && canEditSprints) {
            latestTask = await api<Task>(`/tasks/${identity}/sprints`, "PUT", {
              version: latestTask.version,
              sprint_ids: sprintIdsDraft,
            });
          }
          if (checklistChanged && task.status !== "done") {
            await api<Task>(`/tasks/${identity}/checklist`, "PUT", {
              version: latestTask.version,
              checklist: checklistDraft,
            });
          }
          setEditingTitle(false);
          setEditingDesc(false);
          await detail.refetch();
        },
        { rethrow: true },
      );
      return true;
    } catch {
      return false;
    } finally {
      setSavingAll(false);
    }
  };

  const applyInlineTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setActionError("Informe o título da atividade.");
      return;
    }
    setTitleDraft(trimmed);
    setEditingTitle(false);
  };

  const applyInlineDescription = () => {
    const trimmed = descDraft.trim();
    if (!trimmed) {
      setActionError("Informe uma descrição antes de aplicar.");
      return;
    }
    setDescDraft(trimmed);
    setEditingDesc(false);
  };

  return (
    <ModalDialog
      open={true}
      className="planner-modal jira-modal"
      focusKey={identity}
      ariaLabel={"Atividade " + task.title}
      onRequestClose={requestCloseDetail}
    >
      <div className="jira-modal-topbar">
        <div className="jira-breadcrumb">
          <span className="jira-key-badge">
            {workTypeLabels[task.work_type ?? "task"] ?? "Tarefa"} · {activityLabel(task.activity_number)}
          </span>
          <div className="jira-topbar-tabs">
            <button
              type="button"
              aria-pressed={tab === "activity"}
              onClick={() => setTab("activity")}
            >
              Detalhes e fluxo
            </button>
            {canConfigure && (
              <button
                type="button"
                aria-pressed={tab === "schema"}
                onClick={() => setTab("schema")}
              >
                Construtor do card
              </button>
            )}
          </div>
        </div>
        <div className="jira-topbar-actions">
          {canSaveAnyField && (
            <>
              {hasCardFieldChanges && <span className="jira-unsaved-badge">Alterações não salvas</span>}
              <button
                type="button"
                className="jira-save-topbar-btn primary"
                disabled={!hasCardFieldChanges || savingAll}
                onClick={() => void saveAllPendingChanges()}
              >
                <Save size={15} aria-hidden="true" /> {savingAll ? "Salvando…" : "Salvar"}
              </button>
            </>
          )}
          <button
            type="button"
            className="jira-icon-btn"
            disabled={watchState.isFetching}
            aria-pressed={watchState.data?.watching ?? false}
            aria-label={watchState.data?.watching ? "Parar de acompanhar" : "Acompanhar"}
            title={watchState.data?.watching ? "Parar de acompanhar" : "Acompanhar"}
            onClick={() =>
              void runDetailAction(async () => {
                await api(`/tasks/${identity}/watch`, watchState.data?.watching ? "DELETE" : "PUT");
                await watchState.refetch();
              })
            }
          >
            {watchState.data?.watching ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            <span>{watchState.data?.watching ? "Acompanhando" : "Acompanhar"}</span>
          </button>
          <div className="jira-more-picker" ref={moreMenuRef}>
            <button
              type="button"
              className="jira-icon-btn"
              aria-label="Mais ações do card"
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              onClick={() => setMoreMenuOpen((open) => !open)}
            >
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>
            {moreMenuOpen && (
              <div className="jira-more-menu" role="menu">
                {canEditTask && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setTab("activity");
                      setEditingFields((prev) => !prev);
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" /> Editar campos estruturais
                  </button>
                )}
                {canDeleteCard(account, task, suppliers) && (
                  <button
                    type="button"
                    role="menuitem"
                    className="danger-item"
                    onClick={async () => {
                      setMoreMenuOpen(false);
                      if (!await confirmAction(`Excluir a atividade “${task.title}”? O histórico será preservado.`)) return;
                      void runDetailAction(async () => {
                        await deleteTask(task);
                        close();
                      });
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Excluir atividade
                  </button>
                )}
              </div>
            )}
          </div>
          <button type="button" className="jira-icon-btn" onClick={requestCloseDetail} aria-label="Fechar atividade">
            <X size={18} aria-hidden="true" /> Fechar
          </button>
        </div>
      </div>

      {tab === "schema" ? (
        <div className="jira-schema-wrap">
          <FieldBuilder
            key={task.version}
            task={task}
            boardId={account.active_board_id}
            onDirtyChange={setFieldBuilderDirty}
            run={runDetailAction}
          />
        </div>
      ) : (
        <div className="jira-modal-grid">
          <div className="jira-main-col">
            {actionError && <p className="jira-inline-error" role="alert">{actionError}</p>}
            {editingTitle ? (
              <div className="jira-section-card">
                <input
                  className="jira-title-input"
                  aria-label="Título da atividade"
                  maxLength={240}
                  value={titleDraft}
                  autoFocus
                  onChange={(event) => setTitleDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      applyInlineTitle();
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      event.stopPropagation();
                      setTitleDraft(task.title);
                      setEditingTitle(false);
                    }
                  }}
                />
                <div className="actions" style={{ justifyContent: "flex-end", marginTop: "8px" }}>
                  <button
                    type="button"
                    onClick={() => {
                      setTitleDraft(task.title);
                      setEditingTitle(false);
                    }}
                  >
                    Cancelar
                  </button>
                  <button type="button" className="primary" disabled={!titleDraft.trim()} onClick={applyInlineTitle}>
                    Aplicar
                  </button>
                </div>
              </div>
            ) : (
              <h2 tabIndex={-1} data-modal-initial-focus className="jira-title-heading">
                {canEditTask ? (
                  <button
                    type="button"
                    className="jira-title-heading-btn"
                    title="Clique para editar o título"
                    onClick={() => setEditingTitle(true)}
                  >
                    <span>{titleDraft || task.title}</span>
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                ) : (
                  task.title
                )}
              </h2>
            )}

            <div>
              <div className="jira-info-card-header" style={{ marginBottom: "6px" }}>
                <span className="jira-section-label">Descrição</span>
                {canEditTask && !editingDesc && (
                  <button
                    type="button"
                    className="jira-icon-btn"
                    onClick={() => setEditingDesc(true)}
                  >
                    <Pencil size={13} aria-hidden="true" /> {descDraft ? "Editar" : "Adicionar descrição"}
                  </button>
                )}
              </div>
              {editingDesc ? (
                <JiraRichTextarea
                  value={descDraft}
                  onChange={setDescDraft}
                  rows={4}
                  maxLength={10000}
                  ariaLabel="Descrição"
                  autoFocus
                  onTriggerAttachment={() => {
                    setShowAttachments(true);
                    fileInputRef.current?.click();
                  }}
                  footer={
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setDescDraft(task.description ?? "");
                          setEditingDesc(false);
                        }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="primary"
                        disabled={!descDraft.trim()}
                        onClick={applyInlineDescription}
                      >
                        Aplicar
                      </button>
                    </>
                  }
                />
              ) : (
                <div className="jira-desc-display">
                  <JiraRichContent text={descDraft} placeholder="Adicionar uma descrição…" />
                </div>
              )}
            </div>

            <div className="jira-quick-bar">
              {task.status !== "done" && (
                <button
                  type="button"
                  className="jira-quick-pill"
                  onClick={() => {
                    setShowAttachments(true);
                    fileInputRef.current?.click();
                  }}
                >
                  <Paperclip size={13} aria-hidden="true" /> Adicionar anexo
                </button>
              )}
              {canEditTask && task.work_type !== "subtask" && (
                <button
                  type="button"
                  className="jira-quick-pill"
                  title="Adicionar subtarefa (Shift+C)"
                  onClick={() => setSubtaskComposerOpen((prev) => !prev)}
                >
                  <GitBranchPlus size={13} aria-hidden="true" /> Adicionar subtarefa
                </button>
              )}
              <button
                type="button"
                className="jira-quick-pill"
                onClick={() => setShowChecklist((prev) => !prev || checklistDraft.length > 0)}
              >
                <CheckSquare size={13} aria-hidden="true" /> Lista de verificação
              </button>
              {account.permissions.includes("manage_planning") && (
                <button
                  type="button"
                  className="jira-quick-pill"
                  onClick={() => setShowPlanning((prev) => !prev)}
                >
                  <Link2 size={13} aria-hidden="true" /> Vincular card
                </button>
              )}
            </div>

            <JiraAttachmentsSection
              taskId={task.id}
              readOnly={task.status === "done"}
              run={runDetailAction}
              fileInputRef={fileInputRef}
              forceOpen={showAttachments}
              onPickerCancel={() => setShowAttachments(false)}
            />

            {(showChecklist || checklistDraft.length > 0) && (
              <ChecklistEditor
                items={checklistDraft}
                disabled={task.status === "done"}
                onChange={setChecklistDraft}
              />
            )}

            <JiraSubtasksSection
              parentTask={task}
              boardId={account.active_board_id}
              orderCode={task.report_os ?? ""}
              suppliers={assignableSuppliers}
              selfAssigned={account.role === "supplier"}
              readOnly={task.status === "done" || (account.role !== "supplier" && !canEditTask)}
              run={runDetailAction}
              onOpenTask={onOpenTask}
              composerOpen={subtaskComposerOpen}
              onComposerOpenChange={setSubtaskComposerOpen}
            />

            {account.role === "supplier" && (
              <section className="jira-section-card">
                <HoursForm key={task.id} task={task} onDirtyChange={setHoursDirty} run={runDetailAction} />
              </section>
            )}

            {account.role === "admin" && account.permissions.includes("approve_hours") && task.status === "review" && (
              <div className="approval-box">
                <h3>Aprovação de horas</h3>
                <p>
                  Versão {task.hours_version} · {hourInput(task.used_minutes)} horas utilizadas
                </p>
                <div className="actions">
                  <button
                    type="button"
                    className="primary"
                    disabled={task.approval === "approved"}
                    onClick={() =>
                      void runDetailAction(() =>
                        api(`/tasks/${identity}/approval`, "POST", {
                          version: task.version,
                          hours_version: task.hours_version,
                          approved: true,
                          reason: "",
                        }),
                      )
                    }
                  >
                    Aprovar horas
                  </button>
                  <button
                    type="button"
                    disabled={task.approval === "approved"}
                    onClick={() => setRejectPromptOpen(true)}
                  >
                    Rejeitar horas
                  </button>
                </div>
              </div>
            )}

            {task.fields.length > 0 && (
              <FieldValueForm
                key={"values" + task.version}
                task={task}
                account={account}
                run={runDetailAction}
              />
            )}

            {account.permissions.includes("manage_planning") &&
              (showPlanning ||
                (task.release_ids?.length ?? 0) > 0 ||
                (task.component_ids?.length ?? 0) > 0 ||
                (task.links?.length ?? 0) > 0) && (
              <CardPlanning task={task} run={runDetailAction} defaultOpen={showPlanning} />
            )}

            <details className="card-disclosure">
              <summary>Desenvolvimento</summary>
              <div className="card-disclosure-content">
                <TaskDevelopmentEvents identity={task.id} />
              </div>
            </details>

            {canEditTask && editingFields && (
              <section className="jira-section-card">
                <div className="jira-section-card-header">
                  <h4>Editar campos estruturais</h4>
                  <button type="button" onClick={() => setEditingFields(false)}>Fechar</button>
                </div>
                <TaskForm
                  suppliers={suppliers}
                  task={task}
                  submit={(values) =>
                    runDetailAction(
                      async () => {
                        await api("/tasks/" + identity, "PUT", values);
                        setEditingFields(false);
                        await detail.refetch();
                      },
                      { rethrow: true },
                    )
                  }
                />
              </section>
            )}

            <JiraActivityFeed
              taskId={task.id}
              canViewHistory={account.role !== "supplier"}
              readOnly={task.status === "done"}
              shortcutEnabled={!editingTitle && !editingDesc && !editingFields && !anyDialogOverlayOpen}
              run={runDetailAction}
              draftValue={chatDraft}
              onDraftChange={setChatDraft}
              mentionPeople={assignableSuppliers.map((s) => ({ id: s.id, name: s.name, photo_url: s.photo_url }))}
              currentUser={{
                name: account.display_name || account.username,
                photo_url: account.photo_url ?? null,
                role: account.role,
              }}
              avatarInitial={initialsFor}
              avatarColor={avatarColorFor}
              roleLabels={chatRoleLabels}
            />
          </div>

          <aside className="jira-sidebar-col" aria-label="Informações do card">
            <div className="jira-status-bar">
              <select
                className="jira-status-select"
                aria-label="Mover atividade"
                value={task.status}
                onChange={(e) => {
                  const status = e.target.value;
                  if (status === task.status) return;
                  if (hasCardFieldChanges) {
                    setActionError("Salve ou descarte as alterações antes de mover a etapa do card.");
                    return;
                  }
                  if (status === "done" && account.role !== "supplier") {
                    setResolutionDraft(task.resolution ?? "Done");
                    setPendingCompletion(true);
                    return;
                  }
                  if (task.status === "done") {
                    setReopenPromptStatus(status);
                    return;
                  }
                  if (columnRequiresSprint(status) && currentSprintIds.length === 0) {
                    const first = allSprints[0];
                    setStatusModalSprintIds(first ? [first.id] : []);
                    setPendingStatusMove(status);
                    return;
                  }
                  void runDetailAction(() =>
                    api(`/tasks/${identity}/move`, "POST", {
                      version: task.version,
                      status,
                      priority: task.priority,
                      reason: "",
                    }),
                  );
                }}
              >
                {boardColumns.map((col) => (
                  <option key={col.key} value={col.key}>
                    {col.title}
                  </option>
                ))}
              </select>
              <span className={task.approval === "rejected" ? "rejection" : "badge"}>
                {approvals[task.approval]}
              </span>
            </div>

            <div className="jira-info-card">
              <div className="jira-info-card-header">
                <h4>Informações</h4>
                {canEditTask && (
                  <button
                    type="button"
                    className="jira-icon-btn"
                    onClick={() => setEditingFields((prev) => !prev)}
                  >
                    <Pencil size={13} aria-hidden="true" /> {editingFields ? "Ocultar" : "Mais campos"}
                  </button>
                )}
              </div>

              <div className="jira-info-row">
                <span className="jira-info-row-label">Responsável</span>
                <div className="jira-info-row-val">
                  {assignedPhoto ? (
                    <img className="jira-comment-avatar sm" src={assignedPhoto} alt="" />
                  ) : displayedSupplierId ? (
                    <span className="jira-comment-avatar sm" style={{ background: avatarColorFor(assignedName) }}>
                      {initialsFor(assignedName)}
                    </span>
                  ) : (
                    <UserRound size={15} aria-hidden="true" />
                  )}
                  {canChangeResponsible ? (
                    <select
                      aria-label="Profissional responsável"
                      value={supplierDraft ?? ""}
                      onChange={(event) =>
                        setSupplierDraft(event.target.value ? Number(event.target.value) : null)
                      }
                    >
                      <option value="">Não atribuído</option>
                      {assignableSuppliers.map((sup) => (
                        <option key={sup.id} value={sup.id}>{sup.name}</option>
                      ))}
                    </select>
                  ) : (
                    <span>{assignedName}</span>
                  )}
                </div>
              </div>

              <div className="jira-info-row">
                <span className="jira-info-row-label">Prioridade</span>
                <div className="jira-info-row-val">
                  <PriorityQuickMenu
                    priority={priorityDraft}
                    disabled={!canEditTask}
                    onSelect={setPriorityDraft}
                  />
                </div>
              </div>

              <div className="jira-info-row">
                <span className="jira-info-row-label">Sprints</span>
                <div className="jira-info-row-val">
                  {sprintIdsDraft.length === 0 && <span className="muted">Sem sprint vinculada</span>}
                  {sprintIdsDraft.map((sid) => {
                    const sprint = sprintById.get(sid);
                    const label = sprint ? sprint.name : `Sprint #${sid}`;
                    const title = sprint
                      ? `${sprint.name} (${formatDatePtBr(sprint.starts)} a ${formatDatePtBr(sprint.ends)})`
                      : label;
                    const allowRemove = canEditSprints && (!requiresAtLeastOne || sprintIdsDraft.length > 1);
                    return (
                      <span key={sid} className="planner-sprint-chip" style={sprintColorStyle(sprint?.color)} title={title}>
                        <span>{label}</span>
                        {allowRemove && (
                          <button
                            type="button"
                            className="planner-sprint-chip-remove"
                            aria-label={`Remover ${label}`}
                            title={`Remover ${label}`}
                            onClick={() =>
                              setSprintIdsDraft((prev) => prev.filter((id) => id !== sid))
                            }
                          >
                            <X size={13} aria-hidden="true" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                  {canEditSprints && availableToAdd.length > 0 && (
                    <select
                      className="planner-sprint-add-select"
                      aria-label="Incluir nova sprint no card"
                      value=""
                      onChange={(event) => {
                        const nextId = Number(event.target.value);
                        if (!nextId) return;
                        setSprintIdsDraft((prev) => (prev.includes(nextId) ? prev : [...prev, nextId]));
                      }}
                    >
                      <option value="">+ Incluir sprint</option>
                      {availableToAdd.map((sprint) => (
                        <option key={sprint.id} value={sprint.id}>
                          {sprint.name} ({formatDatePtBr(sprint.starts)} → {formatDatePtBr(sprint.ends)})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="jira-info-row">
                <span className="jira-info-row-label">O.S. do contrato</span>
                <div className="jira-info-row-val">{task.report_os || "—"}</div>
              </div>

              <div className="jira-info-row">
                <span className="jira-info-row-label">Projeto</span>
                <div className="jira-info-row-val">
                  {canEditTask && orderProjects.length > 0 ? (
                    <select
                      aria-label="Projeto da atividade"
                      value={projectIdDraft ?? ""}
                      onChange={(event) =>
                        setProjectIdDraft(event.target.value ? Number(event.target.value) : null)
                      }
                    >
                      {!projectIdDraft && <option value="">Selecione um projeto</option>}
                      {orderProjects.map((project) => (
                        <option key={project.id} value={project.id}>{project.name}</option>
                      ))}
                    </select>
                  ) : (
                    task.report_project || "—"
                  )}
                </div>
              </div>

              <div className="jira-info-row">
                <span className="jira-info-row-label">Serviço do catálogo</span>
                <div className="jira-info-row-val">
                  {canEditTask && catalogServices.length > 0 ? (
                    <select
                      aria-label="Serviço do catálogo"
                      value={serviceDraft}
                      onChange={(event) => setServiceDraft(event.target.value)}
                    >
                      {!serviceDraft && <option value="">Selecione um serviço</option>}
                      {serviceDraft && !catalogServices.includes(serviceDraft) && (
                        <option value={serviceDraft}>{serviceDraft} (legado)</option>
                      )}
                      {catalogServices.map((service) => (
                        <option key={service} value={service}>{service}</option>
                      ))}
                    </select>
                  ) : (
                    task.report_service || "—"
                  )}
                </div>
              </div>

              <div className="jira-info-row">
                <span className="jira-info-row-label">Data de início</span>
                <div className="jira-info-row-val">
                  {canEditStartDate ? (
                    <input
                      type="date"
                      aria-label="Data de início da atividade"
                      value={plannedStartDraft}
                      onChange={(event) => setPlannedStartDraft(event.target.value)}
                    />
                  ) : (
                    <span>{formatDatePtBr(task.planned_start) || "Não informada"}</span>
                  )}
                </div>
              </div>

              <div className="jira-info-row">
                <span className="jira-info-row-label">Prazo</span>
                <div className="jira-info-row-val">
                  {canEditTask ? (
                    <input
                      type="date"
                      aria-label="Prazo da atividade"
                      value={dueDraft}
                      onChange={(event) => setDueDraft(event.target.value)}
                    />
                  ) : (
                    <span>{formatDatePtBr(task.due) || "Sem prazo"}</span>
                  )}
                  {isOverdue && (
                    <span className="jira-overdue-flag" title="Prazo vencido">
                      <AlertTriangle size={14} aria-hidden="true" /> Em atraso
                    </span>
                  )}
                </div>
              </div>

              {(visibleLabels.length > 0 || canEditTask) && (
                <div className="jira-info-row">
                  <span className="jira-info-row-label">Etiquetas</span>
                  <div className="jira-info-row-val" style={{ flexDirection: "column", alignItems: "flex-start" }}>
                    {visibleLabels.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                        {visibleLabels.map((label) => (
                          <span key={label.text} className="planner-sprint-chip" style={sprintColorStyle(label.color)}>
                            <span>{label.text}</span>
                            {canEditTask && (
                              <button
                                type="button"
                                className="planner-sprint-chip-remove"
                                aria-label={`Remover etiqueta ${label.text}`}
                                onClick={() =>
                                  setLabelsDraft((prev) => prev.filter((item) => item.text !== label.text))
                                }
                              >
                                <X size={13} aria-hidden="true" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                    {canEditTask && (
                      <div style={{ display: "flex", gap: "6px", width: "100%" }}>
                        <input
                          type="text"
                          aria-label="Nova etiqueta"
                          maxLength={40}
                          placeholder="Adicionar etiqueta…"
                          value={newLabelText}
                          onChange={(event) => setNewLabelText(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter") return;
                            event.preventDefault();
                            const text = newLabelText.trim();
                            if (!text) return;
                            if (labelsDraft.some((label) => label.text.toLocaleLowerCase("pt-BR") === text.toLocaleLowerCase("pt-BR"))) {
                              setActionError("Esta etiqueta já está vinculada ao card.");
                              return;
                            }
                            setLabelsDraft((prev) => [...prev, { text, color: "#0f766e" }]);
                            setNewLabelText("");
                          }}
                        />
                        {newLabelText.trim() && (
                          <button
                            type="button"
                            className="jira-quick-pill"
                            onClick={() => {
                              const text = newLabelText.trim();
                              if (!text) return;
                              if (labelsDraft.some((label) => label.text.toLocaleLowerCase("pt-BR") === text.toLocaleLowerCase("pt-BR"))) {
                                setActionError("Esta etiqueta já está vinculada ao card.");
                                return;
                              }
                              setLabelsDraft((prev) => [...prev, { text, color: "#0f766e" }]);
                              setNewLabelText("");
                            }}
                          >
                            + Incluir
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {task.parent_id && (
                <div className="jira-info-row">
                  <span className="jira-info-row-label">Card pai</span>
                  <div className="jira-info-row-val">
                    {onOpenTask ? (
                      <button
                        type="button"
                        className="jira-subtask-ticket-btn"
                        onClick={() => onOpenTask(task.parent_id!)}
                      >
                        {activityLabel(task.parent_activity_number)}
                      </button>
                    ) : (
                      activityLabel(task.parent_activity_number)
                    )}
                  </div>
                </div>
              )}

              <div className="jira-info-row">
                <span className="jira-info-row-label">Horas utilizadas</span>
                <div className="jira-info-row-val">
                  <strong>{hourInput(task.used_minutes)} h</strong>
                  {task.approval_reason && <small className="rejection">— {task.approval_reason}</small>}
                </div>
              </div>

              {task.cost_cents != null && (
                <div className="jira-info-row">
                  <span className="jira-info-row-label">Tarifa e custo</span>
                  <div className="jira-info-row-val">
                    {task.rate_cents === null ? "Sem tarifa" : `${money(task.rate_cents ?? 0)}/h`} ·{" "}
                    <strong>{money(task.cost_cents)}</strong>
                  </div>
                </div>
              )}

              {task.resolution && (
                <div className="jira-info-row">
                  <span className="jira-info-row-label">Resolução</span>
                  <div className="jira-info-row-val">
                    {{ Done: "Concluído", Fixed: "Corrigido", Duplicate: "Duplicado", "Won't Do": "Não será feito", "Cannot Reproduce": "Não reproduzido", Other: "Outro" }[task.resolution]}
                  </div>
                </div>
              )}
            </div>

            <p className="formula">
              Horas previstas seguem a configuração individual do card. Horas utilizadas são exigidas para homologação e conclusão exige aprovação do administrador.
            </p>
          </aside>
        </div>
      )}

      <ModalDialog
        open={unsavedCloseOpen}
        ariaLabelledBy="unsaved-close-title"
        className="resolution-dialog panel"
        focusKey={unsavedCloseOpen ? "unsaved-close" : undefined}
        busy={savingAll}
        onRequestClose={() => setUnsavedCloseOpen(false)}
      >
        <span className="eyebrow">ALTERAÇÕES PENDENTES</span>
        <h2 id="unsaved-close-title">Alterações não salvas</h2>
        <p>
          Você modificou informações deste card sem salvar. Deseja salvar antes de fechar?
        </p>
        <div className="actions">
          <button
            type="button"
            data-modal-initial-focus
            disabled={savingAll}
            onClick={() => setUnsavedCloseOpen(false)}
          >
            Continuar editando
          </button>
          <button
            type="button"
            disabled={savingAll}
            onClick={() => {
              setUnsavedCloseOpen(false);
              close();
            }}
          >
            Descartar e fechar
          </button>
          {hasCardFieldChanges && task.status !== "done" && (
            <button
              type="button"
              className="primary"
              disabled={savingAll}
              onClick={async () => {
                const ok = await saveAllPendingChanges();
                setUnsavedCloseOpen(false);
                if (ok) close();
              }}
            >
              {savingAll ? "Salvando…" : "Salvar e fechar"}
            </button>
          )}
        </div>
      </ModalDialog>

      <ModalDialog
        open={pendingCompletion}
        ariaLabelledBy="resolution-title"
        className="resolution-dialog panel"
        focusKey={pendingCompletion ? "resolution" : undefined}
        onRequestClose={() => setPendingCompletion(false)}
      >
        <span className="eyebrow">ENCERRAMENTO DO CARD</span>
        <h2 id="resolution-title">Registrar resolução</h2>
        <p>Escolha o resultado que ficará no histórico e poderá ser consultado nos filtros e relatórios.</p>
        <Label title="Resolução">
          <select
            data-modal-initial-focus
            value={resolutionDraft}
            onChange={(event) => setResolutionDraft(event.target.value as NonNullable<Task["resolution"]>)}
          >
            <option value="Done">Concluído</option>
            <option value="Fixed">Corrigido</option>
            <option value="Duplicate">Duplicado</option>
            <option value="Won't Do">Não será feito</option>
            <option value="Cannot Reproduce">Não reproduzido</option>
            <option value="Other">Outro</option>
          </select>
        </Label>
        <div className="actions">
          <button type="button" onClick={() => setPendingCompletion(false)}>Cancelar</button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setPendingCompletion(false);
              void runDetailAction(() =>
                api(`/tasks/${identity}/move`, "POST", {
                  version: task.version,
                  status: "done",
                  priority: task.priority,
                  resolution: resolutionDraft,
                }),
              ).catch(() => {});
            }}
          >
            Concluir card
          </button>
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(pendingStatusMove)}
        ariaLabel="Vincular Sprint obrigatória"
        className="planner-modal"
        style={{ width: "min(520px, 100%)" }}
        focusKey={pendingStatusMove ?? undefined}
        onRequestClose={() => setPendingStatusMove(null)}
      >
        {pendingStatusMove && (
          <>
            <div className="planner-modal-topbar">
              <div className="planner-modal-topbar-left">
                <span className="eyebrow">VÍNCULO DE SPRINT</span>
                <strong>Vincular Sprint obrigatória</strong>
              </div>
              <button type="button" aria-label="Fechar" onClick={() => setPendingStatusMove(null)}>
                <X size={18} aria-hidden="true" /> Fechar
              </button>
            </div>
            <div style={{ padding: "20px 24px", overflowY: "auto" }}>
              <p className="muted" style={{ marginTop: 0 }}>
                Para mover <strong>{task.title}</strong> para{" "}
                <strong>{boardColumns.find((c) => c.key === pendingStatusMove)?.title ?? pendingStatusMove}</strong>, selecione ao menos uma sprint:
              </p>
              {allSprints.length > 0 ? (
                <>
                  <div className="os-chip-picker">
                    {allSprints.map((sprint) => {
                      const active = statusModalSprintIds.includes(sprint.id);
                      return (
                        <button
                          key={sprint.id}
                          type="button"
                          className={`os-chip${active ? " active" : ""}`}
                          aria-pressed={active}
                          style={sprintColorStyle(sprint.color)}
                          onClick={() =>
                            setStatusModalSprintIds((prev) =>
                              prev.includes(sprint.id) ? prev.filter((id) => id !== sprint.id) : [...prev, sprint.id],
                            )
                          }
                        >
                          {active && <Check size={14} aria-hidden="true" />} {sprint.name}
                        </button>
                      );
                    })}
                  </div>
                  <div className="actions" style={{ justifyContent: "flex-end", marginTop: "16px" }}>
                    <button type="button" onClick={() => setPendingStatusMove(null)}>Cancelar</button>
                    <button
                      type="button"
                      className="primary"
                      disabled={statusModalSprintIds.length === 0}
                      onClick={() => {
                        const targetStatus = pendingStatusMove;
                        const chosenIds = [...statusModalSprintIds];
                        setPendingStatusMove(null);
                        void runDetailAction(() =>
                          api(`/tasks/${identity}/move`, "POST", {
                            version: task.version,
                            status: targetStatus,
                            priority: task.priority,
                            sprint_ids: chosenIds,
                            sprint_id: chosenIds[chosenIds.length - 1],
                          }),
                        ).catch(() => {});
                      }}
                    >
                      Vincular e mover
                    </button>
                  </div>
                </>
              ) : (
                <div className="actions" style={{ justifyContent: "flex-end", marginTop: "16px" }}>
                  <button type="button" onClick={() => setPendingStatusMove(null)}>Fechar</button>
                  <Link className="primary" to="/sprints" onClick={close}>
                    Ir para Configuração de Sprints
                  </Link>
                </div>
              )}
            </div>
          </>
        )}
      </ModalDialog>

      <PromptDialog
        open={Boolean(reopenPromptStatus)}
        eyebrow="REABERTURA DE CARD"
        title="Justificativa da reabertura"
        fieldLabel="Motivo da reabertura"
        placeholder="Descreva por que o card está sendo reaberto…"
        confirmLabel="Reabrir card"
        maxLength={500}
        onCancel={() => setReopenPromptStatus(null)}
        onConfirm={(reason) => {
          const targetStatus = reopenPromptStatus;
          setReopenPromptStatus(null);
          if (!targetStatus) return;
          void runDetailAction(() =>
            api(`/tasks/${identity}/move`, "POST", {
              version: task.version,
              status: targetStatus,
              priority: task.priority,
              reason,
            }),
          ).catch(() => {});
        }}
      />

      <PromptDialog
        open={rejectPromptOpen}
        eyebrow="HOMOLOGAÇÃO"
        title="Rejeitar apontamento de horas"
        fieldLabel="Justificativa obrigatória da rejeição"
        placeholder="Explique o ajuste necessário…"
        confirmLabel="Rejeitar horas"
        maxLength={500}
        onCancel={() => setRejectPromptOpen(false)}
        onConfirm={(reason) => {
          setRejectPromptOpen(false);
          void runDetailAction(() =>
            api(`/tasks/${identity}/approval`, "POST", {
              version: task.version,
              hours_version: task.hours_version,
              approved: false,
              reason,
            }),
          ).catch(() => {});
        }}
      />
    </ModalDialog>
  );
}

function TaskDevelopmentEvents({ identity }: { identity: number }) {
  const events = useQuery({
    queryKey: ["development-events", identity],
    queryFn: () => api<DevelopmentEvent[]>(`/tasks/${identity}/development`),
  });
  return (
    <section className="development-events" aria-labelledby="development-events-title">
      <div className="section-title">
        <div>
          <h3 id="development-events-title">Atividade de desenvolvimento</h3>
          <p className="muted">Pull requests, commits e implantações vinculados a este card.</p>
        </div>
      </div>
      {events.isPending ? <p className="muted">Carregando eventos…</p> : events.error ? (
        <p role="alert" className="rejection">{events.error.message}</p>
      ) : events.data?.length ? (
        <ul className="development-event-list">
          {events.data.map((event) => (
            <li key={event.id}>
              <span className={`development-provider ${event.provider}`}>{event.provider}</span>
              <div>
                <strong>{event.summary}</strong>
                <small>
                  {event.actor ? `${event.actor} · ` : ""}
                  {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(event.received_at))}
                </small>
                {!!Object.values(event.metadata ?? {}).length && <small className="development-event-details">
                  {[event.metadata.repository, event.metadata.branch && `branch ${event.metadata.branch}`, event.metadata.commit && `commit ${event.metadata.commit.slice(0, 12)}`, event.metadata.pull_request && `PR #${event.metadata.pull_request}`, event.metadata.state, event.metadata.environment].filter(Boolean).join(" · ")}
                </small>}
              </div>
              {event.url && <a href={event.url} target="_blank" rel="noopener noreferrer">Abrir ↗</a>}
            </li>
          ))}
        </ul>
      ) : <p className="muted">Nenhum evento integrado para este card.</p>}
    </section>
  );
}

function CardPlanning({ task, run, defaultOpen = false }: { task: Task; run: Run; defaultOpen?: boolean }) {
  const releases = useQuery({ queryKey: ["releases"], queryFn: () => api<{ id: number; name: string; released_at: string | null }[]>("/releases") });
  const components = useQuery({ queryKey: ["components"], queryFn: () => api<{ id: number; name: string }[]>("/components") });
  const candidateTasks = useQuery({
    queryKey: ["planning-link-candidates", task.id],
    queryFn: () => api<Task[]>("/tasks?limit=200"),
  });
  const [releaseIds, setReleaseIds] = useState<number[]>(task.release_ids ?? []);
  const [componentIds, setComponentIds] = useState<number[]>(task.component_ids ?? []);
  const [target, setTarget] = useState("");
  const [linkType, setLinkType] = useState("blocks");
  useEffect(() => { setReleaseIds(task.release_ids ?? []); setComponentIds(task.component_ids ?? []); }, [task.id, task.version, task.release_ids, task.component_ids]);
  const hasReleasesOrComponents = (releases.data?.length ?? 0) > 0 || (components.data?.length ?? 0) > 0;
  const linkedTaskIds = new Set((task.links ?? []).map((link) => link.task_id));
  const selectableTargets = (candidateTasks.data ?? []).filter(
    (candidate) => candidate.id !== task.id && !linkedTaskIds.has(candidate.id),
  );
  return <details className="card-disclosure card-planning" open={defaultOpen || undefined}>
    <summary>Planejamento e relações</summary>
    <div className="card-disclosure-content">
      {hasReleasesOrComponents && (
        <>
          <div className="card-form-grid">
            {(releases.data?.length ?? 0) > 0 && (
              <Label title="Versões / releases"><select multiple value={releaseIds.map(String)} onChange={(event) => setReleaseIds(Array.from(event.target.selectedOptions, (item) => Number(item.value)))}>{(releases.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}{row.released_at ? " · Publicada" : ""}</option>)}</select></Label>
            )}
            {(components.data?.length ?? 0) > 0 && (
              <Label title="Componentes"><select multiple value={componentIds.map(String)} onChange={(event) => setComponentIds(Array.from(event.target.selectedOptions, (item) => Number(item.value)))}>{(components.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Label>
            )}
          </div>
          <button type="button" disabled={task.status === "done"} onClick={() => run(() => api(`/tasks/${task.id}/planning-links?${new URLSearchParams([...releaseIds.map((id) => ["releases", String(id)] as [string,string]), ...componentIds.map((id) => ["components", String(id)] as [string,string])]).toString()}`, "PUT"))}>Salvar versões e componentes</button>
        </>
      )}
      <details className="card-disclosure planning-links" open={defaultOpen || undefined}>
        <summary>Dependências</summary>
        <div className="card-disclosure-content">
          {(task.links ?? []).map((link) => {
            const relationText =
              link.direction === "outgoing"
                ? ({ blocks: "bloqueia este card (destino)", relates: "relacionado a", duplicates: "duplica" }[link.type] ?? link.type)
                : ({ blocks: "bloqueia este card", relates: "relacionado a", duplicates: "duplicado por" }[link.type] ?? link.type);
            const outgoingLabel =
              link.direction === "outgoing"
                ? ({ blocks: "este card bloqueia", relates: "relacionado a", duplicates: "duplica" }[link.type] ?? link.type)
                : relationText;
            return (
              <div key={link.id}>
                {activityLabel(link.activity_number)} · {outgoingLabel}
                <button type="button" className="link" disabled={task.status === "done"} onClick={() => run(() => api(`/tasks/${task.id}/links/${link.id}`, "DELETE"))}>Remover</button>
              </div>
            );
          })}
          <div className="card-form-grid">
            <Label title="Card relacionado">
              <select
                aria-label="Card relacionado"
                value={target}
                disabled={task.status === "done" || selectableTargets.length === 0}
                onChange={(event) => setTarget(event.target.value)}
              >
                <option value="">
                  {candidateTasks.isPending
                    ? "Carregando cards…"
                    : selectableTargets.length
                      ? "Selecione um card"
                      : "Nenhum outro card disponível"}
                </option>
                {selectableTargets.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {activityLabel(candidate.activity_number)} · {candidate.title}
                  </option>
                ))}
              </select>
            </Label>
            <Label title="Relação">
              <select value={linkType} disabled={task.status === "done"} onChange={(event) => setLinkType(event.target.value)}>
                <option value="blocks">Este card bloqueia o outro</option>
                <option value="relates">Relacionado a</option>
                <option value="duplicates">Duplica</option>
              </select>
            </Label>
            <button
              type="button"
              disabled={task.status === "done" || !target}
              onClick={() => run(async () => { await api(`/tasks/${task.id}/links`, "POST", { target_task_id: Number(target), link_type: linkType }); setTarget(""); })}
            >
              Adicionar relação
            </button>
          </div>
        </div>
      </details>
    </div>
  </details>;
}
function HoursForm({ task, onDirtyChange, run }: { task: Task; onDirtyChange?: (dirty: boolean) => void; run: Run }) {
  const history = useInfiniteQuery({
    queryKey: ["task-hours-history", task.id, task.hours_version],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<{ items: { version: number; estimated_minutes: number; used_minutes: number; comment: string; author: string; created_at: string }[]; total: number; offset: number; limit: number }>(`/tasks/${task.id}/hours?offset=${pageParam}&limit=50`),
    getNextPageParam: (lastPage) => lastPage.offset + lastPage.items.length < lastPage.total ? lastPage.offset + lastPage.items.length : undefined,
  });
  const [used, setUsed] = useState(hourInput(task.used_minutes));
  const [comment, setComment] = useState(task.worklog_comment ?? "");
  const [editing, setEditing] = useState(task.used_minutes === 0);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const readyForHours = task.status === "production" || task.status === "review";
  const locked = !readyForHours || task.approval === "approved";
  useEffect(() => {
    if (!editing) setUsed(hourInput(task.used_minutes));
    if (!editing) setComment(task.worklog_comment ?? "");
  }, [task.used_minutes, task.worklog_comment, editing]);
  useEffect(() => {
    const dirty = editing && (used !== hourInput(task.used_minutes) || comment !== (task.worklog_comment ?? ""));
    onDirtyChange?.(dirty);
  }, [editing, used, comment, task.used_minutes, task.worklog_comment, onDirtyChange]);
  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!editing || locked || saving) return;
        setSaving(true);
        setSaved(false);
        run(async () => {
          try {
            await api(`/tasks/${task.id}/hours`, "PUT", {
              version: task.version,
              estimated_minutes: task.estimated_minutes,
              used_minutes: decimalToUnits(used, 60),
              comment,
            });
            setEditing(false);
            setSaved(true);
          } finally {
            setSaving(false);
          }
        });
      }}
    >
      <h3>Apontamento do profissional</h3>
      {!readyForHours && task.status !== "done" && <p className="muted">Informe as horas utilizadas quando o card estiver em Fazendo ou Homologação.</p>}
      <div className="form-grid">
        <Label title="Horas utilizadas (total)">
          <input
            ref={input}
            inputMode="decimal"
            value={used}
            readOnly={!editing || locked}
            disabled={saving}
            onChange={(event) => setUsed(event.target.value)}
          />
        </Label>
        <Label title="Comentário do apontamento">
          <textarea
            value={comment}
            maxLength={1000}
            readOnly={!editing || locked}
            disabled={saving}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Opcional: detalhe o que foi realizado nesta versão de horas"
          />
        </Label>
      </div>
      <div className="actions">
        {editing ? (
          <button className="primary" disabled={locked || saving}>
            {saving ? "Salvando…" : "Salvar / reapresentar horas"}
          </button>
        ) : (
          <button
            type="button"
            disabled={locked || saving}
            onClick={(event) => {
              event.preventDefault();
              setSaved(false);
              setEditing(true);
              input.current?.focus();
            }}
          >
            Editar horas
          </button>
        )}
        <small className="hours-saved" role="status" aria-live="polite">
          {saved ? "✓ Horas salvas" : ""}
        </small>
      </div>
      <details className="hours-history">
        <summary>Histórico de apontamentos ({history.data?.pages[0]?.total ?? 0})</summary>
        {history.isLoading ? <p className="muted">Carregando versões…</p> : null}
        {history.error ? <p role="alert">Não foi possível carregar o histórico de horas.</p> : null}
        {history.data?.pages[0]?.total ? (
          <ol>
            {history.data.pages.flatMap((page) => page.items).map((entry) => (
              <li key={entry.version}>
                <div><strong>Versão {entry.version}</strong><span>{entry.author} · {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(entry.created_at))}</span></div>
                <p>{hourInput(entry.used_minutes)} h utilizadas · {hourInput(entry.estimated_minutes)} h previstas</p>
                {entry.comment ? <blockquote>{entry.comment}</blockquote> : <p className="muted">Sem comentário</p>}
              </li>
            ))}
          </ol>
        ) : !history.isLoading && !history.error ? <p className="muted">Nenhum apontamento registrado.</p> : null}
        {history.hasNextPage ? <button type="button" disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>{history.isFetchingNextPage ? "Carregando…" : "Carregar versões anteriores"}</button> : null}
      </details>
    </form>
  );
}
