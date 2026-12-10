import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, ClipboardList, Clock3, TriangleAlert } from "lucide-react";
import { Empty, Label, type Run } from "./App";
import { api, download } from "./api";
import { sprintListQuery } from "./sprintQueries";
import { ReportFilters, type ReportCondition } from "./ReportFilters";
import { activityLabel, money, stages, type Task } from "./types";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  CartesianGrid,
  ReferenceLine,
} from "recharts";
import { OperationalReports } from "./OperationalReports";

const dashboardColors = ["#2459bd", "#3983c7", "#63a6db", "#0e7d62", "#df9d16", "#9b59b6", "#e16b55"];

function formatMinutes(minutes?: number | null) {
  const total = Math.max(0, Math.round(Number(minutes ?? 0)));
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}min`;
}

export function Dashboard({ query, scopeLabel }: { query: string; scopeLabel?: string }) {
  const data = useQuery({
    queryKey: ["dashboard", query],
    queryFn: () => api("/dashboard?" + query),
  });
  if (data.isPending) return <Empty>Carregando indicadores…</Empty>;
  if (data.isError) return <Empty>{data.error.message}</Empty>;
  const d = data.data;
  return (
    <>
      <div className="section-title">
        <h2>Visão geral</h2>
        <span>{scopeLabel ? `Escopo: ${scopeLabel}` : "Indicadores do período selecionado"}</span>
      </div>
      <div className="metrics">
        {[
          {
            label: "Tarefas planejadas",
            value: d.planned,
            hint: "No escopo selecionado",
            icon: ClipboardList,
            tone: "info",
          },
          {
            label: "Concluídas",
            value: d.done,
            hint: `${new Intl.NumberFormat("pt-BR").format(Number(d.completion_percent))}% de conclusão`,
            icon: CircleCheck,
            tone: "success",
          },
          {
            label: "Pendentes",
            value: d.pending,
            hint: "Entregas em andamento",
            icon: Clock3,
            tone: "warning",
          },
          {
            label: "Em atraso",
            value: d.overdue,
            hint: "Com prazo vencido",
            icon: TriangleAlert,
            tone: "error",
          },
        ].map(({ label, value, hint, icon: Icon, tone }) => (
          <article className="metric" key={label} data-tone={tone}>
            <div className="metric-heading">
              <span>{label}</span>
              <span className="metric-icon">
                <Icon size={20} aria-hidden="true" />
              </span>
            </div>
            <strong>{new Intl.NumberFormat("pt-BR").format(value)}</strong>
            <small>{hint}</small>
          </article>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <h3>Distribuição das atividades</h3>
          <p>Quantidade por etapa do fluxo</p>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart
              data={d.by_status.map((row: any) => ({
                ...row,
                label: row.label ?? stages[row.status] ?? row.status,
              }))}
            >
              <XAxis
                dataKey="label"
                tick={{ fontSize: 13, fill: "hsl(var(--muted-foreground))" }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: "hsl(var(--muted-foreground))" }}
              />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--card))",
                  color: "hsl(var(--foreground))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 8,
                }}
                labelStyle={{ color: "hsl(var(--foreground))" }}
              />
              <Bar
                isAnimationActive={false}
                dataKey="count"
                name="Atividades"
                fill="hsl(var(--primary))"
                radius={[5, 5, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </section>
        <section className="panel">
          <h3>Esforço e acompanhamento</h3>
          <dl className="totals">
            <div>
              <dt>Horas previstas</dt>
              <dd>{(d.estimated_minutes / 60).toLocaleString("pt-BR")}</dd>
            </div>
            <div>
              <dt>Horas utilizadas</dt>
              <dd>{(d.used_minutes / 60).toLocaleString("pt-BR")}</dd>
            </div>
            <div>
              <dt>Desvio em horas</dt>
              <dd>{(d.deviation_minutes / 60).toLocaleString("pt-BR")}</dd>
            </div>
            {d.cost_cents !== undefined && (
              <div>
                <dt>Custo consolidado</dt>
                <dd>{money(d.cost_cents)}</dd>
              </div>
            )}
          </dl>
          <p className="formula">
            Conclusão = concluídas ÷ planejadas × 100.
            <br />
            Desvio = utilizadas − previstas.
            <br />
            Pontualidade = concluídas no prazo ÷ concluídas com prazo × 100:{" "}
            {d.on_time_percent}%.
            <br />
            Sem prazo: não classificada em atraso.
            <br />
            Custos incluem apenas horas aprovadas.
          </p>
        </section>
      </div>
      {d.sprint_evolution?.length > 0 && (
        <section className="panel">
          <h3>Evolução das sprints</h3>
          <p>
            Planejadas e concluídas por sprint. Sprints encerradas usam o
            retrato do encerramento.
          </p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={d.sprint_evolution}>
              <XAxis
                dataKey="name"
                tick={{ fontSize: 13, fill: "hsl(var(--muted-foreground))" }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: "hsl(var(--muted-foreground))" }}
              />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--card))",
                  color: "hsl(var(--foreground))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 8,
                }}
                labelStyle={{ color: "hsl(var(--foreground))" }}
              />
              <Bar
                dataKey="planned"
                name="Planejadas"
                fill="hsl(var(--secondary))"
                isAnimationActive={false}
              />
              <Bar
                isAnimationActive={false}
                dataKey="done"
                name="Concluídas"
                fill="hsl(var(--primary))"
              />
            </BarChart>
          </ResponsiveContainer>
        </section>
      )}
      {d.by_supplier?.length > 0 && (
        <section className="panel">
          <h3>Descritivo de horas por profissional</h3>
          <p className="muted">Profissionais e horas exatas referentes à O.S. / plano selecionado acima.</p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Profissional</th>
                  <th>Atividades</th>
                  <th>Horas previstas</th>
                  <th>Horas utilizadas</th>
                  {d.cost_cents !== undefined && <th>Custo aprovado</th>}
                </tr>
              </thead>
              <tbody>
                {d.by_supplier.map(
                  (row: {
                    supplier_id: number;
                    supplier_name?: string;
                    tasks_count?: number;
                    estimated_minutes?: number;
                    used_minutes?: number;
                    approved_minutes?: number;
                    cost_cents?: number;
                  }) => (
                    <tr key={row.supplier_id}>
                      <td>{row.supplier_name ?? `Profissional #${row.supplier_id}`}</td>
                      <td>{row.tasks_count ?? 0}</td>
                      <td>{formatMinutes(row.estimated_minutes)}</td>
                      <td>{formatMinutes(row.used_minutes)}</td>
                      {d.cost_cents !== undefined && <td>{money(row.cost_cents ?? 0)}</td>}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {d.planned === 0 && (
        <Empty>Nenhuma atividade para os filtros selecionados.</Empty>
      )}
    </>
  );
}

