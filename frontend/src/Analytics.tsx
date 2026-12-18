import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, ClipboardList, Clock3, TriangleAlert } from "lucide-react";
import { Empty, Label, type Run } from "./App";
import { api, download } from "./api";
import { sprintListQuery } from "./sprintQueries";
import { formatDatePtBr } from "./taskQueries";
import { ReportFilters, type ReportCondition } from "./ReportFilters";
import { activityLabel, money, stages } from "./types";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  Legend,
} from "recharts";
import { OperationalReports } from "./OperationalReports";

const dashboardColors = ["#2459bd", "#3983c7", "#63a6db", "#0e7d62", "#df9d16", "#9b59b6", "#e16b55"];
void dashboardColors;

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
      <div className="page-intro">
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
          <p className="muted">Profissionais e horas exatas referentes à O.S. / quadro selecionado acima.</p>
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
  starts = "",
  ends = "",
  onPeriodChange,
  run,
}: {
  activeBoardId: number;
  query: string;
  financial: boolean;
  monthlyExport: boolean;
  orders?: { id: number; code: string; name: string }[];
  selectedOrderId?: string;
  onOrderChange?: (orderId: string) => void;
  starts?: string;
  ends?: string;
  onPeriodChange?: (starts: string, ends: string) => void;
  run: Run;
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
            {onPeriodChange && (
              <>
                <Label title="Período inicial">
                  <PeriodDateInput
                    ariaLabel="Período inicial"
                    value={starts}
                    onCommit={(nextStarts) => onPeriodChange(nextStarts, ends)}
                  />
                </Label>
                <Label title="Período final">
                  <PeriodDateInput
                    ariaLabel="Período final"
                    value={ends}
                    onCommit={(nextEnds) => onPeriodChange(starts, nextEnds)}
                  />
                </Label>
              </>
            )}
          </div>
          {onPeriodChange && (starts || ends) && (
            <div className="actions" style={{ marginTop: "0.75rem" }}>
              <button type="button" onClick={() => onPeriodChange("", "")}>
                Limpar período
              </button>
            </div>
          )}
        </section>
      )}
      <AgileReports
        key={`${activeBoardId}:${selectedOrderId}:${starts}:${ends}`}
        activeBoardId={activeBoardId}
        orderId={selectedOrderId}
        starts={starts}
        ends={ends}
      />
      <ReportFilters
        sprintId={params.get("sprint_id")}
        orderId={selectedOrderId}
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
type SprintCard = { task_id: number; activity_number?: number; title: string; status: string; estimated_hours: number; used_hours?: number };

type AgileReportData = {
  sprint: { id: number; name: string; starts: string; ends: string; state: string };
  filter: { jql: string };
  summary: { committed_cards: number; completed_cards: number; completion_percent: number; planned_hours: number; completed_planned_hours: number; used_hours?: number; completed_used_hours?: number };
  issues: Record<Exclude<SprintCardGroup, "deleted">, SprintCard[]> & { deleted?: SprintCard[] };
  by_status?: { key: string; label: string; count: number; hours: number }[];
  by_supplier?: { name: string; total: number; completed: number; open: number; hours: number; completed_hours: number }[];
  by_sprint?: { sprint_id: number; sprint: string; starts: string; ends: string; total: number; completed: number; open: number; planned_hours: number; completed_hours: number }[];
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

const AGILE_STATUS_COLORS: Record<string, string> = {
  backlog: "#64748b",
  backlog_sprint: "#8b5cf6",
  todo: "#2563eb",
  in_progress: "#d97706",
  doing: "#d97706",
  review: "#0ea5e9",
  approval: "#f59e0b",
  production: "#06b6d4",
  done: "#16a34a",
};
const AGILE_FALLBACK_COLORS = ["#1e40af", "#16a34a", "#d97706", "#7c3aed", "#0284c7", "#dc2626", "#475569"];

function PeriodDateInput({
  ariaLabel,
  value,
  onCommit,
}: {
  ariaLabel: string;
  value: string;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      if (value) onCommit("");
      return;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) && Number(trimmed.slice(0, 4)) >= 1900 && trimmed !== value) {
      onCommit(trimmed);
    }
  };
  return (
    <input
      type="date"
      aria-label={ariaLabel}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
      }}
    />
  );
}

