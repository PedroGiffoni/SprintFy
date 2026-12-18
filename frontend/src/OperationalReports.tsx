import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Clock3,
  History,
  CalendarRange,
  ListTodo,
  FileSpreadsheet,
  FileText,
  X,
  ArrowRight,
  TriangleAlert,
  CheckCircle2,
  CalendarDays,
  CircleDot,
  ListChecks,
  PencilLine,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, download } from "./api";
import { activityLabel, stages, approvals, money, formatTimestamp, priorityMeta, type Field } from "./types";
import { Label, Empty, type Run } from "./App";

type Passage = {
  status: string;
  entered_at: string | null;
  exited_at: string | null;
  duration_seconds: number | null;
  complete: boolean;
  open: boolean;
  entry_actor: string | null;
  exit_actor: string | null;
};
type Cycle = {
  kind: string;
  started_at: string | null;
  completed_at: string | null;
  duration_seconds: number | null;
  complete: boolean;
};
type Event = {
  id: number;
  action: string;
  at: string;
  actor: string;
  origin: string | null;
  destination: string | null;
  reason: string;
};
type Approval = {
  hours_version: number;
  submitted_at: string;
  submitted_by: string;
  used_minutes: number;
  state: string;
  decision_at: string | null;
  decision_by: string | null;
  waiting_seconds: number | null;
  reason: string;
};
interface Card {
  id: number;
  activity_number?: number;
  title: string;
  status: string;
  supplier_name: string | null;
  priority: number;
  due: string | null;
  created_at: string;
  as_of: string;
  historical: boolean;
  history_complete: boolean;
  history_issues: string[];
  age_seconds: number | null;
  current_phase_seconds: number | null;
  lead_time_seconds: number | null;
  idle_seconds: number | null;
  estimated_minutes: number | null;
  used_minutes: number;
  approved_minutes: number;
  hours_deviation_minutes: number | null;
  hours_deviation_percent: string | null;
  approval: string;
  reopen_count: number;
  rejection_count: number;
  resubmission_count: number;
  sprints_visited: number;
  deadline: { state: string; late_days: number | null };
  periods: Passage[];
  phases: { status: string; duration_seconds: number | null; visits: number }[];
  cycles: Cycle[];
  timeline: Event[];
  approval_history: Approval[];
  production_missing_fields: string[];
  fields: Field[];
  values: Record<string, unknown>;
  cost_cents?: number;
  rate_cents?: number | null;
}
interface Sprint {
  id: number;
  name: string;
  state: string;
  as_of: string;
  history_complete: boolean;
  initial_cards: number | null;
  initial_done: number | null;
  commitment_percent: string | null;
  added_after_start: number | null;
  done: number;
  pending: number;
  returned: number;
  scope_cards: number;
  estimated_minutes: number;
  used_minutes: number;
  approved_minutes: number;
  estimated_cards: number;
  cost_cents?: number;
  completion_events_by_day: { date: string; count: number }[];
}
interface Report {
  as_of: string;
  total: number;
  filters: string[];
  period_basis: string;
  items: Card[];
  backlog_oldest: Card[];
  sprints: Sprint[];
  summary: {
    catalog_breakdown?: Record<"orders" | "projects" | "professionals", { name: string; cards: number; used_minutes: number }[]>;
    cards: number;
    complete_histories: number;
    open: number;
    overdue: number;
    reopened: number;
    waiting_approval: number;
    phase_seconds: {
      status: string;
      duration_seconds: number;
      measured_cards: number;
    }[];
    backlog: {
      count: number;
      unassigned: number;
      overdue: number;
      idle_days: number;
      idle: number;
      ready: number;
      by_priority: { value: number; count: number }[];
      by_supplier: { value: number | null; count: number }[];
    };
    recorded_flow: {
      created: number;
      started: number;
      completed: number;
      returned: number;
      basis: string;
    };
  };
  overview: {
    status_counts: { status: string; count: number }[];
    priority_counts: { priority: number; count: number }[];
    label_counts: { text: string; color: string; count: number }[];
    recent_activity: (Event & { card_id: number; card_title: string })[];
    upcoming: { id: number; title: string; status: string; due: string; supplier_name: string | null }[];
    unscheduled: { id: number; title: string; status: string; supplier_name: string | null }[];
    daily_activity: { date: string; created: number; updated: number; completed: number }[];
    created_7d: number;
    updated_7d: number;
    completed_7d: number;
  };
}
const eventNames: Record<string, string> = {
  created: "Card criado",
  edited: "Dados atualizados",
  status_changed: "Etapa alterada",
  included_in_sprint: "Incluído em sprint",
  returned_to_backlog: "Devolvido ao backlog",
  reopened: "Reabertura autorizada",
  hours_submitted: "Horas enviadas",
  hours_decided: "Horas avaliadas",
  schema_versioned: "Configuração atualizada",
  values_versioned: "Campos atualizados",
  reordered: "Prioridade alterada",
  supplier_changed: "Profissional alterado",
  comment_added: "Comentário adicionado",
  attachment_added: "Anexo adicionado",
  sprints_updated: "Sprints atualizadas",
};
const deadlineNames: Record<string, string> = {
  no_due: "Sem prazo",
  unknown: "Sem histórico de conclusão",
  late: "Concluído com atraso",
  on_time: "Concluído no prazo",
  overdue: "Em atraso",
  within_due: "Dentro do prazo",
};
const sprintNames: Record<string, string> = {
  planned: "Planejada",
  active: "Ativa",
  closed: "Encerrada",
};
const num = (value: number | string) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(
    Number(value),
  );