function MonthlyReportExports({ financial, run, query }: { financial: boolean; run: Run; query: string }) {
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
  }).format(new Date()));
  const [includeFinancial, setIncludeFinancial] = useState(false);
  const exportReport = () => {
    const params = new URLSearchParams({ month });
    const current = new URLSearchParams(query);
    for (const key of ["order_id", "project_id", "supplier_id", "sprint_id"]) {
      const value = current.get(key);
      if (value) params.set(key, value);
    }
    if (financial && includeFinancial) params.set("financial", "true");
    void run(() => download(
      `/reports/monthly/tecnico-mensal.html?${params}`,
      `sprintfy-relatorio-tecnico-atividades-${month}.html`,
    ));
  };
  return <section className="panel">
    <h2>Relatório técnico e de atividades mensal em HTML</h2>
    <p>Engloba todas as O.S. em um único relatório no modelo oficial, incluindo cards concluídos com horas registradas na competência escolhida.</p>
    <div className="form-grid">
      <Label title="Mês de referência"><input type="month" min="1900-01" max="2099-12" value={month} onChange={(event) => setMonth(event.target.value)} /></Label>
      {financial && <label><input type="checkbox" checked={includeFinancial} onChange={(event) => setIncludeFinancial(event.target.checked)} /> Incluir faturamento no relatório</label>}
    </div>
    <div className="actions">
      <button type="button" className="primary" disabled={!month} onClick={exportReport}>Exportar relatório técnico e de atividades mensal</button>
    </div>
  </section>;
}

