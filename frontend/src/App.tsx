import { lazy, Suspense, useEffect, useState, useRef, type ReactNode } from "react";
import { Link, Navigate, Routes, Route, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AppShell } from "./AppShell";
import { SprintfyLogo } from "./SprintfyLogo";
import { WorkCatalog, useWorkCatalog } from "./WorkCatalog";
import { useTheme } from "./useTheme";
import {
  Moon,
  Sun,
  ArrowRight,
  ShieldCheck,
  Layers3,
  CalendarRange,
  ClipboardCheck,
  X,
  CalendarDays,
} from "lucide-react";
import { HoursErrorDialog } from "./HoursErrorDialog";
import { api, setActiveBoardId, setCsrf } from "./api";
import { sprintListQuery } from "./sprintQueries";
import {
  stages,
  setTimezone,
  type Account,
  type Task,
  type Supplier,
  type PlanBoard,
} from "./types";
import { TaskList, Board, TaskDetail } from "./Tasks";
import { PlansView } from "./Plans";
import { Sprints, Suppliers, Professionals, Administration, BoardAdministration } from "./Management";
import { Planning } from "./Planning";
import { FilterSubscriptions } from "./FilterSubscriptions";
const Dashboard = lazy(() => import("./Analytics").then(({ Dashboard }) => ({ default: Dashboard })));
const Reports = lazy(() => import("./Analytics").then(({ Reports }) => ({ default: Reports })));

const analyticsFallback = <div role="status"><Empty>Carregando visualização…</Empty></div>;

