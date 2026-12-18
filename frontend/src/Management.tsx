import "./professional-form.css";
import "./board-dialog.css";
import { FormDialog } from "./FormDialog";
import { ManagerOrderPicker } from "./ManagerOrderPicker";
import { ROLE_LABELS as roleLabels, permissionLabel } from "./accessLabels";
import { confirmAction } from "./confirmAction";
import { X } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDatePtBr } from "./taskQueries";
import { formatTimestamp } from "./types";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, setActiveBoardId } from "./api";
import {
  money,
  decimalToUnits,
  type Supplier,
  type Sprint,
} from "./types";
import { Label, Empty, type Run } from "./App";
import { useWorkCatalog } from "./WorkCatalog";
export function Sprints({
  rows,
  canManage,
  canCreateAndDelete,
  run,
}: {
  rows: Sprint[];
  canManage: boolean;
  canCreateAndDelete: boolean;
  canReopen?: boolean;
  run: Run;
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Sprint | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const sprintDialog = useRef<HTMLDialogElement>(null);
  const sprintTrigger = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    if (!creating) return;
    const element = sprintDialog.current!;
    const previous = sprintTrigger.current;
    const previousOverflow = document.body.style.overflow;
    element.showModal();
    element.querySelector<HTMLInputElement>('input[name="name"]')?.focus({ preventScroll: true });
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = previousOverflow;
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, [creating]);
  const closeForm = () => {
    if (saving) return;
    setCreating(false);
    setEditing(null);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const raw = Object.fromEntries(new FormData(event.currentTarget));
    const data = {
      name: String(raw.name ?? "").trim(),
      starts: String(raw.starts ?? ""),
      ends: String(raw.ends ?? ""),
      objective: "",
      color: String(raw.color ?? "#005EB8"),
    };
    setSaving(true);
    setSaveError("");
    void run(async () => {
      try {
        await api(
          "/sprints" +
            (editing
              ? `/${editing.id}?expected_version=${editing.version}`
              : ""),
          editing ? "PUT" : "POST",
          data,
        );
        setCreating(false);
        setEditing(null);
      } catch (error) {
        setSaveError(
          error instanceof Error
            ? error.message
            : "Não foi possível salvar a sprint. Tente novamente.",
        );
        throw error;
      }
    }).finally(() => setSaving(false));
  };
  return (
    <section className="panel">
      <div className="page-intro">
        <div>
          <p className="muted">
            Cadastre sprints com nome, data de início e data de término. Elas
            servem como indicativo nos cards, filtros e relatórios.
          </p>
        </div>
        {canCreateAndDelete && (
          <button
            className="primary"
            onClick={(event) => {
              sprintTrigger.current = event.currentTarget;
              setEditing(null);
              setSaveError("");
              setCreating(true);
            }}
          >
            + Nova sprint
          </button>
        )}
      </div>
      {creating && (
        <dialog
          ref={sprintDialog}
          className="profile-dialog sprint-dialog"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          onCancel={(event) => {
            if (event.target !== event.currentTarget) return;
            event.preventDefault();
            closeForm();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Tab") return;
            const controls = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
              ),
            ).filter((el) => el.getClientRects().length > 0);
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
        >
          <form key={editing?.id ?? "new"} aria-busy={saving} onSubmit={submit}>
            <div className="profile-dialog-heading">
              <h2 id={titleId}>{editing ? "Editar sprint" : "Nova sprint"}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Fechar formulário da sprint"
                disabled={saving}
                onClick={closeForm}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <p id={descriptionId} className="muted sprint-dialog-description">
              Defina o nome, o período e a cor usada no calendário e nas tags
              dos cards.
            </p>
            <fieldset className="sprint-dialog-fields" disabled={saving}>
              <Label title="Nome da sprint">
                <input
                  name="name"
                  defaultValue={editing?.name}
                  placeholder="Ex.: Sprint 12"
                  autoFocus
                  required
                />
              </Label>
              <Label title="Cor da sprint">
                <input
                  type="color"
                  name="color"
                  defaultValue={editing?.color ?? "#005EB8"}
                />
              </Label>
              <div className="form-grid">
                <Label title="Data de início">
                  <input
                    type="date"
                    name="starts"
                    defaultValue={editing?.starts}
                    required
                  />
                </Label>
                <Label title="Data de término">
                  <input
                    type="date"
                    name="ends"
                    defaultValue={editing?.ends}
                    required
                  />
                </Label>
              </div>
            </fieldset>
            {saveError && (
              <p className="sprint-dialog-error" role="alert">
                {saveError}
              </p>
            )}
            <div className="profile-dialog-actions">
              <button className="primary" disabled={saving}>
                {saving
                  ? "Salvando…"
                  : editing
                    ? "Salvar sprint"
                    : "Criar sprint"}
              </button>
              <button type="button" disabled={saving} onClick={closeForm}>
                Cancelar
              </button>
            </div>
          </form>
        </dialog>
      )}
      {rows.map((row) => (
        <article className="sprint-row" key={row.id}>
          <div>
            <h3>
              <span
                aria-hidden="true"
                style={{
                  display: "inline-block",
                  width: 12,
                  height: 12,
                  marginRight: 6,
                  borderRadius: "50%",
                  backgroundColor: row.color ?? "#005EB8",
                }}
              />
              {row.name}
            </h3>
            <small>
              {formatDatePtBr(row.starts)} → {formatDatePtBr(row.ends)}
            </small>
          </div>
          <div className="actions">
            {canManage && (
              <button
                onClick={(event) => {
                  sprintTrigger.current = event.currentTarget;
                  setEditing(row);
                  setSaveError("");
                  setCreating(true);
                }}
              >
                Editar sprint
              </button>
            )}
            {canCreateAndDelete && (
              <button
                className="danger"
                aria-label={`Excluir sprint ${row.name}`}
                onClick={async () => {
                  if (
                    await confirmAction(
                      `Excluir a sprint “${row.name}”? Os cards permanecem no quadro.`,
                    )
                  ) {
                    void run(async () => {
                      await api(
                        `/sprints/${row.id}?expected_version=${row.version}`,
                        "DELETE",
                      );
                      if (editing?.id === row.id) {
                        setEditing(null);
                        setCreating(false);
                      }
                    });
                  }
                }}
              >
                Excluir sprint
              </button>
            )}
          </div>
        </article>
      ))}
      {!rows.length && <Empty>Nenhuma sprint cadastrada.</Empty>}
    </section>
  );
}
export function Suppliers({
  rows,
  canManage,
  canRate,
  financial,
  run,
}: {
  rows: Supplier[];
  canManage: boolean;
  canRate: boolean;
  financial: boolean;
  run: Run;
}) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [creating, setCreating] = useState(false);
  const [history, setHistory] = useState<number | null>(null);
  const rates = useQuery({
    queryKey: ["rates", history],
    queryFn: () => api<any[]>(`/suppliers/${history}/rates`),
    enabled: history !== null && financial,
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    run(async () => {
      const payload = {
        name: data.get("name"),
        function: data.get("function"),
        user_id:
          editing?.user_id ??
          (data.get("user_id") ? Number(data.get("user_id")) : null),
        active: editing?.active ?? canRate,
        ...(!editing
          ? {
              initial_rate_cents: data.get("rate")
                ? decimalToUnits(String(data.get("rate")), 100)
                : null,
            }
          : {}),
      };
      const supplier = await api<Supplier>(
        "/suppliers" + (editing ? "/" + editing.id : ""),
        editing ? "PUT" : "POST",
        payload,
      );
      if (editing && data.get("rate"))
        await api(`/suppliers/${supplier.id}/rates`, "POST", {
          cents: decimalToUnits(String(data.get("rate")), 100),
          reason: String(data.get("reason") ?? ""),
        });
      setCreating(false);
      setEditing(null);
    });
  };
  return (
    <section className="panel">
      <div className="page-intro">
        {canManage && (
          <button
            className="primary"
            onClick={() => {
              setCreating(!creating);
              setEditing(null);
            }}
          >
            + Cadastrar profissional
          </button>
        )}
      </div>
      <Label title="Pesquisar profissional">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Nome ou função"
        />
      </Label>
      {(creating || editing) && (
        <form
          key={editing?.id ?? "new"}
          className="inline-form"
          onSubmit={submit}
        >
          <div className="form-grid">
            <Label title="Nome">
              <input name="name" defaultValue={editing?.name} required />
            </Label>
            <Label title="Função">
              <input
                name="function"
                defaultValue={editing?.function}
                required
              />
            </Label>
            {!editing && (
              <Label title="ID da conta de profissional (opcional)">
                <input type="number" name="user_id" />
              </Label>
            )}
            {canRate && (
              <Label title="Nova tarifa por hora (R$)">
                <input inputMode="decimal" name="rate" required={!editing} />
              </Label>
            )}
          </div>
          {canRate && (
            <Label title="Motivo do reajuste">
              <input name="reason" />
            </Label>
          )}
          <div className="actions">
            <button className="primary">Salvar profissional</button>
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setEditing(null);
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Profissional</th>
              <th>Função</th>
              <th>Situação</th>
              {financial && <th>Valor / hora</th>}
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {rows
              .filter((row) =>
                (row.name + " " + row.function)
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.name}</strong>
                    <small>FOR-{row.id}</small>
                  </td>
                  <td>{row.function}</td>
                  <td>
                    <span className="badge">
                      {row.active ? "Ativo" : "Inativo"}
                    </span>
                  </td>
                  {financial && (
                    <td>
                      {row.rate_cents ? money(row.rate_cents) : "Sem tarifa"}
                    </td>
                  )}
                  <td>
                    <div className="actions">
                      {canManage && (
                        <>
                          <button
                            onClick={() => {
                              setEditing(row);
                              setCreating(false);
                            }}
                          >
                            Editar
                          </button>
                          <button
                            onClick={() =>
                              run(() =>
                                api("/suppliers/" + row.id, "PUT", {
                                  name: row.name,
                                  function: row.function,
                                  user_id: row.user_id,
                                  active: !row.active,
                                }),
                              )
                            }
                          >
                            {row.active ? "Desativar" : "Ativar"}
                          </button>
                        </>
                      )}
                      {financial && (
                        <button
                          onClick={() =>
                            setHistory(history === row.id ? null : row.id)
                          }
                        >
                          Tarifas
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {history && (
        <section className="inline-form">
          <h3>Histórico de tarifas · FOR-{history}</h3>
          {rates.data?.map((row) => (
            <p key={row.id}>
              {money(row.cents)}/h · {formatTimestamp(row.created_at)} ·{" "}
              {row.reason}
            </p>
          ))}
        </section>
      )}
    </section>
  );
}
function ProfessionalAccessFields({ professionals, linked }: { professionals: Professional[]; linked?: Professional }) {
  const eligible = (linked ? [linked] : professionals.filter((person) => !person.user_id)).filter((person) => person.active && person.order_codes?.length);
  return <>
    <Label title="Cadastro profissional">
      <select name="professional_id" required defaultValue={linked && eligible.some((person) => person.id === linked.id) ? linked.id : ""}>
        <option value="">Selecione um profissional ativo</option>
        {eligible.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
    </Label>
    <p className="muted">O acesso aos quadros é definido automaticamente pelas O.S. vinculadas ao profissional.</p>
    {eligible.length === 0 && <p className="muted">Cadastre ou ative o profissional e vincule uma O.S. em <Link to="/profissionais">Profissionais</Link>.</p>}
  </>;
}

const accountProfileDescriptions = {
  supplier: "Acessa os quadros das O.S. vinculadas ao seu cadastro e registra horas nas próprias atividades.",
  manager: "Administra os quadros, tarefas e sprints da equipe terceirizada. Não aprova nem rejeita horas.",
  admin: "Perfil do Sebrae: administra usuários e configurações e é o único que pode aprovar ou rejeitar horas.",
};

export function Administration({ run, adminId }: { run: Run; adminId?: number; activeBoardId: number }) {
  const users = useQuery({
    queryKey: ["users"],
    queryFn: () => api<any[]>("/users"),
  });
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: () => api<string[]>("/permissions"),
  });
  const [role, setRole] = useState<keyof typeof accountProfileDescriptions>("supplier");
  const orderCatalog = useWorkCatalog(adminId !== undefined);
  const [managerOrderIds, setManagerOrderIds] = useState<number[]>([]);
  const professionals = useQuery({ queryKey: ["professionals"], queryFn: () => api<Professional[]>("/professionals"), enabled: adminId !== undefined });
  const boards = useQuery({ queryKey: ["boards"], queryFn: () => api<ManagedBoard[]>("/boards"), enabled: adminId !== undefined });
  const activeBoards = (boards.data ?? []).filter((board) => board.active);
  const [accessUser, setAccessUser] = useState<ManagedUser | null>(null);
  const accessDialog = useRef<HTMLDialogElement>(null);
  const [accessError, setAccessError] = useState("");
  const [accessSaving, setAccessSaving] = useState(false);
  useEffect(() => {
    const element = accessDialog.current;
    if (!element || !accessUser) return;
    const previous = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    if (!element.open) element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      if (element.open) element.close();
      document.body.style.overflow = prevOverflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [accessUser]);
  const linkedProfessional = (userId: number) => professionals.data?.find((person) => person.user_id === userId);
  const usesAlphanumericPassword = role === "supplier" || role === "manager";
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<any>(null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    run(async () => {
      if (editing) await api(`/users/${editing.id}/manager-access`, "PUT", { grants: selected, order_ids: managerOrderIds });
      else
        await api("/users", "POST", {
          username: values.username,
          password: values.password,
          role,
          ...(role === "manager" && { order_ids: managerOrderIds }),
          ...(role === "supplier" && { professional_id: Number(values.professional_id) }),
        });
      setEditing(null);
      setSelected([]);
      setManagerOrderIds([]);
    });
  };
  return (
    <section className="panel">
      <p>
        A conta recebe as permissões padrão do perfil escolhido.
      </p>
      <form className="inline-form" onSubmit={submit}>
        <h3>
          {editing
            ? "Acessos de " + editing.username
            : "Criar conta individual"}
        </h3>
        {!editing && (
          <div className="form-grid">
            <Label title="Usuário">
              <input
                name="username"
                minLength={3}
                required
                autoComplete="off"
              />
            </Label>
            <Label title={usesAlphanumericPassword ? "Senha inicial (mínimo 8 caracteres, letras e números)" : "Senha inicial (mínimo 8 caracteres)"}>
              <input
                type="password"
                name="password"
                minLength={8}
                maxLength={256}
                pattern={usesAlphanumericPassword ? "(?=.*[A-Za-z])(?=.*[0-9])[A-Za-z0-9]+" : undefined}
                required
                autoComplete="new-password"
              />
            </Label>
            <Label title="Perfil">
              <select
                value={role}
                aria-describedby="account-profile-description"
                onChange={(event) => setRole(event.target.value as typeof role)}
              >
                {Object.keys(accountProfileDescriptions).map((value) => (
                  <option key={value} value={value}>{roleLabels[value]}</option>
                ))}
              </select>
              <span id="account-profile-description" className="muted">{accountProfileDescriptions[role]}</span>
            </Label>
          </div>
        )}
        {!editing && role === "supplier" && adminId !== undefined && professionals.data &&
          <ProfessionalAccessFields professionals={professionals.data} />}
        {((!editing && role === "manager") || editing?.role === "manager") && <ManagerOrderPicker
          orders={orderCatalog.data?.orders ?? []}
          selected={managerOrderIds}
          onChange={setManagerOrderIds}
          loading={orderCatalog.isPending}
          failed={orderCatalog.isError}
          onRetry={() => void orderCatalog.refetch()}
        />}
        {editing && (
          <fieldset>
            <legend>Permissões explícitas</legend>
            <div className="permissions">
              {permissions.data?.filter((permission) => permission !== "approve_hours").map((permission) => (
                <Label key={permission} title={permissionLabel(permission)}>
                  <input
                    type="checkbox"
                    checked={selected.includes(permission)}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selected, permission]
                          : selected.filter((value) => value !== permission),
                      )
                    }
                  />
                </Label>
              ))}
            </div>
          </fieldset>
        )}
        <button className="primary" disabled={adminId === undefined || ((!editing && role === "manager" || editing?.role === "manager") && (orderCatalog.isPending || orderCatalog.isError)) || (!editing && (role === "manager" && !managerOrderIds.length || role === "supplier" && !professionals.data))}>
          {editing ? "Salvar acessos" : "Criar usuário"}
        </button>
        {editing && (
          <button type="button" onClick={() => { setEditing(null); setSelected([]); setManagerOrderIds([]); }}>
            Cancelar
          </button>
        )}
      </form>
      {accessUser && <dialog ref={accessDialog} className="profile-dialog access-dialog" aria-modal="true" aria-busy={accessSaving} aria-labelledby="professional-access-title"
        onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); if (!accessSaving) setAccessUser(null); }}>
        <form key={accessUser.id} onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          setAccessError("");
          setAccessSaving(true);
          void run(async () => {
            try {
              await api(`/users/${accessUser.id}/professional-access`, "PUT", {
                professional_id: Number(values.get("professional_id")),
              });
              setAccessUser(null);
            } catch (error) {
              setAccessError(error instanceof Error ? error.message : "Falha ao liberar acesso.");
              throw error;
            } finally {
              setAccessSaving(false);
            }
          });
        }}>
          <h3 id="professional-access-title">Vincular acesso de {accessUser.username}</h3>
          {professionals.data
            ? <ProfessionalAccessFields professionals={professionals.data} linked={linkedProfessional(accessUser.id)} />
            : professionals.isError
              ? <p role="alert">Falha ao carregar os cadastros profissionais. <button type="button" onClick={() => { void professionals.refetch(); }}>Tentar novamente</button></p>
              : <p role="status">Carregando profissionais…</p>}
          {accessError && <p className="rejection" role="alert">{accessError}</p>}
          <div className="actions">
            <button type="button" disabled={accessSaving} onClick={() => setAccessUser(null)}>Cancelar</button>
            <button className="primary" type="submit" disabled={accessSaving || !professionals.data}>{accessSaving ? "Liberando…" : "Liberar acesso"}</button>
          </div>
        </form>
      </dialog>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Conta</th>
              <th>Perfil</th>
              <th>Concessões</th>
              <th>Ação</th>
            </tr>
          </thead>
          <tbody>
            {users.isPending && (
              <tr><td colSpan={4}><small className="muted" role="status">Carregando contas…</small></td></tr>
            )}
            {users.isError && (
              <tr><td colSpan={4}><p className="rejection" role="alert">Não foi possível carregar as contas.</p></td></tr>
            )}
            {users.data?.map((user) => (
              <tr key={user.id}>
                <td>
                  #{user.id} {user.username}
                </td>
                <td>
                  {roleLabels[user.role] ?? user.role}
                  {user.role === "manager" && <div className="muted">{(orderCatalog.data?.orders ?? []).filter((order) => (user.order_ids ?? []).includes(order.id)).map((order) => order.code).join(", ") || "Sem O.S. atribuída"}</div>}
                  {user.role === "supplier" && professionals.data && boards.data && <div className="muted">
                    {linkedProfessional(user.id)?.active
                      ? activeBoards.some((board) => board.members.some((member) => member.id === user.id)) ? "Acesso liberado" : "Sem quadro ativo"
                      : "Sem profissional ativo vinculado"}
                  </div>}
                </td>
                <td>
                  {user.grants.filter((permission: string) => user.role === "admin" || permission !== "approve_hours").map(permissionLabel).join(", ") || "Nenhuma concessão adicional"}
                </td>
                <td>
                  {adminId !== undefined && user.role !== "supplier" && user.role !== "admin" && (
                    <button
                      onClick={() => {
                        setEditing(user);
                        setSelected(user.grants.filter((permission: string) => permission !== "approve_hours"));
                        setManagerOrderIds(user.order_ids ?? (orderCatalog.data?.orders ?? []).filter((order) => activeBoards.some((board) => board.order_code === order.code && board.members.some((member) => member.id === user.id))).map((order) => order.id));
                      }}
                    >
                      Configurar acesso
                    </button>
                  )}
                  {adminId !== undefined && user.role === "supplier" &&
                    <button type="button" onClick={() => { setAccessError(""); setAccessUser(user); }}>Vincular acesso</button>}
                  {adminId !== undefined && adminId !== user.id && <button type="button" onClick={async () => {
                    if (await confirmAction(`Restaurar o usuário e a senha iniciais de ${user.username}? As sessões dessa conta serão encerradas.`)) {
                      run(() => api(`/users/${user.id}/reset-access`, "POST"));
                    }
                  }}>Restaurar acesso inicial</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type ManagedBoard = {
  id: number;
  name: string;
  description: string;
  order_code?: string | null;
  active: boolean;
  members: { id: number; username: string; role: string; active: boolean; professional_name?: string | null }[];
  order_professionals?: { id: number; name: string; function: string; user_id: number | null }[];
};
type EligibleBoardMember = { id: number; username: string; role: string; active: boolean; professional_name?: string | null };
type EligibleBoardProfessional = { id: number; name: string; function: string; user_id: number | null; order_codes: string[] };
type ManagedUser = { id: number; username: string; role: string; active: boolean };
type Professional = {
  id: number;
  name: string;
  email: string | null;
  function: string;
  seniority: string | null;
  max_hours: number | null;
  order_codes: string[];
  rate_cents: number | null;
  active: boolean;
  user_id: number | null;
};

const ARP_RATES: Record<string, Record<string, number>> = {
  "Ciência de Dados": { "Júnior": 85.02, Pleno: 117.03, "Sênior": 139.40, Especialista: 171.49 },
  "Engenharia de Dados": { "Júnior": 72.82, Pleno: 114.71, "Sênior": 165.31, Especialista: 180.97 },
  "Arquitetura de Dados": { Pleno: 132.22, "Sênior": 164.72, Especialista: 173.39 },
  "Business Intelligence": { "Júnior": 72.56, Pleno: 92.97, "Sênior": 142.82 },
  "Soluções de Dados": { "Júnior": 77.00, Pleno: 98.73, "Sênior": 121.78, Especialista: 142.05 },
  "Estatística e Matemática": { "Júnior": 69.95, Pleno: 97.70, "Sênior": 126.26, Especialista: 159.30 },
  "UX Design": { "Júnior": 54.47, Pleno: 75.00, "Sênior": 96.75 },
};

export function Professionals({ run }: { run: Run }) {
  const catalogue = useQuery({ queryKey: ["professionals"], queryFn: () => api<Professional[]>("/professionals") });
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<ManagedUser[]>("/users") });
  const workCatalog = useWorkCatalog();
  const orders = workCatalog.data?.orders ?? [];
  const [editing, setEditing] = useState<Professional | "new" | null>(null);
  const current = typeof editing === "object" ? editing : null;
  const [selectedOrders, setSelectedOrders] = useState<string[]>([]);
  const [roleValue, setRoleValue] = useState("");
  const [seniorityValue, setSeniorityValue] = useState("");
  const [rateValue, setRateValue] = useState("");
  const [maxHoursValue, setMaxHoursValue] = useState("");

  const startEditing = (target: Professional | "new") => {
    setEditing(target);
    if (target === "new") {
      setSelectedOrders([]);
      setRoleValue("");
      setSeniorityValue("");
      setRateValue("");
      setMaxHoursValue("160");
    } else {
      setSelectedOrders(target.order_codes ?? []);
      setRoleValue(target.function ?? "");
      setSeniorityValue(target.seniority ?? "");
      setRateValue(target.rate_cents == null ? "" : (target.rate_cents / 100).toFixed(2));
      setMaxHoursValue(target.max_hours == null ? "" : String(target.max_hours));
    }
  };

  const applyArpRate = (nextRole: string, nextSeniority: string) => {
    const suggested = ARP_RATES[nextRole]?.[nextSeniority];
    if (suggested != null) setRateValue(suggested.toFixed(2));
  };

  const toggleOrder = (code: string) => {
    setSelectedOrders((list) =>
      list.includes(code) ? list.filter((item) => item !== code) : [...list, code],
    );
  };

  const availableAccounts = (users.data ?? []).filter((user) =>
    user.active && user.role === "supplier" && !catalogue.data?.some((person) => person.user_id === user.id)
  );
  const [profSaving, setProfSaving] = useState(false);
  const [profError, setProfError] = useState("");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (profSaving) return;
    const form = new FormData(event.currentTarget);
    const parsedMaxHours = maxHoursValue.trim() ? Number(maxHoursValue) : null;
    setProfSaving(true);
    setProfError("");
    void run(
      async () => {
        await api(current ? `/professionals/${current.id}` : "/professionals", current ? "PUT" : "POST", {
          name: form.get("name"),
          email: form.get("email"),
          function: roleValue.trim(),
          seniority: seniorityValue.trim(),
          max_hours: parsedMaxHours && Number.isInteger(parsedMaxHours) ? parsedMaxHours : null,
          order_codes: selectedOrders,
          rate_cents: decimalToUnits(rateValue, 100),
          active: form.get("active") === "true",
          user_id: current?.user_id ?? (form.get("user_id") ? Number(form.get("user_id")) : null),
        });
        setEditing(null);
      },
      { rethrow: true },
    )
      .catch((error) => {
        setProfError(error instanceof Error ? error.message : "Não foi possível salvar o profissional.");
      })
      .finally(() => setProfSaving(false));
  };

  return <section className="panel">
    <div className="page-intro">
      <div>
        <p className="muted">Cadastre cargo, senioridade, máximo de horas, valor-hora e as O.S. em que cada profissional atua.</p>
      </div>
      <button className="primary" onClick={() => { setProfError(""); startEditing("new"); }}>Novo profissional</button>
    </div>
    {editing && (
      <FormDialog
        title={current ? `Editar profissional · ${current.name}` : "Cadastrar profissional"}
        description="Informe os dados contratuais, valor-hora e O.S. atendidas pelo profissional."
        busy={profSaving}
        wide
        onDismiss={() => { setProfError(""); setEditing(null); }}
      >
        <form key={current?.id ?? "new"} className="card-editor professional-form" onSubmit={submit} aria-busy={profSaving}>
          <div className="form-dialog-fields-scroll">
              <div className="professional-form-fields">
                <Label title="Nome"><input name="name" defaultValue={current?.name} maxLength={160} required autoFocus /></Label>
                <Label title="E-mail"><input name="email" type="email" defaultValue={current?.email ?? ""} maxLength={254} required /></Label>
                <div className="professional-form-role-row">
                <Label title="Cargo">
                  <input
                    name="function"
                    list="arp-cargos"
                    value={roleValue}
                    onChange={(event) => {
                      setRoleValue(event.target.value);
                      applyArpRate(event.target.value, seniorityValue);
                    }}
                    maxLength={160}
                    required
                  />
                  <datalist id="arp-cargos">
                    {Object.keys(ARP_RATES).map((cargo) => <option key={cargo} value={cargo} />)}
                  </datalist>
                </Label>
                <Label title="Senioridade">
                  <input
                    name="seniority"
                    list="arp-senioridades"
                    value={seniorityValue}
                    onChange={(event) => {
                      setSeniorityValue(event.target.value);
                      applyArpRate(roleValue, event.target.value);
                    }}
                    maxLength={80}
                    required
                  />
                  <datalist id="arp-senioridades">
                    {["Júnior", "Pleno", "Sênior", "Especialista"].map((level) => <option key={level} value={level} />)}
                  </datalist>
                </Label>
                </div>
                <div className="professional-form-capacity-row">
                <Label title="Máximo de horas (h/mês)">
                  <input
                    name="max_hours"
                    type="number"
                    min="1"
                    max="744"
                    step="1"
                    placeholder="Ex.: 160"
                    value={maxHoursValue}
                    onChange={(event) => setMaxHoursValue(event.target.value)}
                  />
                </Label>
                <Label title="Valor por hora (R$)">
                  <input
                    name="rate"
                    type="number"
                    min="0.01"
                    max="1000000"
                    step="0.01"
                    required
                    value={rateValue}
                    onChange={(event) => setRateValue(event.target.value)}
                  />
                </Label>
                <Label title="Status"><select name="active" defaultValue={String(current?.active ?? true)}>
                  <option value="true">Ativo</option><option value="false">Inativo</option>
                </select></Label>
                </div>
                {!current?.user_id && <Label title="Conta de profissional (opcional)"><select name="user_id">
                  <option value="">Sem conta vinculada</option>
                  {availableAccounts.map((user) => <option key={user.id} value={user.id}>{user.username}</option>)}
                </select></Label>}
              </div>
              <div className="os-chip-picker">
                <span className="os-chip-label">O.S. em que atua (selecione uma ou mais)</span>
                <div className="os-chip-list">
                  {orders.map((order) => {
                    const active = selectedOrders.includes(order.code);
                    return (
                      <button
                        key={order.id}
                        type="button"
                        className={"os-chip" + (active ? " active" : "")}
                        aria-pressed={active}
                        title={`${order.code} · ${order.name}`}
                        onClick={() => toggleOrder(order.code)}
                      >
                        {order.code} · {order.name}
                      </button>
                    );
                  })}
                </div>
              </div>
          </div>
          {profError && <p className="rejection" role="alert">{profError}</p>}
          <div className="profile-dialog-actions">
            <button type="button" disabled={profSaving} onClick={() => { setProfError(""); setEditing(null); }}>Cancelar</button>
            <button className="primary" disabled={profSaving}>{profSaving ? "Salvando…" : "Salvar profissional"}</button>
          </div>
        </form>
      </FormDialog>
    )}
    {catalogue.isPending ? <Empty>Carregando profissionais…</Empty> : catalogue.isError ? <Empty>{catalogue.error.message}</Empty> :
      catalogue.data.length === 0 ? <Empty>Nenhum profissional cadastrado.</Empty> :
      <div className="table-wrap">
        <table>
          <caption className="sr-only">Cadastro de profissionais</caption>
          <thead><tr><th>Nome</th><th>Cargo</th><th>Senioridade</th><th>Máx. horas</th><th>Valor/h</th><th>O.S.</th><th>Status</th><th>Ações</th></tr></thead>
          <tbody>{catalogue.data.map((person) => <tr key={person.id}>
            <td><strong>{person.name}</strong><small className="muted" style={{ display: "block" }}>{person.email ?? "—"}</small></td>
            <td>{person.function}</td>
            <td>{person.seniority ?? "—"}</td>
            <td>{person.max_hours != null ? `${person.max_hours}h` : "—"}</td>
            <td>{person.rate_cents == null ? "Sem tarifa" : `${money(person.rate_cents)}/h`}</td>
            <td>
              <div className="os-chip-badges">
                {(person.order_codes ?? []).length ? person.order_codes.map((code) => <span key={code} className="plans-os-tag">{code}</span>) : <span className="muted">—</span>}
              </div>
            </td>
            <td><span className={person.active ? "badge done" : "badge"}>{person.active ? "Ativo" : "Inativo"}</span></td>
            <td><div className="actions">
              <button aria-label={`Editar profissional ${person.name}`} onClick={() => startEditing(person)}>Editar</button>
              <button className={person.active ? "danger" : undefined} onClick={async () => {
                if (person.active && !await confirmAction(`Inativar “${person.name}” e suspender o acesso da conta vinculada?`)) return;
                void run(async () => {
                  await api(`/professionals/${person.id}/status`, "PATCH", { active: !person.active });
                  if (current?.id === person.id) setEditing(null);
                });
              }}>{person.active ? "Inativar" : "Ativar"}</button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

export function BoardAdministration({
  run,
  activeBoardId,
  currentUserId,
  currentUserRole,
}: {
  run: Run;
  activeBoardId: number;
  currentUserId?: number;
  currentUserRole?: string;
}) {
  const catalog = useWorkCatalog();
  const boards = useQuery({ queryKey: ["boards"], queryFn: () => api<ManagedBoard[]>("/boards") });
  const membersQuery = useQuery({
    queryKey: ["board-eligible-members"],
    queryFn: () => api<EligibleBoardMember[]>("/boards/eligible-members"),
  });
  const profsQuery = useQuery({
    queryKey: ["board-eligible-professionals"],
    queryFn: () => api<EligibleBoardProfessional[]>("/boards/eligible-professionals"),
  });
  const eligibleUsers = membersQuery.data ?? [];
  const eligibleProfs = profsQuery.data ?? [];
  const memberNameById = new Map(
    eligibleUsers.map((item) => [item.id, item.professional_name ? `${item.professional_name} (${item.username})` : item.username]),
  );
  const [editing, setEditing] = useState<ManagedBoard | null>(null);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [selectedProfs, setSelectedProfs] = useState<number[]>([]);
  const [orderCode, setOrderCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [expandedBoards, setExpandedBoards] = useState<Record<number, boolean>>({});
  const closeForm = () => {
    if (saving) return;
    setEditing(null); setCreating(false); setSelected([]); setSelectedProfs([]); setSaveError("");
  };
  const startCreate = () => { setSaveError(""); setOrderCode(""); setEditing(null); setSelected([]); setSelectedProfs([]); setCreating(true); };
  const startEdit = (board: ManagedBoard) => {
    setSaveError("");
    setEditing(board);
    setOrderCode(board.order_code ?? "");
    setSelected(board.members.filter((member) => eligibleUsers.some((user) => user.id === member.id)).map((member) => member.id));
    setSelectedProfs((board.order_professionals ?? []).map((prof) => prof.id));
    setCreating(false);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (!orderCode) {
      setSaveError("Selecione a O.S. vinculada para que o quadro possa receber tarefas.");
      return;
    }
    const values = new FormData(event.currentTarget);
    setSaving(true);
    setSaveError("");
    void run(async () => {
      try {
        await api(editing ? `/boards/${editing.id}` : "/boards", editing ? "PUT" : "POST", {
          name: String(values.get("name") ?? "").trim(),
          description: String(values.get("description") ?? "").trim(),
          order_code: orderCode,
          user_ids: selected,
          ...(editing?.order_code ? { professional_ids: selectedProfs } : {}),
        });
        setEditing(null); setCreating(false); setSelected([]); setSelectedProfs([]);
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "Não foi possível salvar o quadro. Tente novamente.");
        throw error;
      }
    }).finally(() => setSaving(false));
  };
  const removeMemberAccess = async (board: ManagedBoard, member: { id: number; username: string; professional_name?: string | null }) => {
    const label = member.professional_name ?? memberNameById.get(member.id) ?? member.username;
    if (!await confirmAction(`Remover o acesso de ${label} ao quadro “${board.name}”? O cadastro do profissional será mantido.`)) return;
    void run(async () => {
      await api(`/boards/${board.id}/members/${member.id}`, "DELETE");
      if (editing?.id === board.id) {
        setSelected((current) => current.filter((id) => id !== member.id));
      }
    });
  };
  const removeProfessionalAccess = async (board: ManagedBoard, prof: { id: number; name: string; user_id: number | null }) => {
    if (!await confirmAction(`Remover o acesso de ${prof.name} ao quadro “${board.name}”? O cadastro do profissional será mantido.`)) return;
    void run(async () => {
      await api(`/boards/${board.id}/professionals/${prof.id}`, "DELETE");
      if (editing?.id === board.id) {
        setSelectedProfs((current) => current.filter((id) => id !== prof.id));
        if (prof.user_id) {
          setSelected((current) => current.filter((id) => id !== prof.user_id));
        }
      }
    });
  };
  const removeBoard = async (board: ManagedBoard) => {
    if (!await confirmAction(`Excluir o quadro “${board.name}”? Ele sairá da lista de quadros ativos e seus dados serão preservados.`)) return;
    void run(async () => {
      await api(`/boards/${board.id}`, "DELETE");
      if (activeBoardId === board.id) {
        setActiveBoardId(null);
        window.location.reload();
        return;
      }
      if (editing?.id === board.id) {
        setEditing(null);
        setSelected([]);
        setSelectedProfs([]);
      }
    });
  };
  const open = creating || editing !== null;
  return <section className="panel board-administration">
    <div className="page-intro">
      <div><span className="eyebrow">CONFIGURAÇÃO DO ESPAÇO</span><p className="muted">Profissionais vinculados a uma O.S. recebem acesso imediato ao quadro correspondente. Administradores e gestores podem adicionar ou remover acessos sem excluir o profissional.</p></div>
      <button className="primary" onClick={startCreate}>+ Criar quadro</button>
    </div>
    {open && <FormDialog
      title={editing ? `Gerenciar acessos — ${editing.name}` : "Criar quadro"}
      description={editing ? "Edite os dados do quadro e escolha quem pode acessá-lo." : "Defina o nome, a descrição e as pessoas com acesso ao novo quadro."}
      onDismiss={closeForm}
      busy={saving}
      wide
      className="board-access-dialog"
    >
    <form className="board-dialog-form board-access-form" onSubmit={submit} aria-busy={saving}>
      <div className="board-access-fields form-dialog-fields-scroll">
      <fieldset className="board-dialog-fields" disabled={saving}>
      <div className="form-grid">
        <Label title="Nome do quadro"><input name="name" minLength={2} maxLength={120} defaultValue={editing?.name} required placeholder="Ex.: Demandas internas" /></Label>
        <Label title="Descrição"><input name="description" maxLength={1000} defaultValue={editing?.description} placeholder="Finalidade ou equipe responsável" /></Label>
      </div>
      <Label title="O.S. vinculada">
        {editing?.order_code ? <input value={orderCode} readOnly aria-describedby="access-board-order-help" /> : <select
          name="order_code"
          aria-describedby="access-board-order-help"
          value={orderCode}
          required
          disabled={catalog.isPending || catalog.isError || membersQuery.isPending || membersQuery.isError || profsQuery.isPending || profsQuery.isError}
          onChange={(event) => {
            const code = event.target.value;
            setOrderCode(code);
            const matchingIds = eligibleProfs.filter((person) => (person.order_codes ?? []).some((item) => item.trim().toLowerCase() === code.trim().toLowerCase()) && eligibleUsers.some((member) => member.id === person.user_id)).map((person) => person.user_id!);
            const professionalAccounts = new Set(eligibleProfs.map((person) => person.user_id));
            setSelected((current) => [...new Set([...current.filter((id) => !professionalAccounts.has(id)), ...matchingIds])]);
          }}
        >
          <option value="">Selecione uma O.S.</option>
          {catalog.data?.orders.map((order) => <option key={order.id} value={order.code}>{order.code} · {order.name}</option>)}
        </select>}
      </Label>
        <small id="access-board-order-help">As tarefas usarão automaticamente a O.S. do quadro.</small>
        {!editing?.order_code && (catalog.isPending || membersQuery.isPending || profsQuery.isPending) && <small role="status">Carregando O.S. e acessos disponíveis…</small>}
        {!editing?.order_code && catalog.isError && <small role="alert">Não foi possível carregar as O.S. <button type="button" onClick={() => void catalog.refetch()}>Tentar novamente</button></small>}
        {!editing?.order_code && profsQuery.isError && <small role="alert">Não foi possível carregar os profissionais. <button type="button" onClick={() => void profsQuery.refetch()}>Tentar novamente</button></small>}
        {!editing?.order_code && catalog.data && !catalog.data.orders.length && <small role="status">{currentUserRole === "admin" ? <Link to="/os">Cadastre uma O.S. antes de criar o quadro.</Link> : "Peça ao administrador para cadastrar uma O.S. antes de criar o quadro."}</small>}
      <fieldset className="board-member-picker"><legend>Usuários e contas autorizadas</legend>
        <p className="muted">Marque para adicionar ou desmarque para remover o acesso a este quadro.</p>
        {membersQuery.isPending && <p role="status">Carregando contas…</p>}
        {membersQuery.isError && <p role="alert">Não foi possível carregar as contas. <button type="button" onClick={() => void membersQuery.refetch()}>Tentar novamente</button></p>}
        <div className="board-member-list">{eligibleUsers.map((member) => <label key={member.id}>
          <input type="checkbox" checked={selected.includes(member.id)} disabled={currentUserRole === "manager" && member.id === currentUserId} onChange={(event) => setSelected((current) => event.target.checked ? [...current, member.id] : current.filter((id) => id !== member.id))} />
          <span><strong>{member.professional_name ? `${member.professional_name} (${member.username})` : member.username}</strong><small>{({ admin: "Administrador · acesso global", manager: "Gestor", supplier: "Profissional · somente cards atribuídos" } as Record<string, string>)[member.role] ?? member.role}</small></span>
        </label>)}</div>
      </fieldset>
      {editing?.order_code && eligibleProfs.length > 0 && (
        <fieldset className="board-member-picker"><legend>Profissionais vinculados à {editing.order_code}</legend>
          <p className="muted">Marque para incluir ou desmarque para remover o profissional deste quadro (sem excluir o cadastro do profissional).</p>
          <div className="board-member-list">{eligibleProfs.map((prof) => <label key={prof.id}>
            <input type="checkbox" checked={selectedProfs.includes(prof.id)} onChange={(event) => {
              const checked = event.target.checked;
              setSelectedProfs((current) => checked ? [...current, prof.id] : current.filter((id) => id !== prof.id));
              if (prof.user_id) {
                setSelected((current) => checked ? (current.includes(prof.user_id!) ? current : [...current, prof.user_id!]) : current.filter((id) => id !== prof.user_id));
              }
            }} />
            <span><strong>{prof.name}</strong><small>{prof.function}</small></span>
          </label>)}</div>
        </fieldset>
      )}
      </fieldset>
      </div>
      {saveError && <p role="alert" className="board-dialog-error">{saveError}</p>}
      <div className="profile-dialog-actions">
        <button type="submit" className="primary" disabled={saving || !membersQuery.data || !orderCode}>{saving ? "Salvando…" : editing ? "Salvar quadro e acessos" : "Criar quadro"}</button>
        <button type="button" disabled={saving} onClick={closeForm}>Cancelar</button>
      </div>
    </form>
    </FormDialog>}
    {boards.isPending ? <Empty>Carregando quadros…</Empty> : boards.isError ? <Empty>Não foi possível carregar os quadros.</Empty> : (boards.data?.length ?? 0) === 0 ? <Empty>Nenhum quadro disponível.</Empty> : <div className="board-admin-list">{(boards.data ?? []).map((board) => {
      const memberIdsSet = new Set(board.members.map((m) => m.id));
      const extraProfs = (board.order_professionals ?? []).filter((p) => !p.user_id || !memberIdsSet.has(p.user_id));
      const accessEntries = [
        ...board.members.map((member) => {
          const cannotRemoveSelf = currentUserRole === "manager" && member.id === currentUserId;
          const label = member.professional_name ?? memberNameById.get(member.id) ?? member.username;
          return {
            key: `u-${member.id}`,
            label,
            canRemove: !cannotRemoveSelf,
            ariaLabel: `Remover acesso de ${label} ao quadro ${board.name}`,
            onRemove: () => removeMemberAccess(board, member),
          };
        }),
        ...extraProfs.map((prof) => ({
          key: `p-${prof.id}`,
          label: prof.name,
          canRemove: true,
          ariaLabel: `Remover acesso de ${prof.name} ao quadro ${board.name}`,
          onRemove: () => removeProfessionalAccess(board, prof),
        })),
      ];
      const totalPeople = accessEntries.length;
      const COLLAPSE_LIMIT = 8;
      const isExpanded = Boolean(expandedBoards[board.id]);
      const hasMore = accessEntries.length > COLLAPSE_LIMIT;
      const visibleEntries = hasMore && !isExpanded ? accessEntries.slice(0, COLLAPSE_LIMIT) : accessEntries;
      const descriptionText = (board.description || "Sem descrição.").replace(/^Plano dedicado à /i, "Quadro dedicado à ");
      return <article className="board-admin-card" key={board.id}>
      <div className="board-admin-card-main">
        <span className="badge">{board.order_code ? board.order_code : board.id === 1 ? "Principal" : "Quadro"}</span>
        <h3>{board.name}</h3>
        <p>{descriptionText}</p>
        <small>{totalPeople} pessoa(s) com acesso direto</small>
        {totalPeople > 0 && (
          <>
            <div className="board-access-grid">
              {visibleEntries.map((entry) => (
                <span key={entry.key} className="board-access-chip">
                  <span className="board-access-chip-name" title={entry.label}>{entry.label}</span>
                  {entry.canRemove && (
                    <button
                      type="button"
                      className="board-access-chip-remove"
                      aria-label={entry.ariaLabel}
                      title="Remover acesso a este quadro (mantém o profissional cadastrado)"
                      onClick={entry.onRemove}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
            {hasMore && (
              <button
                type="button"
                className="board-access-toggle"
                aria-expanded={isExpanded}
                onClick={() => setExpandedBoards((prev) => ({ ...prev, [board.id]: !prev[board.id] }))}
              >
                {isExpanded ? "Recolher lista" : `Ver lista completa (+${accessEntries.length - COLLAPSE_LIMIT})`}
              </button>
            )}
          </>
        )}
      </div>
      <div className="actions">
        <button disabled={!membersQuery.data} onClick={() => startEdit(board)}>Gerenciar acessos</button>
        {board.id !== 1 && <button className="danger" aria-label={`Excluir quadro ${board.name}`} onClick={() => removeBoard(board)}>Excluir quadro</button>}
      </div>
    </article>;
    })}</div>}
  </section>;
}