export function Reports({
  activeBoardId,
  query,
  financial,
  monthlyExport,
  orders = [],
  selectedOrderId = "",
  onOrderChange,
  run,
  onCompleteReport,
}: {
  activeBoardId: number;
  query: string;
  financial: boolean;
  monthlyExport: boolean;
  orders?: { id: number; code: string; name: string }[];
  selectedOrderId?: string;
  onOrderChange?: (orderId: string) => void;
  run: Run;
  onCompleteReport?: () => void;
}) {
  const [conditions, setConditions] = useState<ReportCondition[]>([]);
  const params = new URLSearchParams(query);
  if (conditions.length)
    params.set("field_filters", JSON.stringify(conditions));
  const reportQuery = params.toString();
  return (
    <>
      {monthlyExport && <MonthlyReportExports financial={financial} run={run} query={query} />}
      {onOrderChange && (
        <section className="panel">
          <div className="form-grid">
            <Label title="Filtro por O.S.">
              <select
                value={selectedOrderId}
                onChange={(event) => onOrderChange(event.target.value)}
              >
                <option value="">Todas as O.S.</option>
                {orders.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.code} · {order.name}
                  </option>
                ))}
              </select>
            </Label>
          </div>
        </section>
      )}
      <AgileReports key={activeBoardId} activeBoardId={activeBoardId} />
      <PlanningReports />
      {onCompleteReport && (
        <section className="panel">
          <h2>Relatório completo</h2>
          <p>
            Inclua todos os cards, profissionais, sprints e períodos disponíveis.
            Esta opção limpa os filtros de acompanhamento, de campos do card e
            da análise. A inclusão de custos continua sendo uma escolha na
            exportação.
          </p>
          <button type="button" onClick={onCompleteReport}>
            Relatório completo — limpar todos os filtros
          </button>
        </section>
      )}
      <ReportFilters
        sprintId={params.get("sprint_id")}
        onApply={setConditions}
      />
      <OperationalReports
        key={reportQuery}
        query={reportQuery}
        financialExport={financial}
        run={run}
      />
    </>
  );
}

const sprintCardGroups = {
  completed: "Concluídos",
  not_completed: "Não concluídos",
  added_during_sprint: "Adicionados durante a sprint",
  deleted: "Excluídos",
} as const;

type SprintCardGroup = keyof typeof sprintCardGroups;
type SprintCard = { task_id: number; activity_number?: number; title: string; status: string; estimated_hours: number };

type AgileReportData = {
  sprint: { id: number; name: string; starts: string; ends: string; state: string };
  filter: { jql: string };
  summary: { committed_cards: number; completed_cards: number; completion_percent: number; planned_hours: number; completed_planned_hours: number };
  issues: Record<Exclude<SprintCardGroup, "deleted">, SprintCard[]> & { deleted?: SprintCard[] };
  burndown: { date: string; remaining: number }[];
  effort_burndown: { date: string; remaining_hours: number; scope_hours: number }[];
  burnup: { date: string; completed: number }[];
  cumulative_flow: { date: string; [status: string]: number | string }[];
  cycle_times: { task_id: number; activity_number?: number; started_on: string; completed_on: string; cycle_number: number; days: number }[];
  cycle_window: { start_status: string; end_status: string };
  control_chart: { sample_count: number; average_days: number | null; p50_days: number | null; p85_days: number | null; p95_days: number | null; minimum_days: number | null; maximum_days: number | null };
  velocity: { sprint: string; planned_hours: number; completed_hours: number }[];
  forecast: {
    status: "ready" | "insufficient_history" | "zero_lower_velocity" | "no_remaining_work";
    history_sprints: number;
    remaining_planned_hours: number;
    median_completed_hours_per_sprint: number | null;
    p25_completed_hours_per_sprint: number | null;
    p75_completed_hours_per_sprint: number | null;
    expected_sprints: number | null;
    minimum_sprints: number | null;
    maximum_sprints: number | null;
    method: string;
  };
  definitions: Record<string, string>;
};