export type Run = (action: () => Promise<unknown>) => Promise<void>;
type SavedFilter = { id: number; name: string; query: string; shared: boolean; shared_roles: string[]; shared_group_ids: number[]; owner_id: number; updated_at: string };
export function Label({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <label>
      <span>{title}</span>
      {children}
    </label>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
const loginSchema = z.object({
  username: z.string().min(1, "Informe o usuário."),
  password: z.string().min(1, "Informe a senha."),
});
export function Login({ onLogin }: { onLogin: (user: Account) => void }) {
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { isSubmitting, errors },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });
  const [dark, toggleTheme] = useTheme();
  return (
    <main className="login">
      <section className="login-form-panel">
        <button
          className="icon-button login-theme"
          onClick={toggleTheme}
          aria-label={dark ? "Ativar modo claro" : "Ativar modo escuro"}
        >
          {dark ? (
            <Sun aria-hidden="true" size={20} />
          ) : (
            <Moon aria-hidden="true" size={20} />
          )}
        </button>
        <header className="login-brand-header">
          <div className="login-identity">
            <img
              src={dark ? "/marca/sebrae-white.svg" : "/marca/sebrae-cor.svg"}
              alt="Sebrae"
              width="96"
              height="54"
            />
            <span className="login-brand-divider" aria-hidden="true" />
            <h1><SprintfyLogo width={168} /></h1>
          </div>
          <p className="login-description">Um espaço para organizar demandas e acompanhar as entregas dos fornecedores.</p>
        </header>
        <form
          onSubmit={handleSubmit(async (values) => {
            try {
              onLogin(await api<Account>("/auth/login", "POST", values));
            } catch (e) {
              setError((e as Error).message);
            }
          })}
        >
          <h2>Acesse seu espaço</h2>
          <p>Entre com suas credenciais individuais.</p>
          <Label title="Usuário">
            <input
              autoComplete="username"
              placeholder="Informe seu usuário"
              aria-invalid={!!errors.username}
              aria-describedby={errors.username ? "username-error" : undefined}
              {...register("username")}
            />
          </Label>
          {errors.username && (
            <small id="username-error" role="alert" className="error">
              {errors.username.message}
            </small>
          )}
          <Label title="Senha">
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Informe sua senha"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "password-error" : undefined}
              {...register("password")}
            />
          </Label>
          {errors.password && (
            <small id="password-error" role="alert" className="error">
              {errors.password.message}
            </small>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={isSubmitting}>
            {isSubmitting ? "Entrando…" : <>Entrar no <SprintfyLogo width={82} onColor /></>}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          <div className="login-security">
            <ShieldCheck size={18} aria-hidden="true" />
            <span>Seu acesso é individual e protegido por permissões.</span>
          </div>
        </form>
      </section>
      <section className="login-visual" aria-label="Sobre o sistema">
        <span className="eyebrow">Planejamento e acompanhamento</span>
        <h2>
          Mais clareza
          <br />
          em cada entrega.
        </h2>
        <p>
          Conecte o planejamento à execução e acompanhe o trabalho em um só
          lugar.
        </p>
        <div className="login-features">
          <div>
            <Layers3 size={24} aria-hidden="true" />
            <span>
              <strong>Demandas organizadas</strong>
              <small>Cards e fluxos de trabalho por atividade.</small>
            </span>
          </div>
          <div>
            <CalendarRange size={24} aria-hidden="true" />
            <span>
              <strong>Entregas acompanhadas</strong>
              <small>Backlog, sprints e quadro Kanban.</small>
            </span>
          </div>
          <div>
            <ClipboardCheck size={24} aria-hidden="true" />
            <span>
              <strong>Gestão com rastreabilidade</strong>
              <small>Horas, aprovações e relatórios da operação.</small>
            </span>
          </div>
        </div>
        <div className="login-visual-signature">
          <img
            src="/marca/sebrae-white.svg"
            alt="Sebrae"
            width="100"
            height="56"
          />
          <span>Ao lado de quem faz acontecer.</span>
        </div>
      </section>
    </main>
  );
}

export default function App() {
  const client = useQueryClient();
  const [account, setAccount] = useState<Account | null>(null);
  const [notice, setNotice] = useState("");
  const [hoursError, setHoursError] = useState("");
  const hoursErrorTrigger = useRef<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [reportReset, setReportReset] = useState(0);
  const [opened, setOpened] = useState<Task | null>(null);
  const [jqlDraft, setJqlDraft] = useState("");
  const [jqlApplied, setJqlApplied] = useState("");
  const [selectedSavedFilterId, setSelectedSavedFilterId] = useState("");
  const [savingFilter, setSavingFilter] = useState(false);
  const [savedFilterDraft, setSavedFilterDraft] = useState({ name: "", shared: false, shared_roles: [] as string[], shared_group_ids: [] as number[] });
  const [filters, setFilters] = useState({
    sprint_id: "",
    supplier_id: "",
    order_id: "",
    project_id: "",
    status: "",
    starts: "",
    ends: "",
  });
  const [dashboardScope, setDashboardScope] = useState<string>("all");
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isRegistryPage = /^\/(os|projetos|profissionais(?:\/tarifas)?|catalogo-de-servicos|planos|sprints)\/?$/i.test(pathname);
  const isPlanWorkspace = /^\/(planos\/|kanban)/i.test(pathname);
  const isReportsPage = /^\/relatorios\/?$/i.test(pathname);
  const isDashboardPage = pathname === "/";
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      try {
        let user: Account;
        try {
          user = await api<Account>("/auth/me");
        } catch {
          setActiveBoardId(null);
          user = await api<Account>("/auth/me");
        }
        setCsrf(user.csrf);
        setActiveBoardId(user.active_board_id ?? 1);
        setAccount(user);
        return user;
      } catch {
        return null;
      }
    },
    retry: false,
  });
  const boards = useQuery({
    queryKey: ["boards"],
    queryFn: () => api<PlanBoard[]>("/boards"),
    enabled: account !== null,
  });
  const run: Run = async (action) => {
    const trigger = document.activeElement as HTMLElement | null;
    setBusy(true);
    setNotice("");
    try {
      await action();
      await client.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== "session",
      });
      setNotice("Operação realizada.");
    } catch (error) {
      const message = (error as Error).message;
      if (/Preencha as horas (previstas|utilizadas)/i.test(message)) {
        hoursErrorTrigger.current = trigger;
        setHoursError(message);
      } else {
        setNotice(message);
      }
    } finally {
      setBusy(false);
    }
  };
  const can = (permission: string) =>
    account?.permissions.includes(permission) ?? false;

  const activeBoard = boards.data?.find((board) => board.id === account?.active_board_id);
  const canDeleteActiveBoard = activeBoard && activeBoard.id !== 1 &&
    (account?.role === "admin" || account?.role === "manager");
  const deleteActiveBoard = () => {
    if (!activeBoard || !window.confirm(`Excluir o quadro “${activeBoard.name}”? Seus dados serão preservados.`)) return;
    void run(async () => {
      await api(`/boards/${activeBoard.id}`, "DELETE");
      setActiveBoardId(null);
      window.location.reload();
    });
  };
  const selectSavedFilter = (identity: string) => {
    setSelectedSavedFilterId(identity);
    const selected = savedFilters.data?.find((item) => String(item.id) === identity);
    if (!selected) return;
    setJqlDraft(selected.query);
    setJqlApplied(selected.query);
    setSavedFilterDraft({
      name: selected.owner_id === account?.id ? selected.name : "",
      shared: selected.owner_id === account?.id && selected.shared,
      shared_roles: selected.owner_id === account?.id ? selected.shared_roles : [],
      shared_group_ids: selected.owner_id === account?.id ? selected.shared_group_ids : [],
    });
    setSavingFilter(false);
  };
  const saveCurrentFilter = () => run(async () => {
    const existing = savedFilters.data?.find(
      (item) => String(item.id) === selectedSavedFilterId && item.owner_id === account?.id,
    );
    const payload = {
      ...savedFilterDraft,
      name: savedFilterDraft.name.trim(),
      query: jqlDraft.trim(),
      shared_roles: savedFilterDraft.shared ? savedFilterDraft.shared_roles : [],
      shared_group_ids: savedFilterDraft.shared ? savedFilterDraft.shared_group_ids : [],
    };
    const result = await api<SavedFilter>(
      existing ? `/saved-filters/${existing.id}` : "/saved-filters",
      existing ? "PUT" : "POST",
      payload,
    );
    setJqlApplied(result.query);
    setJqlDraft(result.query);
    setSelectedSavedFilterId(String(result.id));
    setSavingFilter(false);
  });
  const deleteSelectedFilter = () => run(async () => {
    await api(`/saved-filters/${selectedSavedFilterId}`, "DELETE");
    setSelectedSavedFilterId("");
    setSavedFilterDraft({ name: "", shared: false, shared_roles: [], shared_group_ids: [] });
    setSavingFilter(false);
  });
  useQuery({
    queryKey: ["config"],
    queryFn: async () => {
      const config = await api<{ timezone: string }>("/config");
      setTimezone(config.timezone);
      return config;
    },
    enabled: !!account,
  });
  const suppliers = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api<Supplier[]>("/suppliers"),
    enabled: !!account,
  });
  const savedFilters = useQuery({
    queryKey: ["saved-filters"],
    queryFn: () => api<SavedFilter[]>("/saved-filters"),
    enabled: !!account,
  });
  const savedFilterGroups = useQuery({
    queryKey: ["saved-filter-groups"],
    queryFn: () => api<{ id: number; name: string }[]>("/directory/groups"),
    enabled: !!account?.permissions.includes("manage_planning"),
  });
  const sprints = useQuery({
    ...sprintListQuery(account?.active_board_id),
    enabled: !!account,
  });
  const catalog = useWorkCatalog(!!account && account.role !== "supplier");
  const params = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value),
  );
  if (jqlApplied.trim()) params.set("jql", jqlApplied.trim());
  if (session.isPending) return <Empty>Carregando sessão…</Empty>;
  if (!account)
    return (
      <Login
        onLogin={(user) => {
          setCsrf(user.csrf);
          setActiveBoardId(user.active_board_id ?? 1);
          setAccount(user);
          client.invalidateQueries();
          navigate("/");
        }}
      />
    );
  return (
    <>
      <AppShell
        account={account}
        busy={busy}
        onLogout={() =>
          run(async () => {
            await api("/auth/logout", "POST");
            setAccount(null);
            setActiveBoardId(null);
            setJqlDraft("");
            setJqlApplied("");
            setSelectedSavedFilterId("");
            setSavingFilter(false);
            setSavedFilterDraft({ name: "", shared: false, shared_roles: [], shared_group_ids: [] });
            client.clear();
          })
        }
      >
        <main id="conteudo" tabIndex={-1}>
          {!isRegistryPage && <div className="page-heading">
            <span className="date" style={{ marginInlineStart: "auto" }}>
              <CalendarDays size={16} aria-hidden="true" />
              {new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(
                new Date(),
              )}
            </span>
          </div>}
          {hoursError && (
            <HoursErrorDialog
              message={hoursError}
              returnFocus={hoursErrorTrigger.current}
              onDismiss={() => setHoursError("")}
            />
          )}
          {notice && (
            <div className="notice" role="status">
              {notice}
              <button aria-label="Fechar aviso" onClick={() => setNotice("")}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          )}
          {!isRegistryPage && !isPlanWorkspace && !isReportsPage && <>
          <div className="page-board-selection">
            {isDashboardPage ? (
              <Label title="O.S.s">
                <select
                  value={dashboardScope}
                  disabled={busy || boards.isPending}
                  onChange={(event) => setDashboardScope(event.target.value)}
                >
                  <option value="all">Todas as O.S.s</option>
                  {boards.data?.map((board) => {
                    const matchedOrder = board.order_code
                      ? catalog.data?.orders.find((order) => order.code.toLowerCase() === board.order_code?.toLowerCase())
                      : undefined;
                    const label = matchedOrder
                      ? `${matchedOrder.code} - ${matchedOrder.name}`
                      : board.name.replace(" · ", " - ");
                    return (
                      <option key={board.id} value={String(board.id)}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </Label>
            ) : (
              <Label title="Quadro ativo">
                <select
                  value={account.active_board_id}
                  disabled={busy || !boards.data || boards.data.length < 2}
                  onChange={(event) => {
                    setActiveBoardId(Number(event.target.value));
                    window.location.reload();
                  }}
                >
                  {boards.isError && !boards.data && <option value={account.active_board_id}>Quadro atual</option>}
                  {boards.isPending && <option value={account.active_board_id}>Carregando quadros…</option>}
                  {boards.data?.map((board) => <option key={board.id} value={board.id}>{board.name}</option>)}
                </select>
              </Label>
            )}
            {boards.isError && <button onClick={() => void boards.refetch()}>Recarregar quadros</button>}
          </div>
            <details key={pathname} className="page-filters">
            <summary>
              Filtros de acompanhamento
              {(Object.values(filters).some(Boolean) || (!isDashboardPage && jqlApplied)) && <span> · filtros aplicados</span>}
            </summary>
            <fieldset className="filters">
              <legend className="sr-only">Filtros de acompanhamento</legend>
            <Label title="Sprint">
              <select
                value={filters.sprint_id}
                onChange={(e) =>
                  setFilters({ ...filters, sprint_id: e.target.value })
                }
              >
                <option value="">Todas as sprints</option>
                {sprints.data?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Label>
            <Label title="Profissional">
              <select
                value={filters.supplier_id}
                onChange={(e) =>
                  setFilters({ ...filters, supplier_id: e.target.value })
                }
              >
                <option value="">Todos os profissionais</option>
                {suppliers.data?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Label>
            {account.role !== "supplier" && <>
            {!isDashboardPage && (
              <Label title="O.S. do recorte">
                <select value={filters.order_id} onChange={(event) => setFilters({ ...filters, order_id: event.target.value, project_id: "" })}>
                  <option value="">Todas as O.S.</option>
                  {catalog.data?.orders.map((order) => <option key={order.id} value={order.id}>{order.code} · {order.name}</option>)}
                </select>
              </Label>
            )}
            <Label title="Projeto do recorte">
              <select value={filters.project_id} onChange={(event) => setFilters({ ...filters, project_id: event.target.value })}>
                <option value="">Todos os projetos</option>
                {catalog.data?.projects.filter((project) => !filters.order_id || String(project.order_id) === filters.order_id).map((project) => (
                  <option key={project.id} value={project.id}>{project.name} · {catalog.data.orders.find((order) => order.id === project.order_id)?.code}</option>
                ))}
              </select>
            </Label>
            </>}
            <Label title="Status">
              <select
                value={filters.status}
                onChange={(e) =>
                  setFilters({ ...filters, status: e.target.value })
                }
              >
                <option value="">Todos os status</option>
                {Object.entries(stages).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </Label>
            <Label title="De">
              <input
                type="date"
                value={filters.starts}
                onChange={(e) =>
                  setFilters({ ...filters, starts: e.target.value })
                }
              />
            </Label>
            <Label title="Até">
              <input
                type="date"
                value={filters.ends}
                onChange={(e) =>
                  setFilters({ ...filters, ends: e.target.value })
                }
              />
            </Label>
            {!isDashboardPage && (
              <>
                <Label title="Filtro salvo reutilizável">
                  <select value={selectedSavedFilterId} onChange={(event) => selectSavedFilter(event.target.value)}>
                    <option value="">Selecionar filtro salvo…</option>
                    {savedFilters.data?.map((filter) => <option key={filter.id} value={filter.id}>{filter.name}{filter.owner_id !== account.id ? " · compartilhado" : ""}</option>)}
                  </select>
                </Label>
                <Label title="Consulta avançada dos cards">
                  <input
                    maxLength={1000}
                    value={jqlDraft}
                    onChange={(event) => setJqlDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        setJqlApplied(jqlDraft.trim());
                      }
                    }}
                    placeholder="Ex.: activity_number = 123"
                    aria-describedby="global-jql-help"
                  />
                </Label>
                <div className="actions">
                  <button type="button" className="primary" onClick={() => setJqlApplied(jqlDraft.trim())}>
                    Aplicar consulta
                  </button>
                  <button type="button" disabled={!jqlDraft.trim() || savedFilters.isPending} onClick={() => {
                    const selected = savedFilters.data?.find((item) => String(item.id) === selectedSavedFilterId && item.owner_id === account.id);
                    if (selected) setSavedFilterDraft({ name: selected.name, shared: selected.shared, shared_roles: selected.shared_roles, shared_group_ids: selected.shared_group_ids });
                    else setSavedFilterDraft({ name: "", shared: false, shared_roles: [], shared_group_ids: [] });
                    setSavingFilter((value) => !value);
                  }}>{savingFilter ? "Fechar salvamento" : "Salvar filtro…"}</button>
                  {selectedSavedFilterId && savedFilters.data?.some((item) => String(item.id) === selectedSavedFilterId && item.owner_id === account.id) && <button type="button" className="danger" onClick={deleteSelectedFilter}>Excluir filtro</button>}
                  {(jqlDraft || jqlApplied) && (
                    <button type="button" onClick={() => { setJqlDraft(""); setJqlApplied(""); setSelectedSavedFilterId(""); setSavingFilter(false); }}>
                      Limpar consulta
                    </button>
                  )}
                </div>
                {savingFilter && <div className="saved-filter-editor">
                  <Label title="Nome do filtro"><input autoFocus maxLength={100} value={savedFilterDraft.name} onChange={(event) => setSavedFilterDraft({ ...savedFilterDraft, name: event.target.value })} placeholder="Ex.: Itens atrasados da sprint" /></Label>
                  {can("manage_planning") && <div className="share-role-options">
                    <label><input type="checkbox" checked={savedFilterDraft.shared} onChange={(event) => setSavedFilterDraft({ ...savedFilterDraft, shared: event.target.checked, shared_roles: event.target.checked ? (savedFilterDraft.shared_roles.length ? savedFilterDraft.shared_roles : ["admin", "manager", "internal"]) : [], shared_group_ids: event.target.checked ? savedFilterDraft.shared_group_ids : [] })} /> Compartilhar filtro com equipe interna</label>
                    {savedFilterDraft.shared && <><span>Perfis:</span>{(["admin", "manager", "internal"] as const).map((role) => <label key={role}><input type="checkbox" checked={savedFilterDraft.shared_roles.includes(role)} onChange={(event) => setSavedFilterDraft({ ...savedFilterDraft, shared_roles: event.target.checked ? [...savedFilterDraft.shared_roles, role] : savedFilterDraft.shared_roles.filter((item) => item !== role) })} />{{ admin: "Administradores", manager: "Gestores", internal: "Equipe interna" }[role]}</label>)}{(savedFilterGroups.data ?? []).length > 0 && <><span>Grupos:</span>{savedFilterGroups.data?.map((group) => <label key={group.id}><input type="checkbox" checked={savedFilterDraft.shared_group_ids.includes(group.id)} onChange={(event) => setSavedFilterDraft({ ...savedFilterDraft, shared_group_ids: event.target.checked ? [...savedFilterDraft.shared_group_ids, group.id] : savedFilterDraft.shared_group_ids.filter((id) => id !== group.id) })} />{group.name}</label>)}</>}</>}
                  </div>}
                  <button type="button" className="primary" disabled={!savedFilterDraft.name.trim() || !jqlDraft.trim() || (savedFilterDraft.shared && !savedFilterDraft.shared_roles.length && !savedFilterDraft.shared_group_ids.length)} onClick={saveCurrentFilter}>{savedFilters.data?.some((item) => String(item.id) === selectedSavedFilterId && item.owner_id === account.id) ? "Atualizar filtro" : "Salvar filtro"}</button>
                  <small>Filtros compartilhados respeitam as permissões e o escopo dos cards de cada pessoa.</small>
                </div>}
                <small id="global-jql-help" className="muted">
                  Exemplos: <code>assignee = currentUser()</code> e <code>activity_number = 123</code>. Combina com os filtros acima e atualiza painel, quadro e relatórios.
                </small>
              </>
            )}
            </fieldset>
          </details>
          </>}
          <Routes>
            <Route path="/" element={
              <Suspense fallback={analyticsFallback}>
                {(() => {
                  const dashParams = new URLSearchParams();
                  for (const [key, value] of Object.entries(filters)) {
                    if (value && key !== "order_id") dashParams.set(key, value);
                  }
                  let scopeLabel = "Todas as O.S.s";
                  if (dashboardScope === "all") {
                    dashParams.set("all_boards", "true");
                  } else {
                    dashParams.set("board_id", dashboardScope);
                    const selectedBoard = boards.data?.find((b) => String(b.id) === dashboardScope);
                    if (selectedBoard) {
                      const matchedOrder = selectedBoard.order_code
                        ? catalog.data?.orders.find((order) => order.code.toLowerCase() === selectedBoard.order_code?.toLowerCase())
                        : undefined;
                      scopeLabel = matchedOrder
                        ? `${matchedOrder.code} - ${matchedOrder.name}`
                        : selectedBoard.name.replace(" · ", " - ");
                    }
                  }
                  return <Dashboard query={dashParams.toString()} scopeLabel={scopeLabel} />;
                })()}
              </Suspense>
            } />
            <Route
              path="/planos"
              element={
                <PlansView
                  account={account}
                  boards={boards.data ?? []}
                  isPending={boards.isPending}
                  isError={boards.isError}
                  errorMessage={boards.error?.message}
                  orders={catalog.data?.orders ?? []}
                  run={run}
                  onSelectBoard={(boardId) => {
                    setAccount((current) => (current ? { ...current, active_board_id: boardId } : current));
                    void client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "session" });
                  }}
                />
              }
            />
            <Route
              path="/planos/:boardId"
              element={
                <PlanBoardRoute
                  account={account}
                  boards={boards.data ?? []}
                  query={params.toString()}
                  suppliers={suppliers.data ?? []}
                  sprints={sprints.data ?? []}
                  onSelectBoard={(boardId) => {
                    setAccount((current) => (current ? { ...current, active_board_id: boardId } : current));
                  }}
                  onShareBoard={() => navigate("/planos")}
                  onDeleteBoard={canDeleteActiveBoard ? deleteActiveBoard : undefined}
                  run={run}
                  open={setOpened}
                />
              }
            />
            <Route
              path="/backlog"
              element={
                account.role === "supplier" ? (
                  <TaskList
                    query={params.toString()}
                    suppliers={suppliers.data ?? []}
                    canCreate={can("create_tasks")}
                    canDelete={false}
                    run={run}
                    open={setOpened}
                  />
                ) : (
                  <Navigate to="/planos" replace />
                )
              }
            />
            <Route
              path="/aprovacoes"
              element={
                <TaskList
                  query={new URLSearchParams({
                    ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
                    status: "review",
                    ...(jqlApplied ? { jql: jqlApplied } : {}),
                  }).toString()}
                  suppliers={suppliers.data ?? []}
                  canCreate={false}
                  run={run}
                  open={setOpened}
                />
              }
            />
            <Route
              path="/kanban"
              element={
                <PlanBoardRoute
                  account={account}
                  boards={boards.data ?? []}
                  query={params.toString()}
                  suppliers={suppliers.data ?? []}
                  sprints={sprints.data ?? []}
                  onSelectBoard={(boardId) => {
                    setAccount((current) => (current ? { ...current, active_board_id: boardId } : current));
                  }}
                  onShareBoard={() => navigate("/planos")}
                  onDeleteBoard={canDeleteActiveBoard ? deleteActiveBoard : undefined}
                  run={run}
                  open={setOpened}
                />
              }
            />
            <Route
              path="/sprints"
              element={
                <Sprints
                  rows={sprints.data ?? []}
                  canManage={can("manage_sprints")}
                  canCreateAndDelete={account.role === "admin" || account.role === "manager"}
                  canReopen={can("reopen_sprints")}
                  run={run}
                />
              }
            />
            <Route path="/planejamento" element={<Planning suppliers={suppliers.data ?? []} canPlan={account.role !== "supplier"} canCapacity={account.role !== "supplier"} canWorkflow={account.role !== "supplier"} canAutomation={account.role !== "supplier"} run={run} />} />
            <Route path="/filtros-salvos" element={<FilterSubscriptions run={run} />} />
            <Route
              path="/profissionais"
              element={account.role === "admin" ? <><Link to="/profissionais/tarifas">Tarifas de profissionais</Link><Professionals run={run} /></>
                : account.role === "supplier" ? <Empty>Acesso restrito a usuários internos.</Empty> : <Navigate to="/profissionais/tarifas" replace />}
            />
            <Route path="/os" element={account.role === "supplier" ? <Empty>Acesso restrito a usuários internos.</Empty> : <WorkCatalog key="orders" kind="orders" canManage={account.role === "admin"} />} />
            <Route path="/catalogo-de-servicos" element={account.role === "admin"
              ? <section className="service-catalog"><h1>Catálogo de serviços</h1><iframe title="Catálogo de serviços do Sebrae Ceará" src="/catalogo-de-servicos.html" sandbox="allow-scripts" /></section>
              : <Empty>Acesso restrito a administradores.</Empty>} />
            <Route path="/projetos" element={account.role === "supplier" ? <Empty>Acesso restrito a usuários internos.</Empty> : <WorkCatalog key="projects" kind="projects" canManage={account.role === "admin"} />} />
            <Route path="/fornecedores" element={<Navigate to="/profissionais/tarifas" replace />} />
            <Route
              path="/profissionais/tarifas"
              element={account.role === "supplier" ? <Empty>Acesso restrito a usuários internos.</Empty> : <>
                {account.role === "admin" && <Link to="/profissionais">Cadastro de profissionais</Link>}
                <Suppliers
                  rows={suppliers.data ?? []}
                  canManage={can("manage_suppliers")}
                  canRate={can("change_rates")}
                  financial={can("view_financial")}
                  run={run}
                />
              </>}
            />
            <Route
              path="/relatorios"
              element={
                account.role !== "supplier" ? (
                  <Suspense fallback={analyticsFallback}>
                    <Reports
                      activeBoardId={account.active_board_id}
                      monthlyExport={account.role === "admin" || account.role === "manager"}
                      key={`${filters.sprint_id}:${filters.order_id}:${reportReset}`}
                      query={params.toString()}
                      orders={catalog.data?.orders ?? []}
                      selectedOrderId={filters.order_id}
                      onOrderChange={(order_id) =>
                        setFilters((current) => ({ ...current, order_id, project_id: "" }))
                      }
                      onCompleteReport={
                        account.role === "admin"
                          ? () => {
                              setFilters({
                                sprint_id: "",
                                supplier_id: "",
                                order_id: "",
                                project_id: "",
                                status: "",
                                starts: "",
                                ends: "",
                              });
                              setJqlDraft("");
                              setJqlApplied("");
                              setReportReset((value) => value + 1);
                              setNotice(
                                "Relatório completo do quadro ativo, sem filtros de seleção.",
                              );
                            }
                          : undefined
                      }
                      financial={can("export_financial") && can("view_financial")}
                      run={run}
                    />
                  </Suspense>
                ) : (
                  <Empty>Acesso restrito a usuários internos.</Empty>
                )
              }
            />
            <Route
              path="/administracao"
              element={
                can("manage_users") ? (
                  <Administration run={run} activeBoardId={account.active_board_id} adminId={account.role === "admin" ? account.id : undefined} />
                ) : (
                  <Empty>Acesso restrito.</Empty>
                )
              }
            />
            <Route path="/quadros" element={account.role === "admin" || account.role === "manager" ? <BoardAdministration run={run} activeBoardId={account.active_board_id} currentUserId={account.id} currentUserRole={account.role} /> : <Empty>Acesso restrito a administradores e gestores.</Empty>} />
            <Route path="*" element={<Empty>Página não encontrada.</Empty>} />
          </Routes>
        </main>
      </AppShell>
      {opened && (
        <TaskDetail
          identity={opened.id}
          account={account}
          suppliers={suppliers.data ?? []}
          run={run}
          close={() => setOpened(null)}
        />
      )}
    </>
  );
}


function PlanBoardRoute({
  account,
  boards,
  query,
  suppliers,
  sprints,
  onSelectBoard,
  onShareBoard,
  onDeleteBoard,
  run,
  open,
}: {
  account: Account;
  boards: PlanBoard[];
  query: string;
  suppliers: Supplier[];
  sprints: import("./types").Sprint[];
  onSelectBoard: (boardId: number) => void;
  onShareBoard: () => void;
  onDeleteBoard?: () => void;
  run: Run;
  open: (task: Task) => void;
}) {
  const { boardId } = useParams();
  const parsedId = boardId ? Number(boardId) : account.active_board_id;
  useEffect(() => {
    if (parsedId && !Number.isNaN(parsedId) && parsedId !== account.active_board_id) {
      setActiveBoardId(parsedId);
      onSelectBoard(parsedId);
    }
  }, [parsedId, account.active_board_id, onSelectBoard]);
  const currentBoard = boards.find((board) => board.id === parsedId) ?? boards.find((board) => board.id === account.active_board_id);
  const canManageAnyBoard = account.role === "admin" || account.role === "manager";
  return (
    <Board
      query={query}
      suppliers={suppliers}
      sprints={sprints}
      account={account}
      run={run}
      boardName={currentBoard?.name ?? "Quadro Kanban"}
      onShareBoard={canManageAnyBoard ? onShareBoard : undefined}
      onDeleteBoard={onDeleteBoard}
      open={open}
    />
  );
}