const timestamp = (value: string | null) =>
  value ? formatTimestamp(value) : "Indisponível";
export function duration(value: number | null | undefined): string {
  if (value == null) return "Indisponível";
  const days = Math.floor(value / 86400),
    hours = Math.floor((value % 86400) / 3600),
    minutes = Math.floor((value % 3600) / 60),
    seconds = Math.floor(value % 60);
  return [
    days ? `${num(days)}d` : "",
    hours ? `${hours}h` : "",
    minutes ? `${minutes}min` : "",
    !days && !hours && !minutes ? `${seconds}s` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
const hours = (value: number | null) =>
  value == null ? "Não informadas" : `${num(value / 60)} h`;
function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <article className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </article>
  );
}
const statusColors: Record<string, string> = {
  backlog: "#758195",
  backlog_sprint: "#6366f1",
  todo: "#4f7de8",
  production: "#1367b1",
  review: "#e3a329",
  done: "#399467",
};
const actionLabels: Record<string, string> = {
  created: "criou o card",
  edited: "atualizou os dados",
  status_changed: "moveu o card",
  included_in_sprint: "incluiu em uma sprint",
  returned_to_backlog: "devolveu ao backlog",
  reopened: "reabriu o card",
  hours_submitted: "enviou horas",
  hours_decided: "avaliou as horas",
  schema_versioned: "alterou os campos do card",
  values_versioned: "atualizou campos",
  reordered: "alterou a prioridade",
  supplier_changed: "alterou o profissional",
  comment_added: "comentou no card",
  attachment_added: "adicionou um anexo",
  sprints_updated: "atualizou as sprints",
};
function displayDate(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}
function ReportOverview({
  data,
  onSelect,
}: {
  data: Report;
  onSelect: (id: number) => void;
}) {
  const overview = data.overview;
  const total = data.total;
  const statusData = overview.status_counts.map((item) => ({
    ...item,
    name: stages[item.status] ?? item.status,
  }));
  const priorityTotals = new Map<string, number>();
  for (const item of overview.priority_counts) {
    const label = priorityMeta(item.priority).label;
    priorityTotals.set(label, (priorityTotals.get(label) ?? 0) + item.count);
  }
  const priorityData = Array.from(priorityTotals.entries()).map(([name, count]) => ({
    name,
    count,
  }));
  return (
    <div className="report-overview" aria-label="Resumo dos cards filtrados">
      <div className="overview-heading">
        <div>
          <span className="eyebrow">Painel de operações</span>
          <h2>Resumo dos cards</h2>
          <p>Indicadores e movimentações do recorte atual, alimentados pelos dados da aplicação.</p>
        </div>
        <span className="overview-count">{num(total)} card(s) no recorte</span>
      </div>
      <div className="overview-kpis">
        <article><CheckCircle2 /><strong>{num(overview.completed_7d)}</strong><span>Concluídos nos últimos 7 dias</span></article>
        <article><PencilLine /><strong>{num(overview.updated_7d)}</strong><span>Atualizações registradas em 7 dias</span></article>
        <article><ListChecks /><strong>{num(overview.created_7d)}</strong><span>Cards criados em 7 dias</span></article>
        <article><CalendarDays /><strong>{num(overview.upcoming.length)}</strong><span>Entregas nos próximos 7 dias</span></article>
      </div>
      <div className="overview-grid">
        <section className="overview-panel">
          <header><div><h3>Visão geral do status</h3><p>Distribuição de todos os cards filtrados por etapa.</p></div></header>
          {total ? (
            <div className="overview-donut-layout">
              <div className="overview-chart overview-donut">
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={statusData} dataKey="count" nameKey="name" innerRadius={68} outerRadius={94} paddingAngle={2}>
                      {statusData.map((item) => <Cell key={item.status} fill={statusColors[item.status] ?? "#8893a4"} />)}
                    </Pie>
                    <Tooltip formatter={(value) => [`${value} card(s)`, "Quantidade"]} />
                  </PieChart>
                </ResponsiveContainer>
                <div aria-hidden="true"><strong>{num(total)}</strong><span>Total de cards</span></div>
              </div>
              <ul className="overview-legend">
                {statusData.map((item) => <li key={item.status}><span><i style={{ background: statusColors[item.status] }} />{item.name}</span><strong>{item.count}</strong></li>)}
              </ul>
            </div>
          ) : <Empty>Nenhum card para os filtros selecionados.</Empty>}
        </section>
        <section className="overview-panel">
          <header><div><h3>Atividade recente</h3><p>Últimas alterações registradas nos cards filtrados.</p></div></header>
          {overview.recent_activity.length ? (
            <ol className="overview-activity">
              {overview.recent_activity.map((event) => (
                <li key={`${event.id}-${event.card_id}`}>
                  <span className="activity-dot" />
                  <div><p><strong>{event.actor}</strong> {actionLabels[event.action] ?? "atualizou o card"} <button className="link" onClick={() => onSelect(event.card_id)}>{event.card_title}</button></p><small>{timestamp(event.at)}</small></div>
                </li>
              ))}
            </ol>
          ) : <Empty>Não há atividade registrada para este recorte.</Empty>}
        </section>
        <section className="overview-panel">
          <header><div><h3>Prioridades</h3><p>Quantidade de cards em cada nível configurado.</p></div></header>
          {priorityData.length ? (
            <div className="overview-chart overview-bar">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={priorityData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => [`${value} card(s)`, "Quantidade"]} />
                  <Bar dataKey="count" name="Cards" fill="#3264b6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty>Sem prioridades no recorte.</Empty>}
        </section>
        <section className="overview-panel">
          <header><div><h3>Etiquetas dos cards</h3><p>Distribuição por etiqueta configurada; a aplicação não possui tipo de trabalho nativo.</p></div></header>
          {overview.label_counts.length ? (
            <ul className="overview-labels">
              {overview.label_counts.slice(0, 10).map((label) => <li key={label.text}><span><i style={{ backgroundColor: /^#[0-9a-f]{6}$/i.test(label.color) ? label.color : "#2B4EDA" }} />{label.text}</span><strong>{label.count}</strong></li>)}
            </ul>
          ) : <Empty>Os cards deste recorte ainda não têm etiquetas.</Empty>}
        </section>
        <section className="overview-panel overview-calendar">
          <header><div><h3>Próximas entregas</h3><p>Cards abertos com prazo nos próximos sete dias.</p></div><CalendarDays size={20} aria-hidden="true" /></header>
          {overview.upcoming.length ? <ul className="overview-task-list">{overview.upcoming.map((card) => <li key={card.id}><time>{displayDate(card.due)}</time><div><button className="link" onClick={() => onSelect(card.id)}>{card.title}</button><small>{stages[card.status]} · {card.supplier_name ?? "Sem profissional"}</small></div></li>)}</ul> : <Empty>Nenhuma entrega próxima com esses filtros.</Empty>}
        </section>
        <section className="overview-panel overview-calendar">
          <header><div><h3>Trabalho sem agendamento</h3><p>Cards do backlog sem prazo definido.</p></div><ListTodo size={20} aria-hidden="true" /></header>
          {overview.unscheduled.length ? <ul className="overview-task-list">{overview.unscheduled.map((card) => <li key={card.id}><span className="unscheduled-marker">—</span><div><button className="link" onClick={() => onSelect(card.id)}>{card.title}</button><small>{card.supplier_name ?? "Sem profissional"}</small></div></li>)}</ul> : <Empty>Nenhum card sem prazo no backlog.</Empty>}
        </section>
      </div>
      <p className="overview-footnote">Os indicadores de atividade usam eventos auditados em UTC nos últimos sete dias. O gráfico de categorias usa etiquetas, que são informais e distintas de um tipo nativo.</p>
    </div>
  );
}
function CardAnalysis({
  identity,
  sprintId,
  close,
}: {
  identity: number;
  sprintId: string | null;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const result = useQuery({
    queryKey: ["card-analysis", identity, sprintId],
    queryFn: () =>
      api<Card>(
        `/reports/cards/${identity}` +
          (sprintId ? `?sprint_id=${sprintId}` : ""),
      ),
  });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current!;
    element.showModal();
    return () => {
      element.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  const card = result.data;
  return (
    <dialog
      ref={dialog}
      className="analysis-detail"
      aria-modal="true"
      aria-labelledby="analysis-card-title"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
    >
      <div className="section-title">
        <div>
          <span className="eyebrow">Análise da atividade{card?.activity_number != null && ` ${card.activity_number}`}</span>
          <h2 id="analysis-card-title">
            {card?.title ?? "Carregando análise"}
          </h2>
        </div>
        <button autoFocus aria-label="Fechar análise do card" onClick={close}>
          <X size={18} aria-hidden="true" />
          Fechar
        </button>
      </div>
      {result.isPending && <p role="status">Carregando histórico…</p>}
      {result.isError && <p role="alert">{result.error.message}</p>}
      {card && (
        <>
          <p>
            {stages[card.status]} · {card.supplier_name ?? "Não atribuído"} ·
            Criado em {timestamp(card.created_at)}
          </p>
          <p className="formula">
            Observado até {timestamp(card.as_of)}.{" "}
            {card.historical
              ? "Retrato da sprint encerrada."
              : "Horários corridos, incluindo noites e fins de semana."}{" "}
            Permanência em uma etapa não equivale a horas trabalhadas.
          </p>
          {!card.history_complete && (
            <div className="analysis-warning" role="status">
              <TriangleAlert size={20} aria-hidden="true" />
              <div>
                <strong>Histórico parcial</strong>
                <ul>
                  {card.history_issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <div className="metrics analysis-metrics">
            <Stat
              label="Idade do registro"
              value={duration(card.age_seconds)}
            />
            <Stat
              label="Na etapa atual"
              value={
                card.status === "done"
                  ? "Etapa terminal"
                  : duration(card.current_phase_seconds)
              }
            />
            <Stat
              label="Criação até primeira conclusão"
              value={duration(card.lead_time_seconds)}
            />
            <Stat
              label="Último ciclo"
              value={duration(card.cycles.at(-1)?.duration_seconds)}
            />
          </div>
          <h3>Tempo acumulado em cada fase</h3>
          <div className="analysis-phase-grid">
            {card.phases.map((phase) => (
              <div key={phase.status}>
                <span>{stages[phase.status]}</span>
                <strong>
                  {phase.status === "done"
                    ? "Terminal"
                    : !phase.visits && card.history_complete
                      ? "Sem passagem"
                      : duration(phase.duration_seconds)}
                </strong>
                <small>{phase.visits} passagem(ns) registrada(s)</small>
              </div>
            ))}
          </div>
          <h3>Passagens pelas fases</h3>
          <div
            className="table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Passagens pelas fases"
          >
            <table>
              <caption>Entrada e saída de cada passagem</caption>
              <thead>
                <tr>
                  <th scope="col">Etapa</th>
                  <th scope="col">Entrada</th>
                  <th scope="col">Saída</th>
                  <th scope="col">Duração</th>
                  <th scope="col">Responsáveis</th>
                </tr>
              </thead>
              <tbody>
                {card.periods.map((period, index) => (
                  <tr key={index}>
                    <td>{stages[period.status]}</td>
                    <td>{timestamp(period.entered_at)}</td>
                    <td>
                      {period.open
                        ? "Em aberto no corte"
                        : timestamp(period.exited_at)}
                    </td>
                    <td>
                      {period.status === "done"
                        ? "Não integra o ciclo ativo"
                        : duration(period.duration_seconds)}
                      {!period.complete && (
                        <small>Intervalo não comprovado</small>
                      )}
                    </td>
                    <td>
                      {period.entry_actor ?? "Indisponível"}
                      {period.exit_actor && ` / ${period.exit_actor}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Ciclos de execução e reabertura</h3>
          {card.cycles.length ? (
            <div className="table-wrap">
              <table>
                <caption>Ciclos preservados separadamente</caption>
                <thead>
                  <tr>
                    <th scope="col">Ciclo</th>
                    <th scope="col">Início</th>
                    <th scope="col">Conclusão</th>
                    <th scope="col">Duração</th>
                  </tr>
                </thead>
                <tbody>
                  {card.cycles.map((cycle, index) => (
                    <tr key={index}>
                      <td>
                        {cycle.kind === "reopening" ? "Reabertura" : "Fazendo"}{" "}
                        {index + 1}
                      </td>
                      <td>{timestamp(cycle.started_at)}</td>
                      <td>
                        {cycle.completed_at
                          ? timestamp(cycle.completed_at)
                          : "Em andamento"}
                      </td>
                      <td>{duration(cycle.duration_seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Sem ciclo em Fazendo comprovado.</p>
          )}
          <h3>Horas, prazo e retrabalho</h3>
          <dl className="totals">
            <div>
              <dt>Horas previstas</dt>
              <dd>{hours(card.estimated_minutes)}</dd>
            </div>
            <div>
              <dt>Horas utilizadas / aprovadas</dt>
              <dd>
                {hours(card.used_minutes)} / {hours(card.approved_minutes)}
              </dd>
            </div>
            <div>
              <dt>Desvio de horas</dt>
              <dd>
                {card.hours_deviation_minutes == null
                  ? "Não se aplica sem estimativa"
                  : `${hours(card.hours_deviation_minutes)} (${num(card.hours_deviation_percent!)}%)`}
              </dd>
            </div>
            <div>
              <dt>Prazo</dt>
              <dd>
                {deadlineNames[card.deadline.state]}
                {card.deadline.late_days
                  ? ` · ${card.deadline.late_days} dia(s)`
                  : ""}
              </dd>
            </div>
            <div>
              <dt>Reaberturas / rejeições / reapresentações registradas</dt>
              <dd>
                {card.reopen_count} / {card.rejection_count} /{" "}
                {card.resubmission_count}
              </dd>
            </div>
            <div>
              <dt>Sprints visitadas no histórico</dt>
              <dd>{card.sprints_visited}</dd>
            </div>
            {card.cost_cents !== undefined && (
              <div>
                <dt>Custo consolidado / tarifa congelada</dt>
                <dd>
                  {money(card.cost_cents)} /{" "}
                  {card.rate_cents == null
                    ? "Indisponível"
                    : `${money(card.rate_cents)}/h`}
                </dd>
              </div>
            )}
          </dl>
          <h3>Submissões e decisões de horas</h3>
          {card.approval_history.length ? (
            <div className="table-wrap">
              <table>
                <caption>Espera de cada versão enviada</caption>
                <thead>
                  <tr>
                    <th scope="col">Versão</th>
                    <th scope="col">Envio</th>
                    <th scope="col">Decisão</th>
                    <th scope="col">Espera</th>
                    <th scope="col">Autor decisão</th>
                    <th scope="col">Justificativa</th>
                  </tr>
                </thead>
                <tbody>
                  {card.approval_history.map((entry) => (
                    <tr key={entry.hours_version}>
                      <td>{entry.hours_version}</td>
                      <td>
                        {timestamp(entry.submitted_at)}
                        <small>{entry.submitted_by}</small>
                      </td>
                      <td>
                        {approvals[entry.state]}
                        <small>{timestamp(entry.decision_at)}</small>
                      </td>
                      <td>{duration(entry.waiting_seconds)}</td>
                      <td>{entry.decision_by ?? "Aguardando decisão"}</td>
                      <td>{entry.reason || "Sem justificativa"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Nenhuma submissão de horas registrada.</p>
          )}
          <h3>Linha do tempo</h3>
          {card.timeline.length ? (
            <ol className="analysis-timeline">
              {card.timeline.map((event) => (
                <li key={event.id}>
                  <History size={18} aria-hidden="true" />
                  <div>
                    <strong>
                      {eventNames[event.action] ?? "Atualização registrada"}
                    </strong>
                    <small>
                      {timestamp(event.at)} · {event.actor}
                    </small>
                    {event.origin && event.destination && (
                      <p>
                        {stages[event.origin]}{" "}
                        <ArrowRight size={14} aria-hidden="true" />{" "}
                        {stages[event.destination]}
                      </p>
                    )}
                    {event.reason && <p>{event.reason}</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p>Não há eventos suficientes para reconstruir a linha do tempo.</p>
          )}
          {card.fields.some((field) => field.type !== "native") && (
            <>
              <h3>Campos personalizados visíveis</h3>
              <dl className="totals">
                {card.fields
                  .filter((field) => field.type !== "native")
                  .map((field) => (
                    <div key={field.id}>
                      <dt>{field.label}</dt>
                      <dd>
                        {typeof card.values[field.id] === "boolean"
                          ? card.values[field.id]
                            ? "Sim"
                            : "Não"
                          : Array.isArray(card.values[field.id])
                            ? (card.values[field.id] as unknown[]).join(", ")
                            : String(card.values[field.id] ?? "Não preenchido")}
                      </dd>
                    </div>
                  ))}
              </dl>
            </>
          )}
        </>
      )}
    </dialog>
  );
}
export function OperationalReports({
  query,
  financialExport,
  run,
}: {
  query: string;
  financialExport: boolean;
  run: Run;
}) {
  const [section, setSection] = useState("cards"),
    [page, setPage] = useState(0),
    [selected, setSelected] = useState<number | null>(null),
    [include, setInclude] = useState(false);
  const params = new URLSearchParams(query);
  params.set("idle_days", "7");
  const reportQuery = params.toString();
  const response = useQuery({
    queryKey: ["operational-report", reportQuery, page],
    queryFn: () =>
      api<Report>(`/reports/analysis?${reportQuery}&offset=${page * 25}`),
  });
  const data = response.data;
  const sections = [
    { key: "overview", label: "Resumo", icon: CircleDot },
    { key: "cards", label: "Cards", icon: Clock3 },
    { key: "sprints", label: "Sprints", icon: CalendarRange },
    { key: "backlog", label: "Backlog", icon: ListTodo },
  ];
  return (
    <>
      {response.isPending && (
        <p role="status">Calculando análise operacional…</p>
      )}
      {response.isError && <p role="alert">{response.error.message}</p>}
      {data && (
        <>
          <p className="analysis-reference">
            Observado em {timestamp(data.as_of)} ·{" "}
            {num(data.summary.complete_histories)} de {num(data.total)}{" "}
            histórico(s) completo(s).
          </p>
          <div className="metrics analysis-metrics">
            <Stat label="Cards no recorte" value={num(data.total)} />
            <Stat label="Cards em aberto" value={num(data.summary.open)} />
            <Stat label="Em atraso" value={num(data.summary.overdue)} />
            <Stat
              label="Aguardando aprovação"
              value={num(data.summary.waiting_approval)}
            />
          </div>
          {data.summary.catalog_breakdown && (
            <section className="panel">
              <h2>Atividades e horas registradas</h2>
              {(["orders", "projects", "professionals"] as const).map((key) => {
                const title = { orders: "Por O.S.", projects: "Por projeto", professionals: "Por profissional" }[key];
                return <details key={key} open={key === "orders"}>
                  <summary>{title}</summary>
                  <div className="table-wrap"><table>
                    <caption className="sr-only">{title}</caption>
                    <thead><tr><th scope="col">Grupo</th><th scope="col">Cards</th><th scope="col">Horas registradas</th></tr></thead>
                    <tbody>{data.summary.catalog_breakdown?.[key].map((group) => <tr key={group.name}>
                      <th scope="row">{group.name}</th><td>{num(group.cards)}</td><td>{hours(group.used_minutes)}</td>
                    </tr>)}</tbody>
                  </table></div>
                </details>;
              })}
            </section>
          )}
          <section className="panel">
            <div
              className="analysis-tabs"
              role="tablist"
              aria-label="Visões da análise"
              onKeyDown={(event) => {
                if (
                  !["ArrowRight", "ArrowLeft", "Home", "End"].includes(
                    event.key,
                  )
                )
                  return;
                event.preventDefault();
                let index = sections.findIndex((item) => item.key === section);
                index =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? sections.length - 1
                      : (index +
                          (event.key === "ArrowRight" ? 1 : -1) +
                          sections.length) %
                        sections.length;
                setSection(sections[index].key);
                document
                  .getElementById("analysis-tab-" + sections[index].key)
                  ?.focus();
              }}
            >
              {sections.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  id={"analysis-tab-" + key}
                  role="tab"
                  aria-selected={section === key}
                  aria-controls="analysis-panel"
                  tabIndex={section === key ? 0 : -1}
                  onClick={() => setSection(key)}
                >
                  <Icon size={18} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
            <div
              id="analysis-panel"
              role="tabpanel"
              aria-labelledby={"analysis-tab-" + section}
            >
              {section === "overview" && (
                <ReportOverview data={data} onSelect={setSelected} />
              )}
              {section === "cards" && (
                <>
                  <h2>Prévia do relatório de cards</h2>
                  <p role="status">{data.total} atividade(s) encontrada(s).</p>
                  {data.filters.length > 0 && (
                    <ul aria-label="Filtros aplicados">
                      {data.filters.map((value, index) => (
                        <li key={index}>{value}</li>
                      ))}
                    </ul>
                  )}
                  {data.total === 0 ? (
                    <Empty>
                      Nenhuma atividade atende aos filtros selecionados.
                    </Empty>
                  ) : (
                    <div
                      className="table-wrap"
                      tabIndex={0}
                      role="region"
                      aria-label="Análise dos cards"
                    >
                      <table>
                        <caption>
                          Selecione o código de um card para abrir os tempos e a
                          linha do tempo
                        </caption>
                        <thead>
                          <tr>
                            {[
                              "ID",
                              "Título",
                              "Etapa",
                              "Profissional",
                              "Fase atual",
                              "Idade do registro",
                              "Criação até 1ª conclusão",
                              "Último ciclo",
                              "Prazo",
                              "Histórico",
                            ].map((label) => (
                              <th key={label} scope="col">
                                {label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {data.items.map((card) => (
                            <tr key={card.id}>
                              <td>
                                <button
                                  className="link"
                                  aria-label={`Analisar ${activityLabel(card.activity_number)}`}
                                  onClick={() => setSelected(card.id)}
                                >
                                  {activityLabel(card.activity_number)}
                                </button>
                              </td>
                              <td>{card.title}</td>
                              <td>
                                <span className={"badge " + card.status}>
                                  {stages[card.status]}
                                </span>
                              </td>
                              <td>{card.supplier_name ?? "Não atribuído"}</td>
                              <td>
                                {card.status === "done"
                                  ? "Terminal"
                                  : duration(card.current_phase_seconds)}
                              </td>
                              <td>{duration(card.age_seconds)}</td>
                              <td>{duration(card.lead_time_seconds)}</td>
                              <td>
                                {duration(card.cycles.at(-1)?.duration_seconds)}
                              </td>
                              <td>{deadlineNames[card.deadline.state]}</td>
                              <td>
                                {card.history_complete ? "Completo" : "Parcial"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="actions">
                    <button
                      disabled={page === 0}
                      onClick={() => setPage(page - 1)}
                    >
                      Página anterior
                    </button>
                    <span>Página {page + 1}</span>
                    <button
                      disabled={(page + 1) * 25 >= data.total}
                      onClick={() => setPage(page + 1)}
                    >
                      Próxima página
                    </button>
                  </div>
                </>
              )}
              {section === "sprints" && (
                <>
                  <h2>Resumo de sprints</h2>
                  <p>
                    Valores referentes aos cards deste recorte. Sprints
                    encerradas preservam os dados do encerramento.
                  </p>
                  {!data.sprints.length ? (
                    <Empty>Nenhuma sprint com cards neste recorte.</Empty>
                  ) : (
                    data.sprints.map((sprint) => (
                      <article className="analysis-sprint" key={sprint.id}>
                        <div className="section-title">
                          <h3>{sprint.name}</h3>
                          <span className="badge">
                            {sprintNames[sprint.state]}
                          </span>
                        </div>
                        <p>
                          Observado até {timestamp(sprint.as_of)}
                          {!sprint.history_complete &&
                            " · Base histórica parcial"}
                        </p>
                        <dl className="totals">
                          <div>
                            <dt>Cards iniciais / iniciais concluídos</dt>
                            <dd>
                              {sprint.initial_cards ?? "Indisponível"} /{" "}
                              {sprint.initial_done ?? "Indisponível"}
                            </dd>
                          </div>
                          <div>
                            <dt>Cumprimento do compromisso inicial</dt>
                            <dd>
                              {sprint.commitment_percent == null
                                ? "Sem base de cálculo"
                                : num(sprint.commitment_percent) + "%"}
                            </dd>
                          </div>
                          <div>
                            <dt>Adicionados após o início</dt>
                            <dd>
                              {sprint.added_after_start ?? "Indisponível"}
                            </dd>
                          </div>
                          <div>
                            <dt>Concluídos / pendentes / devolvidos</dt>
                            <dd>
                              {sprint.done} / {sprint.pending} /{" "}
                              {sprint.returned}
                            </dd>
                          </div>
                          <div>
                            <dt>Horas previstas / utilizadas / aprovadas</dt>
                            <dd>
                              {hours(sprint.estimated_minutes)} /{" "}
                              {hours(sprint.used_minutes)} /{" "}
                              {hours(sprint.approved_minutes)}
                            </dd>
                          </div>
                          <div>
                            <dt>Cards com estimativa</dt>
                            <dd>
                              {sprint.estimated_cards} de {sprint.scope_cards}
                            </dd>
                          </div>
                          {sprint.cost_cents !== undefined && (
                            <div>
                              <dt>Custo consolidado</dt>
                              <dd>{money(sprint.cost_cents)}</dd>
                            </div>
                          )}
                        </dl>
                        <h3>Conclusões registradas por dia</h3>
                        <p className="formula">
                          Eventos de conclusão no intervalo da sprint. Uma
                          reabertura pode gerar uma nova conclusão do mesmo
                          card.
                        </p>
                        {sprint.completion_events_by_day.length ? (
                          <ul>
                            {sprint.completion_events_by_day.map((day) => (
                              <li key={day.date}>
                                {new Date(
                                  day.date + "T12:00:00",
                                ).toLocaleDateString("pt-BR")}
                                : {day.count} conclusão(ões)
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p>
                            Sem eventos de conclusão no intervalo observado.
                          </p>
                        )}
                      </article>
                    ))
                  )}
                </>
              )}
              {section === "backlog" && (
                <>
                  <h2>Análise do backlog</h2>
                  <div className="metrics analysis-metrics">
                    <Stat
                      label="No backlog"
                      value={data.summary.backlog.count}
                    />
                    <Stat
                      label="Sem profissional"
                      value={data.summary.backlog.unassigned}
                    />
                    <Stat
                      label={`Parados há ${data.summary.backlog.idle_days} dias`}
                      value={data.summary.backlog.idle}
                    />
                    <Stat
                      label="Sem pendência visível para Fazendo"
                      value={data.summary.backlog.ready}
                    />
                  </div>
                  <p className="formula">
                    Prontidão considera o profissional e os campos visíveis
                    exigidos para A fazer ou Fazendo. A autorização final
                    continua validada pelo servidor. Histórico incompleto pode
                    impedir medir inatividade.
                  </p>
                  <h3>Cards mais antigos no backlog</h3>
                  {data.backlog_oldest.length ? (
                    <div className="table-wrap">
                      <table>
                        <caption>Até 10 cards mais antigos do recorte</caption>
                        <thead>
                          <tr>
                            <th scope="col">Card</th>
                            <th scope="col">Idade</th>
                            <th scope="col">Permanência atual</th>
                            <th scope="col">Sem alteração observada</th>
                            <th scope="col">Pendências visíveis</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.backlog_oldest.map((card) => (
                            <tr key={card.id}>
                              <td>
                                <button
                                  className="link"
                                  onClick={() => setSelected(card.id)}
                                >
                                  {card.title}
                                </button>
                              </td>
                              <td>{duration(card.age_seconds)}</td>
                              <td>{duration(card.current_phase_seconds)}</td>
                              <td>{duration(card.idle_seconds)}</td>
                              <td>
                                {card.production_missing_fields.join(", ") ||
                                  "Nenhuma pendência visível"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty>Nenhum card no backlog para este recorte.</Empty>
                  )}
                  <div className="dashboard-grid">
                    <div>
                      <h3>Distribuição por prioridade</h3>
                      <ul>
                        {data.summary.backlog.by_priority.map((group) => (
                          <li key={group.value}>
                            {priorityMeta(group.value).label}: {group.count} card(s)
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3>Distribuição por profissional</h3>
                      <ul>
                        {data.summary.backlog.by_supplier.map((group) => (
                          <li key={String(group.value)}>
                            {group.value == null
                              ? "Não atribuído"
                              : `Profissional #${group.value}`}
                            : {group.count} card(s)
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <h3>Entradas e saídas registradas</h3>
                  <p className="formula">{data.summary.recorded_flow.basis}</p>
                  <dl className="totals">
                    <div>
                      <dt>Criações / entradas em Fazendo</dt>
                      <dd>
                        {data.summary.recorded_flow.created} /{" "}
                        {data.summary.recorded_flow.started}
                      </dd>
                    </div>
                    <div>
                      <dt>Conclusões / retornos ao backlog</dt>
                      <dd>
                        {data.summary.recorded_flow.completed} /{" "}
                        {data.summary.recorded_flow.returned}
                      </dd>
                    </div>
                  </dl>
                </>
              )}
            </div>
          </section>
        </>
      )}
      <section className="panel">
        <h2>Exportar relatório</h2>
        <p>
          Excel inclui cards, fases, linha do tempo, aprovações, sprints e
          backlog. PDF apresenta o mesmo recorte com seus históricos. HTML reúne
          dashboards, gráficos e detalhes em um documento interativo que abre
          sem internet, com animações opcionais e versão para impressão.
        </p>
        {financialExport && (
          <Label title="Incluir custos aprovados">
            <input
              type="checkbox"
              checked={include}
              onChange={(event) => setInclude(event.target.checked)}
            />
          </Label>
        )}
        <div className="actions">
          <button
            className="primary"
            disabled={!data || response.isFetching || response.isError}
            onClick={() =>
              run(() =>
                download(
                  `/exports/xlsx?${reportQuery}&analysis=true&financial=${include}`,
                ),
              )
            }
          >
            <FileSpreadsheet size={18} aria-hidden="true" />
            Exportar Excel (.xlsx)
          </button>
          <button
            disabled={!data || response.isFetching || response.isError}
            onClick={() =>
              run(() =>
                download(
                  `/exports/pdf?${reportQuery}&analysis=true&financial=${include}`,
                ),
              )
            }
          >
            <FileText size={18} aria-hidden="true" />
            Exportar PDF
          </button>
          <button
            disabled={!data || response.isFetching || response.isError}
            onClick={() =>
              run(() =>
                download(
                  `/exports/html?${reportQuery}&analysis=true&financial=${include}`,
                ),
              )
            }
          >
            <FileText size={18} aria-hidden="true" />
            Exportar HTML
          </button>
        </div>
      </section>
      {selected !== null && (
        <CardAnalysis
          key={selected}
          identity={selected}
          sprintId={params.get("sprint_id")}
          close={() => setSelected(null)}
        />
      )}
    </>
  );
}
