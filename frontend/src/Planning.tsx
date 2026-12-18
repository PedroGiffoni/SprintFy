import { confirmAction } from "./confirmAction";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X, Zap } from "lucide-react";
import { api } from "./api";
import { Empty, type Run } from "./App";
import { AutomationFlowBuilder } from "./AutomationFlowBuilder";
import type { AutomationRule, AutomationRuleDraft, CapacityUser, WorkflowAction } from "./automationTypes";

type AutomationRun = { id: number; created_at: string; rule_id: number | null; rule_name: string; trigger: string; task_id: number; task_key: string; task_title: string; actor_name: string; changed_fields: string[]; comments_added: number; watchers_added: number; skipped_actions: number };
const actionSummary = (action: WorkflowAction, users: CapacityUser[] = []) => action.action === "set_priority" ? `prioridade ${action.config.priority}` : action.action === "add_label" ? `adicionar etiqueta ${action.config.text}` : action.action === "remove_label" ? `remover etiqueta ${action.config.text}` : action.action === "set_due_after_days" ? `prazo ${action.config.days} dias após criação` : action.action === "assign_internal_user" ? `responsável ${users.find((user) => user.id === action.config.user_id)?.username ?? `#${action.config.user_id}`}` : action.action === "add_watcher" ? `observador ${users.find((user) => user.id === action.config.user_id)?.username ?? `#${action.config.user_id}`}` : action.action === "set_custom_fields" ? `atualizar campos ${Object.keys((action.config.values as Record<string, unknown>) ?? {}).join(", ")}` : `comentário “${action.config.body}”`;
const automationActionSummary = actionSummary;
const automationTriggerNames: Record<string, string> = { card_created: "Card criado", task_updated: "Card editado", field_changed: "Valor do campo alterado", assignee_changed: "Responsável ou profissional alterado", due_changed: "Prazo alterado", priority_changed: "Prioridade alterada", status_changed: "Card transicionado", comment_added: "Comentário adicionado", attachment_added: "Anexo adicionado", link_added: "Relação entre cards criada", link_removed: "Relação entre cards removida", hours_submitted: "Horas enviadas", hours_decided: "Horas aprovadas ou rejeitadas", sprint_started: "Sprint iniciada", sprint_completed: "Sprint encerrada", sprint_scope_changed: "Card adicionado ou removido da sprint", development_event: "Evento de desenvolvimento", scheduled_daily: "Agendamento recorrente" };
const triggerOptionsLabel = (trigger: string, frequency?: "daily" | "weekly", time?: string | null) => trigger === "scheduled_daily" ? `${frequency === "weekly" ? "Semanal" : "Diariamente"} às ${time ?? "09:00"} UTC` : automationTriggerNames[trigger] ?? trigger;

const initialAutomationRule: AutomationRuleDraft = {
  name: "", trigger: "status_changed", schedule_time: "09:00", schedule_frequency: "daily", schedule_weekdays: [],
  action: "set_priority", priority: "0", label: "", comment: "", due_days: "14", assignee_user: "",
  custom_field_values: "{}", assignee_filter: "", due_window: "", overdue: "", color: "#2B4EDA",
  statuses: "", work_types: "", approval_states: "", priority_min: "", priority_max: "", labels: "", due_set: "",
  release_assigned: "", component_assigned: "", blocked: "", development_providers: "", development_event_types: "",
  development_states: "", comment_contains: "", attachment_media_types: "", link_types: "", changed_fields: "", sprint_scope_action: "",
};