function AgileReports({
  activeBoardId,
  orderId,
  starts,
  ends,
}: {
  activeBoardId: number;
  orderId?: string;
  starts?: string;
  ends?: string;
}) {
  const sprints = useQuery({
    ...sprintListQuery(activeBoardId),
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const [selection, setSelection] = useState("all");
  const [cardFilter, setCardFilter] = useState<SprintCardGroup | "all">("all");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const cardGroups: SprintCardGroup[] = cardFilter === "all"
    ? ["completed", "not_completed", "added_during_sprint"]
    : [cardFilter];
  const available = sprints.data ?? [];
  const selected = available.length === 0
    ? ""
    : selection === "all" || available.some((row) => String(row.id) === selection)
    ? selection
    : "all";
  const report = useQuery({
    queryKey: ["agile-report", activeBoardId, orderId ?? "", starts ?? "", ends ?? "", selected],
    enabled: Boolean(selected),
    queryFn: () => {
      const params = new URLSearchParams();
      if (orderId) params.set("order_id", orderId);
      if (starts) params.set("starts", starts);
      if (ends) params.set("ends", ends);
      const endpoint = selected === "all" ? "/reports/agile/all" : `/reports/agile/${selected}`;
      return api<AgileReportData>(`${endpoint}?${params.toString()}`);
    },
  });
  return <section className="panel agile-reports">
    <div className="section-title"><div><span className="eyebrow">ANÁLISES ÁGEIS</span><h2>Relatórios da sprint</h2><p className="muted">Cards e horas referentes à O.S. e ao período filtrados no topo.</p></div>
      <Label title="Sprint analisada"><select value={selected} onChange={(event) => setSelection(event.target.value)}><option value="all">Todas as sprints</option>{available.map((row) => <option key={row.id} value={row.id}>{row.name} ({formatDatePtBr(row.starts)} → {formatDatePtBr(row.ends)})</option>)}</select></Label>
    </div>
    {sprints.isPending ? <Empty>Carregando sprints…</Empty> : sprints.isError ? <p role="alert" className="rejection">{sprints.error.message}</p> : !selected ? <Empty>Cadastre uma sprint para gerar os relatórios.</Empty> : report.isPending ? <Empty>Carregando análise…</Empty> : report.isError ? <p role="alert" className="rejection">{report.error.message}</p> : report.data && <>
      <p className="muted">{report.data.sprint.name}{report.data.sprint.starts ? ` (${formatDatePtBr(report.data.sprint.starts)} — ${formatDatePtBr(report.data.sprint.ends)})` : ""} · Dados filtrados pela O.S. e período selecionados.</p>
      <div className="agile-summary-grid"><article><small>Cards comprometidos</small><strong>{report.data.summary.committed_cards}</strong></article><article><small>Cards concluídos</small><strong>{report.data.summary.completed_cards}</strong></article><article><small>Conclusão</small><strong>{report.data.summary.completion_percent}%</strong></article><article><small>Horas utilizadas</small><strong>{report.data.summary.used_hours ?? 0}h</strong></article></div>
      {((report.data.by_status?.length ?? 0) > 0 || (report.data.by_supplier?.length ?? 0) > 0 || (report.data.by_sprint?.length ?? 0) > 0) && (
        <div className="agile-visual-grid">
          <article className="panel">
            <div className="section-title"><h3>Distribuição por etapa</h3><span className="badge">{report.data.summary.committed_cards}</span></div>
            {report.data.by_status?.length ? (
              <div className="agile-donut-wrap">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={report.data.by_status}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {report.data.by_status.map((entry, idx) => (
                        <Cell
                          key={entry.key}
                          fill={AGILE_STATUS_COLORS[entry.key] ?? AGILE_FALLBACK_COLORS[idx % AGILE_FALLBACK_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: "hsl(var(--card))",
                        color: "hsl(var(--foreground))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <ul className="agile-donut-legend">
                  {report.data.by_status.map((entry, idx) => (
                    <li key={entry.key}>
                      <span
                        className="agile-legend-dot"
                        style={{ background: AGILE_STATUS_COLORS[entry.key] ?? AGILE_FALLBACK_COLORS[idx % AGILE_FALLBACK_COLORS.length] }}
                      />
                      <span>{entry.label}</span>
                      <strong>{entry.count} ({entry.hours}h)</strong>
                    </li>
                  ))}
                </ul>
              </div>
            ) : <Empty>Sem dados por etapa.</Empty>}
          </article>
          <article className="panel">
            <div className="section-title"><h3>Entregas por profissional</h3><span className="badge">{report.data.by_supplier?.length ?? 0}</span></div>
            {report.data.by_supplier?.length ? (
              <ResponsiveContainer width="100%" height={Math.max(220, Math.min(360, report.data.by_supplier.length * 42))}>
                <BarChart data={report.data.by_supplier.slice(0, 8)} layout="vertical" margin={{ left: 12, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      color: "hsl(var(--foreground))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                  />
                  <Legend />
                  <Bar dataKey="completed" name="Concluídos" stackId="sup" fill="#16a34a" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="open" name="Em aberto" stackId="sup" fill="#2563eb" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <Empty>Sem dados por profissional.</Empty>}
          </article>
          {(report.data.by_sprint?.length ?? 0) > 0 && (
            <article className="panel agile-chart-wide">
              <div className="section-title"><h3>Comparativo por sprint</h3><span className="badge">{report.data.by_sprint?.length ?? 0} sprints</span></div>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={report.data.by_sprint} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="sprint" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      color: "hsl(var(--foreground))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                  />
                  <Legend />
                  <Bar dataKey="completed" name="Concluídos" fill="#16a34a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="open" name="Em aberto" fill="#64748b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </article>
          )}
        </div>
      )}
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
      {(() => {
        const data = report.data;
        if (!data) return null;
        const groupKeys: SprintCardGroup[] = [
          "completed",
          "not_completed",
          "added_during_sprint",
          ...(((data.issues.deleted?.length ?? 0) > 0 || cardFilter === "deleted")
            ? (["deleted"] as SprintCardGroup[])
            : []),
        ];
        const issueGroupChartData = groupKeys.map((key) => {
          const list = data.issues[key] ?? [];
          return {
            key,
            label: sprintCardGroups[key],
            cards: list.length,
            hours: Number(list.reduce((sum, item) => sum + (item.used_hours ?? 0), 0).toFixed(2)),
          };
        });
        const cardMap = new Map<number, SprintCard>();
        for (const key of cardGroups) {
          for (const issue of data.issues[key] ?? []) {
            if (!cardMap.has(issue.task_id)) cardMap.set(issue.task_id, issue);
          }
        }
        const filteredCardHoursData = Array.from(cardMap.values())
          .filter((issue) => (issue.used_hours ?? 0) > 0)
          .sort((a, b) => (b.used_hours ?? 0) - (a.used_hours ?? 0) || a.task_id - b.task_id)
          .slice(0, 10)
          .map((issue) => ({
            task_id: issue.task_id,
            label: `${activityLabel(issue.activity_number)} · ${issue.title.length > 26 ? `${issue.title.slice(0, 26)}…` : issue.title}`,
            hours: issue.used_hours ?? 0,
            status: issue.status,
          }));
        if (!issueGroupChartData.some((g) => g.cards > 0)) return null;
        return (
          <div className="agile-visual-grid">
            <article className="panel">
              <div className="section-title">
                <h3>Cards e horas utilizadas por situação</h3>
                <span className="badge">{issueGroupChartData.reduce((s, g) => s + g.cards, 0)} cards</span>
              </div>
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={issueGroupChartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      color: "hsl(var(--foreground))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                  />
                  <Legend />
                  <Bar dataKey="cards" name="Cards" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="hours" name="Horas utilizadas (h)" fill="#16a34a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </article>
            <article className="panel">
              <div className="section-title">
                <h3>Horas utilizadas por card</h3>
                <span className="badge">{filteredCardHoursData.length}</span>
              </div>
              {filteredCardHoursData.length > 0 ? (
                <ResponsiveContainer width="100%" height={Math.max(230, Math.min(360, filteredCardHoursData.length * 36))}>
                  <BarChart data={filteredCardHoursData} layout="vertical" margin={{ left: 12, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis type="number" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={165}
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "hsl(var(--card))",
                        color: "hsl(var(--foreground))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                      }}
                    />
                    <Bar dataKey="hours" name="Horas utilizadas (h)" radius={[0, 4, 4, 0]}>
                      {filteredCardHoursData.map((entry) => (
                        <Cell key={entry.task_id} fill={entry.status === "done" ? "#16a34a" : "#2563eb"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty>Nenhum card com horas utilizadas neste recorte.</Empty>
              )}
            </article>
          </div>
        );
      })()}
      <div className="agile-chart-grid agile-issue-groups">
        {cardGroups.map((key) => {
          const issues = report.data.issues[key] ?? [];
          const isExpanded = Boolean(expandedGroups[key]);
          const groupHours = Number(issues.reduce((sum, item) => sum + (item.used_hours ?? 0), 0).toFixed(2));
          return <article className="panel agile-issue-group-card" key={key}>
            <div className="section-title">
              <h3>{sprintCardGroups[key]}</h3>
              <div className="agile-issue-group-actions">
                <span className="badge">{issues.length}</span>
                {issues.length > 0 && (
                  <button
                    type="button"
                    className="agile-collapse-btn"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }))}
                  >
                    {isExpanded ? "Recolher" : "Ver completo"}
                  </button>
                )}
              </div>
            </div>
            {issues.length === 0 ? (
              <Empty>Nenhum card nesta lista.</Empty>
            ) : !isExpanded ? (
              <button
                type="button"
                className="agile-collapsed-preview"
                onClick={() => setExpandedGroups((prev) => ({ ...prev, [key]: true }))}
              >
                <span>{issues.length} card(s) · {groupHours}h utilizadas</span>
                <strong>Clique para abrir lista completa</strong>
              </button>
            ) : (
              <>
                <ul className="gadget-list">
                  {issues.map((issue) => (
                    <li key={issue.task_id}>
                      <span>
                        <strong>{activityLabel(issue.activity_number)}</strong> · {issue.title}
                        <small className="muted">
                          {key === "deleted" ? "Etapa anterior · " : ""}
                          {stages[issue.status] ?? issue.status} · {issue.used_hours ?? 0}h utilizadas
                        </small>
                      </span>
                    </li>
                  ))}
                </ul>
                {issues.length > 5 && (
                  <div style={{ marginTop: "10px" }}>
                    <button
                      type="button"
                      className="agile-collapse-btn"
                      onClick={() => setExpandedGroups((prev) => ({ ...prev, [key]: false }))}
                    >
                      Recolher lista
                    </button>
                  </div>
                )}
              </>
            )}
          </article>;
        })}
      </div>
    </>}
  </section>;
}


