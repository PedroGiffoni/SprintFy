import { Check, GitBranchPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { Label, type Run } from "./App";
import { sprintColorStyle } from "./sprintColor";
import {
  boardColumnsQueryOptions,
  buildSubtaskPayload,
  columnRequiresSprint,
  isCreationColumnAllowed,
  sprintCreationOptionsQueryOptions,
  taskSprintIds,
} from "./taskQueries";
import {
  activityLabel,
  PRIORITIES,
  priorityMeta,
  stages,
  type Supplier,
  type Task,
} from "./types";
import { useWorkCatalog } from "./WorkCatalog";

export interface PendingSubtaskDraft {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: number;
  supplier_id: number;
  due: string | null;
  project_id: number | null;
  report_project: string;
  report_service: string;
  sprint_ids: number[];
  work_type: "story" | "task" | "bug" | "subtask";
}

export function JiraSubtasksSection({
  parentTask = null,
  parentWorkType = "task",
  boardId,
  orderCode,
  defaultProjectId = null,
  defaultProjectName = "",
  defaultService = "",
  defaultSupplierId = null,
  defaultPriority = 3,
  defaultSprintIds = [],
  suppliers,
  selfAssigned = false,
  readOnly = false,
  run,
  onOpenTask,
  pendingSubtasks = [],
  onAddPendingSubtask,
  onUpdatePendingSubtask,
  onRemovePendingSubtask,
  composerOpen: controlledOpen,
  onComposerOpenChange,
  forceVisible = false,
}: {
  parentTask?: Task | null;
  parentWorkType?: Task["work_type"];
  boardId?: number | null;
  orderCode: string;
  defaultProjectId?: number | null;
  defaultProjectName?: string;
  defaultService?: string;
  defaultSupplierId?: number | null;
  defaultPriority?: number;
  defaultSprintIds?: number[];
  suppliers: Supplier[];
  selfAssigned?: boolean;
  readOnly?: boolean;
  run?: Run;
  onOpenTask?: (taskId: number) => void;
  pendingSubtasks?: PendingSubtaskDraft[];
  onAddPendingSubtask?: (draft: PendingSubtaskDraft) => void;
  onUpdatePendingSubtask?: (id: string, draft: PendingSubtaskDraft) => void;
  onRemovePendingSubtask?: (id: string) => void;
  composerOpen?: boolean;
  onComposerOpenChange?: (open: boolean) => void;
  forceVisible?: boolean;
}) {
  const queryClient = useQueryClient();
  const [internalOpen, setInternalOpen] = useState(false);
  const composerOpen = controlledOpen ?? internalOpen;
  const setComposerOpen = (next: boolean) => {
    setInternalOpen(next);
    onComposerOpenChange?.(next);
  };

  const effectiveParentType = parentTask?.work_type ?? parentWorkType ?? "task";
  const isEpicParent = effectiveParentType === "epic";

  const columnsQuery = useQuery(boardColumnsQueryOptions(boardId));
  const sprintsQuery = useQuery(sprintCreationOptionsQueryOptions());
  const catalogQuery = useWorkCatalog();

  const tasksQuery = useQuery({
    queryKey: ["subtasks-children", boardId ?? "default", parentTask?.id],
    queryFn: () => api<Task[]>(`/tasks?parent_id=${parentTask!.id}&limit=200`),
    enabled: Boolean(parentTask?.id),
  });

  const activeOrder = catalogQuery.data?.orders.find(
    (o) => o.code.toLowerCase() === (parentTask?.report_os ?? orderCode).toLowerCase(),
  );
  const orderProjects = (catalogQuery.data?.projects ?? []).filter(
    (p) => !activeOrder || p.order_id === activeOrder.id,
  );
  const services = catalogQuery.data?.services ?? [];

  const resolvedDefaultProjectId =
    parentTask?.project_id ??
    defaultProjectId ??
    orderProjects.find((p) => p.name === (parentTask?.report_project ?? defaultProjectName))?.id ??
    orderProjects[0]?.id ??
    null;

  const resolvedDefaultService = parentTask?.report_service ?? defaultService ?? services[0] ?? "";
  const resolvedDefaultSupplier =
    parentTask?.supplier_id ??
    defaultSupplierId ??
    (selfAssigned ? suppliers[0]?.id ?? null : null);
  const resolvedDefaultSprintsKey = (
    parentTask ? taskSprintIds(parentTask) : defaultSprintIds
  ).join(",");

  const [editingPendingId, setEditingPendingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("backlog");
  const [childType, setChildType] = useState<"story" | "task" | "bug" | "subtask">(
    isEpicParent ? "task" : "subtask",
  );
  const [priority, setPriority] = useState<number>(parentTask?.priority ?? defaultPriority ?? 3);
  const [supplierId, setSupplierId] = useState<string>(
    resolvedDefaultSupplier ? String(resolvedDefaultSupplier) : "",
  );
  const [due, setDue] = useState("");
  const [projectId, setProjectId] = useState<string>(
    resolvedDefaultProjectId ? String(resolvedDefaultProjectId) : "",
  );
  const [service, setService] = useState<string>(resolvedDefaultService);
  const [sprintIds, setSprintIds] = useState<number[]>(() =>
    resolvedDefaultSprintsKey ? resolvedDefaultSprintsKey.split(",").map(Number) : [],
  );
  const [saving, setSaving] = useState(false);
  const [updatingChildId, setUpdatingChildId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const appliedDefaultsRef = useRef({
    project: false,
    service: false,
    supplier: false,
    sprints: false,
  });

  useEffect(() => {
    setEditingPendingId(null);
    setTitle("");
    setDescription("");
    setStatus("backlog");
    setDue("");
    setErrorMsg("");
    setChildType(isEpicParent ? "task" : "subtask");
    setPriority(parentTask?.priority ?? defaultPriority ?? 3);
    setProjectId(resolvedDefaultProjectId ? String(resolvedDefaultProjectId) : "");
    setService(resolvedDefaultService);
    setSupplierId(resolvedDefaultSupplier ? String(resolvedDefaultSupplier) : "");
    setSprintIds(resolvedDefaultSprintsKey ? resolvedDefaultSprintsKey.split(",").map(Number) : []);
    appliedDefaultsRef.current = {
      project: Boolean(resolvedDefaultProjectId),
      service: Boolean(resolvedDefaultService),
      supplier: Boolean(resolvedDefaultSupplier),
      sprints: Boolean(resolvedDefaultSprintsKey),
    };
  }, [parentTask?.id, isEpicParent]);

  useEffect(() => {
    if (!composerOpen) {
      appliedDefaultsRef.current = {
        project: false,
        service: false,
        supplier: false,
        sprints: false,
      };
      return;
    }
    if (editingPendingId) return;
    setChildType(isEpicParent ? "task" : "subtask");
    if (!appliedDefaultsRef.current.project) {
      if (!projectId && resolvedDefaultProjectId) setProjectId(String(resolvedDefaultProjectId));
      if (projectId || resolvedDefaultProjectId) appliedDefaultsRef.current.project = true;
    }
    if (!appliedDefaultsRef.current.service) {
      if (!service && resolvedDefaultService) setService(resolvedDefaultService);
      if (service || resolvedDefaultService) appliedDefaultsRef.current.service = true;
    }
    if (!appliedDefaultsRef.current.supplier) {
      if (!supplierId && resolvedDefaultSupplier) setSupplierId(String(resolvedDefaultSupplier));
      if (supplierId || resolvedDefaultSupplier) appliedDefaultsRef.current.supplier = true;
    }
    if (!appliedDefaultsRef.current.sprints) {
      if (!sprintIds.length && resolvedDefaultSprintsKey) {
        setSprintIds(resolvedDefaultSprintsKey.split(",").map(Number));
      }
      if (sprintIds.length > 0 || resolvedDefaultSprintsKey) {
        appliedDefaultsRef.current.sprints = true;
      }
    }
  }, [composerOpen, editingPendingId, isEpicParent, projectId, resolvedDefaultProjectId, resolvedDefaultService, resolvedDefaultSupplier, resolvedDefaultSprintsKey, service, sprintIds.length, supplierId]);

  if (effectiveParentType === "subtask") {
    return null;
  }

  const allColumns: { key: string; title: string }[] =
    columnsQuery.data && columnsQuery.data.length > 0
      ? columnsQuery.data.map((col) => ({ key: col.key, title: col.title }))
      : Object.entries(stages).map(([key, label]) => ({ key, title: label }));

  const creatableColumns = allColumns.filter((col) => isCreationColumnAllowed(col.key));
  const columnTitle = (key: string) =>
    allColumns.find((col) => col.key === key)?.title ?? stages[key] ?? key;

  const children = parentTask
    ? (tasksQuery.data ?? []).filter((item) => item.parent_id === parentTask.id)
    : [];
  const totalCount = parentTask ? children.length : pendingSubtasks.length;
  const doneCount = parentTask ? children.filter((item) => item.status === "done").length : 0;
  const percent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  if (
    totalCount === 0 &&
    !composerOpen &&
    !forceVisible &&
    !(parentTask && (tasksQuery.isPending || tasksQuery.isError))
  ) {
    return null;
  }

  const requiresSprint = columnRequiresSprint(status);
  const selectedProject = orderProjects.find((p) => String(p.id) === projectId);
  const resolvedProjectName = selectedProject?.name ?? "";
  const resolvedSupplierNum = selfAssigned
    ? (suppliers[0]?.id ?? Number(supplierId))
    : Number(supplierId);

  const handleToggleSprint = (id: number) =>
    setSprintIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );

  const openEditPending = (draft: PendingSubtaskDraft) => {
    setEditingPendingId(draft.id);
    setTitle(draft.title);
    setDescription(draft.description);
    setStatus(draft.status);
    setPriority(draft.priority);
    setSupplierId(String(draft.supplier_id));
    setDue(draft.due ?? "");
    setProjectId(draft.project_id ? String(draft.project_id) : "");
    setService(draft.report_service);
    setSprintIds([...draft.sprint_ids]);
    setChildType(draft.work_type);
    setErrorMsg("");
    setComposerOpen(true);
  };

  const resetComposer = () => {
    setEditingPendingId(null);
    setTitle("");
    setDescription("");
    setDue("");
    setErrorMsg("");
    setComposerOpen(false);
  };

  const handleCreateOrSave = async () => {
    setErrorMsg("");
    const missing: string[] = [];
    if (!title.trim()) missing.push("título");
    if (!description.trim()) missing.push("descrição");
    if (!resolvedSupplierNum) missing.push("profissional responsável");
    if (!resolvedProjectName) missing.push("projeto");
    if (!service.trim()) missing.push("serviço do catálogo");
    if (requiresSprint && sprintIds.length === 0) {
      missing.push(`ao menos uma sprint para ${columnTitle(status)}`);
    }
    if (missing.length > 0) {
      setErrorMsg(`Preencha os campos obrigatórios: ${missing.join(", ")}.`);
      return;
    }

    const effectiveChildType = isEpicParent
      ? childType === "subtask"
        ? "task"
        : childType
      : "subtask";

    if (!parentTask) {
      const draft: PendingSubtaskDraft = {
        id: editingPendingId ?? `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: title.trim(),
        description: description.trim(),
        status,
        priority,
        supplier_id: resolvedSupplierNum,
        due: due || null,
        project_id: selectedProject?.id ?? null,
        report_project: resolvedProjectName,
        report_service: service.trim(),
        sprint_ids: [...sprintIds],
        work_type: effectiveChildType,
      };
      if (editingPendingId && onUpdatePendingSubtask) {
        onUpdatePendingSubtask(editingPendingId, draft);
      } else {
        onAddPendingSubtask?.(draft);
      }
      resetComposer();
      return;
    }

    const payload = buildSubtaskPayload({
      title,
      description,
      orderCode: parentTask.report_os ?? orderCode,
      projectName: resolvedProjectName,
      projectId: selectedProject?.id ?? parentTask.project_id ?? null,
      service,
      supplierId: resolvedSupplierNum,
      due: due || null,
      priority,
      parentId: parentTask.id,
      parentWorkType: parentTask.work_type,
      childWorkType: effectiveChildType,
      status,
      sprintIds,
    });

    const exec = async () => {
      await api<Task>("/tasks", "POST", payload);
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      await queryClient.invalidateQueries({ queryKey: ["board"] });
      await queryClient.invalidateQueries({ queryKey: ["task", parentTask.id] });
      await tasksQuery.refetch();
      resetComposer();
    };

    setSaving(true);
    try {
      if (run) await run(exec, { rethrow: true });
      else await exec();
    } catch (err) {
      setErrorMsg((err as Error).message || "Não foi possível criar a subtarefa.");
    } finally {
      setSaving(false);
    }
  };

  const handleInlineChildStatus = async (child: Task, nextStatus: string) => {
    setErrorMsg("");
    const childSprints = taskSprintIds(child);
    if (columnRequiresSprint(nextStatus) && childSprints.length === 0) {
      setErrorMsg(
        `Abra ${activityLabel(child.activity_number)} para vincular uma sprint antes de mover para ${columnTitle(nextStatus)}.`,
      );
      return;
    }
    setUpdatingChildId(child.id);
    try {
      const exec = async () => {
        await api(`/tasks/${child.id}/move`, "POST", {
          version: child.version,
          status: nextStatus,
          priority: child.priority,
        });
        await queryClient.invalidateQueries({ queryKey: ["tasks"] });
        await tasksQuery.refetch();
      };
      if (run) await run(exec, { rethrow: true });
      else await exec();
    } catch (err) {
      setErrorMsg((err as Error).message || "Não foi possível mover a subtarefa.");
    } finally {
      setUpdatingChildId(null);
    }
  };

  return (
    <section className="jira-section-card" aria-label="Subtarefas">
      <div className="jira-section-card-header">
        <h4>
          <GitBranchPlus size={15} aria-hidden="true" /> Subtarefas ({totalCount})
        </h4>
        {!readOnly && (
          <button
            type="button"
            className="jira-quick-pill"
            aria-expanded={composerOpen}
            aria-label={composerOpen ? "Cancelar criação de subtarefa" : "Nova subtarefa"}
            onClick={() => (composerOpen ? resetComposer() : setComposerOpen(true))}
          >
            <Plus size={13} aria-hidden="true" /> {composerOpen ? "Cancelar" : "Nova subtarefa"}
          </button>
        )}
      </div>

      {parentTask && tasksQuery.isPending && (
        <p role="status" className="muted">Carregando subtarefas…</p>
      )}
      {parentTask && tasksQuery.isError && (
        <p role="alert" className="jira-inline-error">
          Falha ao carregar subtarefas.{" "}
          <button type="button" className="link" onClick={() => void tasksQuery.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {errorMsg && !composerOpen && (
        <p role="alert" className="jira-inline-error">{errorMsg}</p>
      )}

      {parentTask && totalCount > 0 && (
        <div className="jira-subtasks-progress-wrap">
          <div className="jira-subtasks-progress-meta">
            <span>{percent}% concluído</span>
            <span>
              {doneCount}/{totalCount} concluída(s)
            </span>
          </div>
          <div className="jira-subtasks-progress-track" aria-hidden="true">
            <div className="jira-subtasks-progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}

      {parentTask && children.length > 0 && (
        <div className="jira-subtasks-table-wrap">
          <table className="jira-subtasks-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Prioridade</th>
                <th>Responsável</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {children.map((child) => {
                const pri = priorityMeta(child.priority);
                const respName =
                  child.supplier_name ??
                  suppliers.find((s) => s.id === child.supplier_id)?.name ??
                  "Não atribuído";
                return (
                  <tr key={child.id}>
                    <td>
                      <div className="jira-subtask-ticket-cell">
                        {onOpenTask ? (
                          <button
                            type="button"
                            className="jira-subtask-ticket-btn"
                            onClick={() => onOpenTask(child.id)}
                          >
                            {activityLabel(child.activity_number)}
                          </button>
                        ) : (
                          <strong>{activityLabel(child.activity_number)}</strong>
                        )}
                        <span>{child.title}</span>
                      </div>
                    </td>
                    <td>{pri.label}</td>
                    <td>{respName}</td>
                    <td>
                      {!readOnly && child.status !== "done" ? (
                        <select
                          aria-label={`Status de ${child.title}`}
                          value={child.status}
                          disabled={updatingChildId === child.id}
                          onChange={(e) => void handleInlineChildStatus(child, e.target.value)}
                        >
                          {allColumns
                            .filter((col) => col.key !== "done")
                            .map((col) => (
                              <option key={col.key} value={col.key}>
                                {col.title}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <span className={`badge ${child.status}`}>{columnTitle(child.status)}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!parentTask && pendingSubtasks.length > 0 && (
        <div className="jira-subtasks-table-wrap">
          <table className="jira-subtasks-table">
            <thead>
              <tr>
                <th>Subtarefa</th>
                <th>Coluna</th>
                <th>Prioridade</th>
                <th>Responsável</th>
                <th>
                  <span className="visually-hidden">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pendingSubtasks.map((draft) => {
                const respName =
                  suppliers.find((s) => s.id === draft.supplier_id)?.name ?? "Não atribuído";
                return (
                  <tr key={draft.id}>
                    <td>
                      <strong>{draft.title}</strong>
                      <small className="muted" style={{ display: "block" }}>
                        {draft.report_project} · {draft.report_service}
                      </small>
                    </td>
                    <td>
                      <span className={`badge ${draft.status}`}>{columnTitle(draft.status)}</span>
                    </td>
                    <td>{priorityMeta(draft.priority).label}</td>
                    <td>{respName}</td>
                    <td>
                      <div className="actions" style={{ gap: 4 }}>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Editar subtarefa ${draft.title}`}
                          onClick={() => openEditPending(draft)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Remover subtarefa ${draft.title}`}
                          onClick={() => onRemovePendingSubtask?.(draft.id)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {composerOpen && !readOnly && (
        <div className="jira-subtask-form" role="region" aria-label="Formulário de nova subtarefa">
          <small className="muted">
            Cria um card filho vinculado ({isEpicParent ? "filho de Épico" : "Subtarefa"}) na coluna escolhida ({parentTask?.report_os ?? orderCode}).
          </small>
          <Label title="Título da subtarefa">
            <input
              value={title}
              maxLength={240}
              placeholder="O que precisa ser executado neste card filho…"
              onChange={(e) => setTitle(e.target.value)}
            />
          </Label>
          <Label title="Descrição da subtarefa">
            <textarea
              rows={2}
              maxLength={10000}
              value={description}
              placeholder="Escopo e critério de entrega da subtarefa…"
              onChange={(e) => setDescription(e.target.value)}
            />
          </Label>

          <div className="jira-subtask-form-grid">
            {isEpicParent && (
              <Label title="Tipo do card filho">
                <select
                  value={childType}
                  onChange={(e) => setChildType(e.target.value as "story" | "task" | "bug")}
                >
                  <option value="story">História</option>
                  <option value="task">Tarefa</option>
                  <option value="bug">Bug</option>
                </select>
              </Label>
            )}

            <Label title="Coluna de destino">
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {creatableColumns.map((col) => (
                  <option key={col.key} value={col.key}>
                    {col.title}
                  </option>
                ))}
              </select>
            </Label>

            {selfAssigned ? (
              <Label title="Profissional responsável">
                <input readOnly value={suppliers[0]?.name ?? ""} />
              </Label>
            ) : (
              <Label title="Profissional responsável">
                <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">Selecione um profissional</option>
                  {suppliers
                    .filter((s) => s.active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </Label>
            )}

            <Label title="Prioridade">
              <select value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
                {PRIORITIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Label>

            <Label title="Prazo (opcional)">
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </Label>

            <Label title="Projeto (O.S.)">
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Selecione um projeto</option>
                {orderProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Label>

            <Label title="Serviço do catálogo">
              <select value={service} onChange={(e) => setService(e.target.value)}>
                <option value="">Selecione um serviço</option>
                {services.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </Label>
          </div>

          <div>
            <span className="jira-section-label">
              {requiresSprint
                ? "Sprints (obrigatória para esta coluna)"
                : "Sprints (opcional no Backlog · herda do pai)"}
            </span>
            <div className="os-chip-picker" role="group" aria-label="Sprints da subtarefa">
              {sprintsQuery.data?.length ? (
                sprintsQuery.data.map((sprint) => {
                  const active = sprintIds.includes(sprint.id);
                  return (
                    <button
                      key={sprint.id}
                      type="button"
                      className={`os-chip${active ? " active" : ""}`}
                      aria-pressed={active}
                      style={sprintColorStyle(sprint.color)}
                      onClick={() => handleToggleSprint(sprint.id)}
                    >
                      {active && <Check size={13} aria-hidden="true" />} {sprint.name}
                    </button>
                  );
                })
              ) : (
                <small className="muted">Nenhuma sprint cadastrada.</small>
              )}
            </div>
          </div>

          {requiresSprint && sprintIds.length === 0 && (
            <small role="alert" className="jira-inline-error">
              Selecione ao menos uma sprint para criar a subtarefa em {columnTitle(status)}.
            </small>
          )}
          {errorMsg && (
            <small role="alert" className="jira-inline-error">
              {errorMsg}
            </small>
          )}

          <div className="jira-subtask-form-actions">
            <button type="button" disabled={saving} onClick={resetComposer}>
              Cancelar
            </button>
            <button
              type="button"
              className="primary"
              disabled={saving}
              onClick={() => void handleCreateOrSave()}
            >
              {saving
                ? "Criando…"
                : parentTask
                  ? "Criar subtarefa"
                  : editingPendingId
                    ? "Atualizar subtarefa"
                    : "Adicionar à fila"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