export function Planning({ canAutomation, run }: { canAutomation: boolean; run: Run }) {
  const [rule, setRule] = useState<AutomationRuleDraft>(initialAutomationRule);
  const [automationActions, setAutomationActions] = useState<WorkflowAction[]>([]);
  const [customFieldsJson, setCustomFieldsJson] = useState("");
  const [actionDraftDirty, setActionDraftDirty] = useState(false);
  const [editingAutomationId, setEditingAutomationId] = useState<number | null>(null);
  const [automationBuilderOpen, setAutomationBuilderOpen] = useState(false);
  const [automationEnabled, setAutomationEnabled] = useState(true);
  const [automationRunOffset, setAutomationRunOffset] = useState(0);
  const workflowAssignees = useQuery({ queryKey: ["workflow-assignees"], queryFn: () => api<CapacityUser[]>("/directory/workflow-assignees"), enabled: canAutomation });
  const automations = useQuery({ queryKey: ["automation-rules"], queryFn: () => api<AutomationRule[]>("/automations"), enabled: canAutomation });
  const automationRuns = useQuery({ queryKey: ["automation-runs", automationRunOffset], queryFn: () => api<AutomationRun[]>(`/automations/runs?limit=25&offset=${automationRunOffset}`), enabled: canAutomation, refetchInterval: 15000 });
  const saveAutomation = () => run(async () => {
    if (rule.trigger === "scheduled_daily" && rule.schedule_frequency === "weekly" && !rule.schedule_weekdays.length) throw new Error("Selecione ao menos um dia para a recorrência semanal.");
    const actions = [...automationActions];
    if (!actions.length) throw new Error("Adicione ao menos uma ação à automação.");
    if (actions.length > 10) throw new Error("Cada regra pode ter até 10 ações.");
    const conditions = {
      ...(rule.statuses.trim() ? { statuses: rule.statuses.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.work_types.trim() ? { work_types: rule.work_types.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.approval_states.trim() ? { approval_states: rule.approval_states.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.priority_min.trim() ? { priority_min: Number(rule.priority_min) } : {}),
      ...(rule.priority_max.trim() ? { priority_max: Number(rule.priority_max) } : {}),
      ...(rule.labels.trim() ? { labels: rule.labels.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.due_set !== "" ? { due_set: rule.due_set === "true" } : {}),
      ...(rule.assignee_filter !== "" ? { assignee_user_ids: [Number(rule.assignee_filter)] } : {}),
      ...(rule.due_window !== "" ? { due_within_days: Number(rule.due_window) } : {}),
      ...(rule.overdue !== "" ? { overdue: rule.overdue === "true" } : {}),
      ...(rule.release_assigned !== "" ? { release_assigned: rule.release_assigned === "true" } : {}),
      ...(rule.component_assigned !== "" ? { component_assigned: rule.component_assigned === "true" } : {}),
      ...(rule.blocked !== "" ? { blocked: rule.blocked === "true" } : {}),
      ...(rule.trigger === "development_event" && rule.development_providers.trim() ? { development_providers: rule.development_providers.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.trigger === "development_event" && rule.development_event_types.trim() ? { development_event_types: rule.development_event_types.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.trigger === "development_event" && rule.development_states.trim() ? { development_states: rule.development_states.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.trigger === "comment_added" && rule.comment_contains.trim() ? { comment_contains: rule.comment_contains.trim() } : {}),
      ...(rule.trigger === "attachment_added" && rule.attachment_media_types.trim() ? { attachment_media_types: rule.attachment_media_types.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(["link_added", "link_removed"].includes(rule.trigger) && rule.link_types.trim() ? { link_types: rule.link_types.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.trigger === "field_changed" && rule.changed_fields.trim() ? { changed_fields: rule.changed_fields.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
      ...(rule.trigger === "sprint_scope_changed" && rule.sprint_scope_action ? { sprint_scope_actions: [rule.sprint_scope_action] } : {}),
      ...(customFieldsJson.trim() ? { custom_field_equals: JSON.parse(customFieldsJson) } : {}),
    };
    const payload = {
      name: rule.name,
      trigger: rule.trigger,
      schedule_time: rule.trigger === "scheduled_daily" ? rule.schedule_time : null,
      schedule_frequency: rule.trigger === "scheduled_daily" ? rule.schedule_frequency : "daily",
      schedule_weekdays: rule.trigger === "scheduled_daily" && rule.schedule_frequency === "weekly" ? rule.schedule_weekdays : [],
      action: actions[0].action,
      actions,
      conditions,
      config: actions[0].config,
      enabled: automationEnabled,
    };
    await api(editingAutomationId ? `/automations/${editingAutomationId}` : "/automations", editingAutomationId ? "PUT" : "POST", payload);
    setEditingAutomationId(null);
    setAutomationEnabled(true);
    setAutomationActions([]);
    setCustomFieldsJson("");
    setActionDraftDirty(false);
    setRule(initialAutomationRule);
    setAutomationBuilderOpen(false);
  });
  const editAutomation = (row: AutomationRule) => {
    const list = (key: string) => Array.isArray(row.conditions[key]) ? (row.conditions[key] as string[]).join(",") : "";
    setAutomationActions(row.actions?.length ? row.actions : [{ action: row.action as WorkflowAction["action"], config: row.config }]);
    setCustomFieldsJson(JSON.stringify(row.conditions.custom_field_equals ?? {}, null, 2));
    setActionDraftDirty(false);
    setRule({
      name: row.name,
      trigger: row.trigger,
      schedule_time: row.schedule_time ?? "09:00",
      schedule_frequency: row.schedule_frequency ?? "daily",
      schedule_weekdays: row.schedule_weekdays ?? [],
      action: (row.actions?.at(-1)?.action ?? row.action) as AutomationRuleDraft["action"],
      priority: String(row.config.priority ?? 0),
      label: String(row.config.text ?? ""),
      comment: String(row.config.body ?? ""),
      due_days: String(row.actions?.at(-1)?.config.days ?? 14),
      assignee_user: String(row.actions?.at(-1)?.config.user_id ?? ""),
      custom_field_values: JSON.stringify(row.actions?.at(-1)?.config.values ?? {}, null, 2),
      color: String(row.config.color ?? "#2B4EDA"),
      statuses: list("statuses"),
      work_types: list("work_types"),
      approval_states: list("approval_states"),
      priority_min: row.conditions.priority_min == null ? "" : String(row.conditions.priority_min),
      priority_max: row.conditions.priority_max == null ? "" : String(row.conditions.priority_max),
      labels: list("labels"),
      due_set: typeof row.conditions.due_set === "boolean" ? String(row.conditions.due_set) : "",
      assignee_filter: Array.isArray(row.conditions.assignee_user_ids) ? String(row.conditions.assignee_user_ids[0] ?? "") : "",
      due_window: row.conditions.due_within_days == null ? "" : String(row.conditions.due_within_days),
      overdue: typeof row.conditions.overdue === "boolean" ? String(row.conditions.overdue) : "",
      release_assigned: typeof row.conditions.release_assigned === "boolean" ? String(row.conditions.release_assigned) : "",
      component_assigned: typeof row.conditions.component_assigned === "boolean" ? String(row.conditions.component_assigned) : "",
      blocked: typeof row.conditions.blocked === "boolean" ? String(row.conditions.blocked) : "",
      development_providers: list("development_providers"),
      development_event_types: list("development_event_types"),
      development_states: list("development_states"),
      comment_contains: String(row.conditions.comment_contains ?? ""),
      attachment_media_types: list("attachment_media_types"),
      link_types: list("link_types"),
      changed_fields: list("changed_fields"),
      sprint_scope_action: list("sprint_scope_actions")[0] ?? "",
    });
    const lastAction = row.actions?.at(-1) ?? { action: row.action, config: row.config };
    if (lastAction.action === "set_priority") setRule((current) => ({ ...current, priority: String(lastAction.config.priority ?? 0) }));
    if (lastAction.action === "add_label") setRule((current) => ({ ...current, label: String(lastAction.config.text ?? ""), color: String(lastAction.config.color ?? "#2B4EDA") }));
    if (lastAction.action === "add_comment") setRule((current) => ({ ...current, comment: String(lastAction.config.body ?? "") }));
    if (lastAction.action === "set_due_after_days") setRule((current) => ({ ...current, due_days: String(lastAction.config.days ?? 14) }));
    if (lastAction.action === "assign_internal_user" || lastAction.action === "add_watcher") setRule((current) => ({ ...current, assignee_user: String(lastAction.config.user_id ?? "") }));
    setAutomationEnabled(row.enabled);
    setEditingAutomationId(row.id);
    setAutomationBuilderOpen(true);
  };
  const createAutomation = () => {
    setRule(initialAutomationRule);
    setAutomationActions([]);
    setCustomFieldsJson("");
    setActionDraftDirty(false);
    setAutomationEnabled(true);
    setEditingAutomationId(null);
    setAutomationBuilderOpen(true);
  };
  return <section className="planning-page">
    <div className="page-intro"><p>Crie automações com gatilhos, condições e ações para os cards e sprints do quadro selecionado.</p></div>
    {!canAutomation && <Empty>Você não tem permissão para administrar as automações deste quadro.</Empty>}
    {canAutomation && (automationBuilderOpen
      ? <AutomationFlowBuilder
          rule={rule}
          setRule={setRule}
          actions={automationActions}
          setActions={setAutomationActions}
          enabled={automationEnabled}
          setEnabled={setAutomationEnabled}
          actionDraftDirty={actionDraftDirty}
          setActionDraftDirty={setActionDraftDirty}
          customFieldsJson={customFieldsJson}
          setCustomFieldsJson={setCustomFieldsJson}
          users={workflowAssignees.data ?? []}
          editingId={editingAutomationId}
          onSave={saveAutomation}
          onCancel={async () => {
            if (rule.name.trim() || automationActions.length > 0 || actionDraftDirty) {
              if (!await confirmAction("Descartar alterações não salvas desta automação?")) return;
            }
            setAutomationBuilderOpen(false);
            setEditingAutomationId(null);
          }}
        />
      : <>
        <section className="panel automation-rules-overview">
          <div className="section-heading">
            <div><h2>Regras de automação</h2><p>Defina o que acontece automaticamente nos cards e sprints deste quadro.</p></div>
            <button type="button" className="primary" onClick={createAutomation}><Plus size={16} /> Criar automação</button>
          </div>
          {automations.isPending ? <Empty>Carregando automações…</Empty>
            : automations.isError ? <Empty>{automations.error.message}</Empty>
              : !automations.data.length ? <div className="automation-empty-state"><span><Zap size={22} /></span><strong>Nenhuma automação configurada</strong><p>Monte seu primeiro fluxo escolhendo o que o inicia, quais condições deve atender e o que acontece em seguida.</p><button type="button" className="primary" onClick={createAutomation}><Plus size={16} /> Criar automação</button></div>
                : <div className="planning-list">{automations.data.map((row) => <article className="planning-item panel automation-rule-row" key={row.id}>
                  <div className="automation-rule-status" aria-label={row.enabled ? "Automação ativa" : "Automação desativada"}><span className={row.enabled ? "active" : ""} /></div>
                  <div className="automation-rule-description"><strong>{row.name}</strong><p>{triggerOptionsLabel(row.trigger, row.schedule_frequency, row.schedule_time)} · {(row.actions?.length ? row.actions : [{ action: row.action as WorkflowAction["action"], config: row.config }]).map((action) => automationActionSummary(action, workflowAssignees.data ?? [])).join(" → ")}</p><small>{row.enabled ? "Ativa" : "Desativada"} · {Object.keys(row.conditions ?? {}).length} filtro(s)</small></div>
                  <div className="actions"><button type="button" onClick={() => editAutomation(row)}>Editar</button><button type="button" onClick={() => run(() => api(`/automations/${row.id}`, "PUT", { ...row, enabled: !row.enabled }))}>{row.enabled ? "Desativar" : "Ativar"}</button><button type="button" className="danger" onClick={async () => { if (await confirmAction(`Excluir a regra de automação “${row.name}”?`)) await run(() => api(`/automations/${row.id}`, "DELETE")); }}><X size={15} /> Remover</button></div>
                </article>)}</div>}
        </section>
        <section className="panel automation-run-log">
          <div className="section-heading"><div><h2>Histórico de execuções</h2><p>Registro recente das ações automáticas. Conteúdo de campos e comentários é omitido.</p></div></div>
          {automationRuns.isPending ? <Empty>Carregando execuções…</Empty> : automationRuns.isError ? <Empty>{automationRuns.error.message}</Empty> : !automationRuns.data.length ? <Empty>Nenhuma execução registrada ainda.</Empty> : <div className="planning-list">{automationRuns.data.map((entry) => <article className="planning-item" key={entry.id}><div><strong>{entry.rule_name} · {entry.task_key}</strong><p>{entry.task_title}</p><small>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(entry.created_at))} · {entry.actor_name} · gatilho: {automationTriggerNames[entry.trigger] ?? entry.trigger}</small><small>{entry.changed_fields.length ? `Campos alterados: ${entry.changed_fields.join(", ")}` : "Sem alteração de campo"}{entry.comments_added ? ` · ${entry.comments_added} comentário(s)` : ""}{entry.watchers_added ? ` · ${entry.watchers_added} observador(es)` : ""}{entry.skipped_actions ? ` · ${entry.skipped_actions} ação(ões) ignorada(s)` : ""}</small></div></article>)}</div>}
          <div className="actions"><button disabled={automationRunOffset === 0} onClick={() => setAutomationRunOffset((value) => Math.max(0, value - 25))}>Mais recentes</button><button disabled={!automationRuns.data || automationRuns.data.length < 25} onClick={() => setAutomationRunOffset((value) => value + 25)}>Anteriores</button></div>
        </section>
      </>)}
  </section>;
}