function AgileReports({ activeBoardId }: { activeBoardId: number }) {
  const sprints = useQuery({
    ...sprintListQuery(activeBoardId),
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const [selection, setSelection] = useState("");
  const [queryDraft, setQueryDraft] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [cardFilter, setCardFilter] = useState<SprintCardGroup | "all">("all");
  const cardGroups: SprintCardGroup[] = cardFilter === "all"
    ? ["completed", "not_completed", "added_during_sprint"]
    : [cardFilter];
  const [cycleStartStatus, setCycleStartStatus] = useState("production");
  const [cycleEndStatus, setCycleEndStatus] = useState("done");
  const available = sprints.data ?? [];
  const defaultSprint = available.find((row) => row.state === "active")
    ?? available.find((row) => row.state === "planned")
    ?? available[0];
  const selected = available.some((row) => String(row.id) === selection)
    ? selection
    : String(defaultSprint?.id ?? "");
  const boardColumns = useQuery({ queryKey: ["board-columns", "agile-report", activeBoardId], queryFn: () => api<{ key: string; title: string }[]>("/board/columns") });
  const report = useQuery({
    queryKey: ["agile-report", activeBoardId, selected, appliedQuery, cycleStartStatus, cycleEndStatus],
    enabled: Boolean(selected),
    queryFn: () => {
      const params = new URLSearchParams();
      if (appliedQuery) params.set("jql", appliedQuery);
      params.set("cycle_start_status", cycleStartStatus);
      params.set("cycle_end_status", cycleEndStatus);
      return api<AgileReportData>(`/reports/agile/${selected}?${params.toString()}`);
    },
  });
  const colors: Record<string, string> = { backlog: "#8b95a7", todo: "#4c76c8", production: "#7654bd", review: "#d18432", done: "#3a8d69" };
  const flowStatuses = report.data?.cumulative_flow[0]
    ? Object.keys(report.data.cumulative_flow[0]).filter((key) => key !== "date")
    : [];
  return <section className="panel agile-reports">
    <div className="section-title"><div><span className="eyebrow">ANÁLISES ÁGEIS</span><h2>Relatórios da sprint</h2><p className="muted">Burndown, fluxo cumulativo, ciclo e velocidade por horas planejadas.</p></div>
      <Label title="Sprint analisada"><select value={selected} onChange={(event) => setSelection(event.target.value)}><option value="">Selecione uma sprint</option>{available.map((row) => <option key={row.id} value={row.id}>{row.name} ({row.starts} → {row.ends})</option>)}</select></Label>
    </div>
    <form className="agile-report-filter" onSubmit={(event) => { event.preventDefault(); setAppliedQuery(queryDraft.trim()); }}>
      <Label title="Filtro avançado (JQL compatível)"><input value={queryDraft} onChange={(event) => setQueryDraft(event.target.value)} placeholder={'Ex.: priority >= 2 AND status != done'} aria-describedby="agile-jql-help" /></Label>
      <button type="submit">Aplicar filtro</button>
      {appliedQuery && <button type="button" className="secondary" onClick={() => { setQueryDraft(""); setAppliedQuery(""); }}>Limpar</button>}
      <small id="agile-jql-help" className="muted">O filtro afeta os cards da sprint e a velocidade histórica. Use a sintaxe de consulta avançada disponível no quadro.</small>
    </form>
    {sprints.isPending ? <Empty>Carregando sprints…</Empty> : sprints.isError ? <p role="alert" className="rejection">{sprints.error.message}</p> : !selected ? <Empty>Cadastre uma sprint para gerar os relatórios.</Empty> : report.isPending ? <Empty>Carregando análise…</Empty> : report.isError ? <p role="alert" className="rejection">{report.error.message}</p> : report.data && <>
      <p className="muted">{report.data.sprint.starts} — {report.data.sprint.ends} · As séries usam o histórico registrado e respeitam as tarefas vinculadas à sprint.</p>
      <div className="agile-summary-grid"><article><small>Cards comprometidos</small><strong>{report.data.summary.committed_cards}</strong></article><article><small>Cards concluídos</small><strong>{report.data.summary.completed_cards}</strong></article><article><small>Conclusão</small><strong>{report.data.summary.completion_percent}%</strong></article><article><small>Horas planejadas concluídas</small><strong>{report.data.summary.completed_planned_hours}h / {report.data.summary.planned_hours}h</strong></article></div>
      <div className="section-title">
        <div className="tabs" role="group" aria-label="Listas de cards da sprint">
          <button type="button" aria-pressed={cardFilter !== "deleted"} onClick={() => setCardFilter("all")}>Cards da sprint</button>
          <button type="button" aria-pressed={cardFilter === "deleted"} onClick={() => setCardFilter("deleted")}>Excluídos ({report.data.issues.deleted?.length ?? 0})</button>
        </div>
        <Label title="Filtrar cards da sprint">
          <select value={cardFilter} onChange={(event) => setCardFilter(event.target.value as typeof cardFilter)}>
            <option value="all">Todos os cards em acompanhamento</option>
            {(Object.keys(sprintCardGroups) as SprintCardGroup[]).map((key) => (
              <option key={key} value={key}>{sprintCardGroups[key]}</option>
            ))}
          </select>
        </Label>
      </div>
      <div className="agile-chart-grid agile-issue-groups">
        {cardGroups.map((key) => {
          const issues = report.data.issues[key] ?? [];
          return <article className="panel" key={key}>
            <div className="section-title"><h3>{sprintCardGroups[key]}</h3><span className="badge">{issues.length}</span></div>
            {issues.length ? <ul className="gadget-list">{issues.map((issue) => <li key={issue.task_id}><span><strong>{activityLabel(issue.activity_number)}</strong> · {issue.title}<small className="muted">{key === "deleted" ? "Etapa anterior · " : ""}{stages[issue.status] ?? issue.status} · {issue.estimated_hours}h planejadas</small></span></li>)}</ul> : <Empty>Nenhum card nesta lista.</Empty>}
          </article>;
        })}
      </div>
      <article className="panel agile-forecast" aria-label="Previsão de capacidade">
        <div className="section-title"><div><h3>Previsão por velocidade histórica</h3><p className="muted">Estimativa de sprints para concluir o trabalho planejado restante; não projeta uma data de entrega.</p></div><span className={`badge ${report.data.forecast.status === "ready" || report.data.forecast.status === "no_remaining_work" ? "done" : "review"}`}>{report.data.forecast.status === "no_remaining_work" ? "Sem trabalho restante" : report.data.forecast.status === "ready" ? "Histórico suficiente" : "Histórico insuficiente"}</span></div>
        {report.data.forecast.expected_sprints !== null ? <div className="agile-summary-grid"><article><small>Faixa provável</small><strong>{report.data.forecast.minimum_sprints}–{report.data.forecast.maximum_sprints} sprints</strong></article><article><small>Estimativa central</small><strong>{report.data.forecast.expected_sprints} sprints</strong></article><article><small>Trabalho planejado restante</small><strong>{report.data.forecast.remaining_planned_hours}h</strong></article><article><small>Velocidade mediana</small><strong>{report.data.forecast.median_completed_hours_per_sprint ?? 0}h / sprint</strong></article></div> : <p role="status" className="muted">{report.data.forecast.status === "zero_lower_velocity" ? "Não foi possível calcular um limite conservador porque a velocidade histórica inclui sprints sem horas concluídas." : `São necessárias pelo menos três sprints encerradas anteriores; há ${report.data.forecast.history_sprints}.`}</p>}
        <p className="muted">{report.data.forecast.method} A faixa usa os percentis 25 e 75; a estimativa central usa a mediana. Base: {report.data.forecast.history_sprints} sprint(s).</p>
      </article>
      <div className="agile-chart-grid">
        <article className="panel"><h3>Burndown de cards</h3><p className="muted">{report.data.definitions.burndown}</p>{report.data.burndown.length ? <ResponsiveContainer width="100%" height={240}><LineChart data={report.data.burndown}><XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={24} /><YAxis allowDecimals={false} /><Tooltip /><Line type="monotone" dataKey="remaining" name="Pendentes" stroke="#2459bd" strokeWidth={3} dot={false} /></LineChart></ResponsiveContainer> : <Empty>Sem dias registrados nesta sprint.</Empty>}</article>
        <article className="panel"><h3>Burndown de esforço e escopo</h3><p className="muted">{report.data.definitions.effort_burndown}</p>{report.data.effort_burndown.length ? <ResponsiveContainer width="100%" height={240}><LineChart data={report.data.effort_burndown}><XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={24} /><YAxis /><Tooltip formatter={(value) => [`${value}h`, "Horas"]} /><Line type="monotone" dataKey="remaining_hours" name="Horas restantes" stroke="#2459bd" strokeWidth={3} dot={false} /><Line type="monotone" dataKey="scope_hours" name="Escopo estimado" stroke="#d18432" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer> : <Empty>Sem dias registrados nesta sprint.</Empty>}</article>
        <article className="panel"><h3>Burnup de cards</h3><p className="muted">{report.data.definitions.burnup}</p>{report.data.burnup.length ? <ResponsiveContainer width="100%" height={240}><LineChart data={report.data.burnup}><XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={24} /><YAxis allowDecimals={false} /><Tooltip /><Line type="monotone" dataKey="completed" name="Concluídos" stroke="#367d68" strokeWidth={3} dot={false} /></LineChart></ResponsiveContainer> : <Empty>Sem dias registrados nesta sprint.</Empty>}</article>
        <article className="panel"><h3>Fluxo cumulativo</h3><p className="muted">Contagem diária por coluna, reconstruída das transições auditadas.</p>{report.data.cumulative_flow.length ? <ResponsiveContainer width="100%" height={240}><LineChart data={report.data.cumulative_flow}><XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={24} /><YAxis allowDecimals={false} /><Tooltip />{flowStatuses.map((key, index) => <Line key={key} type="monotone" dataKey={key} name={stages[key] ?? key} stroke={colors[key] ?? dashboardColors[index % dashboardColors.length]} dot={false} />)}</LineChart></ResponsiveContainer> : <Empty>Sem histórico para mostrar.</Empty>}</article>
        <article className="panel"><h3>Velocidade recente</h3><p className="muted">{report.data.definitions.velocity}</p>{report.data.velocity.length ? <ResponsiveContainer width="100%" height={230}><BarChart data={report.data.velocity}><XAxis dataKey="sprint" tick={{ fontSize: 10 }} /><YAxis /><Tooltip /><Bar dataKey="planned_hours" name="Planejado (h)" fill="#9aa5b5" /><Bar dataKey="completed_hours" name="Concluído (h)" fill="#367d68" /></BarChart></ResponsiveContainer> : <Empty>Encerre sprints para formar histórico de velocidade.</Empty>}</article>
        <article className="panel"><h3>Tempo de ciclo</h3><p className="muted">{report.data.definitions.cycle_time}</p>{report.data.cycle_times.length ? <ul className="gadget-list">{report.data.cycle_times.map((item) => <li key={`${item.task_id}-${item.cycle_number}`}><span>{activityLabel(item.activity_number)}<small className="muted">Ciclo {item.cycle_number} · {item.started_on} → {item.completed_on}</small></span><strong>{item.days} dias</strong></li>)}</ul> : <Empty>Nenhum ciclo atende às etapas selecionadas.</Empty>}</article>
        <article className="panel"><div className="section-title"><div><h3>Control chart</h3><p className="muted">{report.data.definitions.control_chart}</p></div></div>
          <div className="form-grid"><Label title="Início do ciclo"><select value={cycleStartStatus} onChange={(event) => setCycleStartStatus(event.target.value)}>{(boardColumns.data ?? []).filter((column) => column.key !== cycleEndStatus).map((column) => <option key={column.key} value={column.key}>{column.title}</option>)}</select></Label><Label title="Fim do ciclo"><select value={cycleEndStatus} onChange={(event) => setCycleEndStatus(event.target.value)}>{(boardColumns.data ?? []).filter((column) => column.key !== cycleStartStatus).map((column) => <option key={column.key} value={column.key}>{column.title}</option>)}</select></Label></div>
          {report.data.cycle_times.length ? <>
          <div className="agile-summary-grid"><article><small>Média</small><strong>{report.data.control_chart.average_days} dias</strong></article><article><small>Mediana · P50</small><strong>{report.data.control_chart.p50_days} dias</strong></article><article><small>P85</small><strong>{report.data.control_chart.p85_days} dias</strong></article><article><small>P95</small><strong>{report.data.control_chart.p95_days} dias</strong></article></div>
          <ResponsiveContainer width="100%" height={260}><ScatterChart margin={{ top: 18, right: 20, bottom: 8, left: 0 }}><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" dataKey="cycle_number" name="Conclusão" domain={[1, Math.max(1, report.data.control_chart.sample_count)]} tickFormatter={(value) => report.data.cycle_times[Number(value) - 1]?.completed_on.slice(5) ?? ""} tick={{ fontSize: 10 }} label={{ value: "Conclusões em ordem temporal", position: "insideBottom", offset: -2, fontSize: 10 }} /><YAxis type="number" dataKey="days" name="Ciclo" unit=" d" /><Tooltip formatter={(value) => [`${value} dias`, "Tempo de ciclo"]} labelFormatter={(value) => { const point = report.data?.cycle_times[Number(value) - 1]; return point ? `${activityLabel(point.activity_number)} · ${point.completed_on}` : "Ciclo"; }} /><ReferenceLine y={report.data.control_chart.p50_days ?? undefined} stroke="#2459bd" strokeDasharray="5 4" label="P50" /><ReferenceLine y={report.data.control_chart.p85_days ?? undefined} stroke="#d18432" strokeDasharray="5 4" label="P85" /><ReferenceLine y={report.data.control_chart.p95_days ?? undefined} stroke="#b44848" strokeDasharray="5 4" label="P95" /><Scatter name="Ciclos" data={report.data.cycle_times} fill="#7654bd" /></ScatterChart></ResponsiveContainer>
          <small className="muted">{report.data.control_chart.sample_count} ciclos · faixa observada: {report.data.control_chart.minimum_days}–{report.data.control_chart.maximum_days} dias.</small>
        </> : <Empty>Sem ciclos concluídos entre as etapas selecionadas.</Empty>}</article>
      </div>
    </>}
  </section>;
}

type PlanningReportData = {
  container: { kind: string; id: number; name: string; starts?: string | null; due?: string | null; released_at?: string | null };
  summary: { cards: number; completed: number; completion_percent: number; estimated_hours: number };
  by_status: { status: string; cards: number }[];
  tasks: { id: number; activity_number?: number; parent_activity_number?: number; title: string; work_type: string; parent_id: number | null; status: string; priority: number; due: string | null; estimated_minutes: number; components: string[] }[];
  definition: string;
};
type ReleaseChoice = { id: number; name: string; starts: string | null; due: string | null; released_at: string | null };

function PlanningReports() {
  const [kind, setKind] = useState<"release" | "epic">("release");
  const [identity, setIdentity] = useState("");
  const [queryDraft, setQueryDraft] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const releases = useQuery({ queryKey: ["planning-report-releases"], queryFn: () => api<ReleaseChoice[]>("/releases") });
  const epics = useQuery({ queryKey: ["planning-report-epics"], queryFn: () => api<Task[]>("/tasks?limit=200&jql=type%20%3D%20epic") });
  const choices = kind === "release" ? releases.data ?? [] : (epics.data ?? []).map((row) => ({ id: row.id, name: `${activityLabel(row.activity_number)} · ${row.title}` }));
  const selected = choices.some((row) => String(row.id) === identity) ? identity : String(choices[0]?.id ?? "");
  const report = useQuery({
    queryKey: ["planning-report", kind, selected, appliedQuery],
    enabled: Boolean(selected),
    queryFn: () => api<PlanningReportData>(`/reports/planning/${kind}/${selected}${appliedQuery ? `?jql=${encodeURIComponent(appliedQuery)}` : ""}`),
  });
  return <section className="panel planning-reports">
    <div className="section-title"><div><span className="eyebrow">ACOMPANHAMENTO DE ENTREGA</span><h2>Relatório de release ou épico</h2><p className="muted">Progresso atual, distribuição por status e estimativas, sem valores financeiros.</p></div>
      <div className="form-grid"><Label title="Agrupar por"><select value={kind} onChange={(event) => { setKind(event.target.value as "release" | "epic"); setIdentity(""); }}><option value="release">Release</option><option value="epic">Épico</option></select></Label><Label title={kind === "release" ? "Release" : "Épico"}><select value={selected} onChange={(event) => setIdentity(event.target.value)}><option value="">Selecione</option>{choices.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Label></div>
    </div>
    <form className="agile-report-filter" onSubmit={(event) => { event.preventDefault(); setAppliedQuery(queryDraft.trim()); }}>
      <Label title="Filtro avançado (JQL compatível)"><input value={queryDraft} onChange={(event) => setQueryDraft(event.target.value)} placeholder={'Ex.: priority >= 2 AND status != done'} aria-describedby="planning-jql-help" /></Label>
      <button type="submit">Aplicar filtro</button>
      {appliedQuery && <button type="button" className="secondary" onClick={() => { setQueryDraft(""); setAppliedQuery(""); }}>Limpar</button>}
      <small id="planning-jql-help" className="muted">Aplica a consulta aos cards e indicadores desta release ou épico.</small>
    </form>
    {!selected ? <Empty>{kind === "release" ? "Cadastre uma release e associe cards." : "Crie um épico e associe atividades filhas."}</Empty> : report.isPending ? <Empty>Carregando relatório…</Empty> : report.isError ? <p role="alert" className="rejection">{report.error.message}</p> : report.data && <>
      <p className="muted">{report.data.container.starts || ""}{report.data.container.due ? ` — ${report.data.container.due}` : ""}{report.data.container.released_at ? ` · Publicada em ${report.data.container.released_at}` : ""}</p>
      <div className="agile-summary-grid"><article><small>Cards associados</small><strong>{report.data.summary.cards}</strong></article><article><small>Concluídos</small><strong>{report.data.summary.completed}</strong></article><article><small>Progresso</small><strong>{report.data.summary.completion_percent}%</strong></article><article><small>Horas estimadas</small><strong>{report.data.summary.estimated_hours}h</strong></article></div>
      <p className="muted">{report.data.definition}</p>
      {report.data.by_status.length > 0 && <ResponsiveContainer width="100%" height={230}><BarChart data={report.data.by_status}><XAxis dataKey="status" tickFormatter={(value) => stages[value] ?? value} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="cards" name="Cards" fill="#2459bd" radius={[5,5,0,0]} /></BarChart></ResponsiveContainer>}
      <div className="table-wrap"><table><thead><tr><th>Card</th><th>Tipo</th><th>Card pai</th><th>Status</th><th>Prioridade</th><th>Prazo</th><th>Estimativa</th><th>Componentes</th></tr></thead><tbody>{report.data.tasks.map((task) => <tr key={task.id}><td>{activityLabel(task.activity_number)} · {task.title}</td><td>{task.work_type === "subtask" ? "Subtarefa" : task.work_type === "epic" ? "Épico" : "Tarefa"}</td><td>{task.parent_id ? activityLabel(task.parent_activity_number) : "—"}</td><td>{stages[task.status] ?? task.status}</td><td>{task.priority}</td><td>{task.due ?? "—"}</td><td>{(task.estimated_minutes / 60).toLocaleString("pt-BR")}h</td><td>{task.components.join(", ") || "—"}</td></tr>)}</tbody></table></div>
    </>}
  </section>;
}
