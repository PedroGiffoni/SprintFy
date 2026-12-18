import { confirmAction } from "./confirmAction";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { FormDialog } from "./FormDialog";
import { roleLabel } from "./accessLabels";
import "./board-dialog.css";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Kanban,
  Lock,
  Pin,
  Plus,
  Search,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import { api, setActiveBoardId } from "./api";
import { Empty, Label } from "./App";
import type { Account, PlanBoard } from "./types";

type PlanFilter = "recent" | "shared" | "personal" | "pinned";

interface UserOption {
  id: number;
  username: string;
  role: string;
  active: boolean;
}

const PLAN_COLORS = ["#005EB8", "#00856A", "#6D28D9", "#B45309", "#0F766E", "#1D4ED8"];

function useCompactPlans() {
  const [compact, setCompact] = useState(() => window.matchMedia?.("(max-width: 760px)").matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 760px)");
    if (!media) return;
    const changed = () => setCompact(media.matches);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  return compact;
}

function loadPinned(userId: number): number[] {
  try {
    const raw = localStorage.getItem(`sprintfy_pinned_plans_${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is number => typeof item === "number") : [];
  } catch {
    return [];
  }
}

export function PlansView({
  account,
  boards,
  isPending,
  isError,
  errorMessage,
  orders,
  run,
  onSelectBoard,
}: {
  account: Account;
  boards: PlanBoard[];
  isPending: boolean;
  isError: boolean;
  errorMessage?: string;
  orders: { id: number; code: string; name: string }[];
  run: (fn: () => Promise<unknown>) => Promise<void>;
  onSelectBoard: (boardId: number) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = account.role === "admin" || account.role === "manager";
  const compact = useCompactPlans();
  const [filter, setFilter] = useState<PlanFilter>("recent");
  const [search, setSearch] = useState("");
  const [pinnedIds, setPinnedIds] = useState<number[]>(() => loadPinned(account.id));
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [editingBoard, setEditingBoard] = useState<PlanBoard | null>(null);
  const [form, setForm] = useState({
    name: "",
    description: "",
    order_code: "",
    user_ids: [] as number[],
  });

  const users = useQuery({
    queryKey: ["plan-eligible-members"],
    queryFn: () => api<(UserOption & { professional_name?: string | null })[]>("/boards/eligible-members"),
    enabled: canManage,
  });

  const togglePin = (boardId: number) => {
    setPinnedIds((current) => {
      const next = current.includes(boardId)
        ? current.filter((id) => id !== boardId)
        : [...current, boardId];
      try {
        localStorage.setItem(`sprintfy_pinned_plans_${account.id}`, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const openCreate = () => {
    setSaveError("");
    setEditingBoard(null);
    setForm({ name: "", description: "", order_code: "", user_ids: [] });
    setCreating(true);
  };

  const openShare = (board: PlanBoard) => {
    setSaveError("");
    setEditingBoard(board);
    setForm({
      name: board.name,
      description: board.description ?? "",
      order_code: board.order_code ?? "",
      user_ids: (board.members ?? []).map((member) => member.id),
    });
    setCreating(true);
  };

  const submitPlan = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || form.name.trim().length < 2) return;
    if (!form.order_code) {
      setSaveError("Selecione a O.S. vinculada para que o quadro possa receber tarefas.");
      return;
    }
    setSaving(true);
    setSaveError("");
    void run(async () => {
      try {
        const payload = {
          name: form.name.trim(),
          description: form.description.trim(),
          order_code: form.order_code || null,
          user_ids: form.user_ids,
        };
        const saved = editingBoard
          ? await api<PlanBoard>(`/boards/${editingBoard.id}`, "PUT", payload)
          : await api<PlanBoard>("/boards", "POST", payload);
        await queryClient.invalidateQueries({ queryKey: ["boards"] });
        setCreating(false);
        if (!editingBoard && saved?.id) {
          setActiveBoardId(saved.id);
          onSelectBoard(saved.id);
          navigate(`/planos/${saved.id}`);
        }
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "Não foi possível salvar o quadro. Tente novamente.");
        throw error;
      }
    }).finally(() => setSaving(false));
  };

  const removePlan = async (board: PlanBoard) => {
    if (!await confirmAction(`Excluir o quadro “${board.name}”? Ele sairá da lista de quadros ativos. Os dados serão preservados.`)) return;
    void run(async () => {
      await api(`/boards/${board.id}`, "DELETE");
      await queryClient.invalidateQueries({ queryKey: ["boards"] });
    });
  };

  const openPlan = (board: PlanBoard) => {
    setActiveBoardId(board.id);
    onSelectBoard(board.id);
    navigate(`/planos/${board.id}`);
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return boards.filter((board) => {
      if (filter === "shared" && board.privacy !== "shared" && (board.member_count ?? board.members?.length ?? 0) === 0) return false;
      if (filter === "personal" && (board.privacy === "shared" || (board.member_count ?? board.members?.length ?? 0) > 0)) return false;
      if (filter === "pinned" && !pinnedIds.includes(board.id)) return false;
      if (term) {
        const hay = `${board.name} ${board.description ?? ""} ${board.order_code ?? ""}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [boards, filter, pinnedIds, search]);

  return (
    <section className="plans-page">
      <header className="page-intro">
        <div>
          <p className="muted">Cada quadro representa um Kanban independente, com backlog próprio, sprints e visualizações.</p>
        </div>
        {canManage && (
          <button type="button" className="primary" onClick={openCreate}>
            <Plus size={16} aria-hidden="true" /> Criar um quadro
          </button>
        )}
      </header>

      <div className="plans-toolbar">
        <div className="plans-filter-pills" role="tablist" aria-label="Filtrar quadros">
          {(
            [
              ["recent", "Recente"],
              ["shared", "Compartilhado"],
              ["personal", "Pessoal"],
              ["pinned", "Fixado"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              tabIndex={filter === key ? 0 : -1}
              onKeyDown={(event) => {
                const keys = ["recent", "shared", "personal", "pinned"] as const;
                const index = keys.indexOf(key);
                const next = event.key === "ArrowRight" ? (index + 1) % keys.length : event.key === "ArrowLeft" ? (index + keys.length - 1) % keys.length : event.key === "Home" ? 0 : event.key === "End" ? keys.length - 1 : -1;
                if (next < 0) return;
                event.preventDefault();
                setFilter(keys[next]);
                (event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button")[next])?.focus();
              }}
              className={"plans-pill" + (filter === key ? " active" : "")}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="plans-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar quadro ou O.S.…"
            aria-label="Buscar quadro"
          />
        </label>
      </div>

      {creating && (
        <FormDialog
          title={editingBoard ? `Compartilhar e editar · ${editingBoard.name}` : "Criar um quadro"}
          description="Defina o quadro, a O.S. vinculada e as pessoas com quem deseja compartilhar."
          onDismiss={async () => {
            const baseName = editingBoard?.name ?? "";
            const baseDesc = editingBoard?.description ?? "";
            const baseOrder = editingBoard?.order_code ?? "";
            const dirty =
              form.name !== baseName ||
              form.description !== baseDesc ||
              form.order_code !== baseOrder;
            if (dirty && !await confirmAction("Descartar alterações deste quadro?")) return;
            setCreating(false);
          }}
          busy={saving}
          wide
        >
          <form className="board-dialog-form" onSubmit={submitPlan} aria-busy={saving}>
            <div className="form-dialog-fields-scroll">
            <fieldset className="board-dialog-fields" disabled={saving}>
              <Label title="Nome do quadro">
                <input
                  name="name"
                  autoFocus
                  minLength={2}
                  maxLength={120}
                  required
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Ex.: Capacita Dados ou OS-2026-01"
                />
              </Label>
              <Label title="O.S. vinculada">
                <select
                  required
                  aria-describedby="plan-board-order-help"
                  value={form.order_code}
                  onChange={(event) => {
                    const code = event.target.value;
                    const order = orders.find((item) => item.code === code);
                    setForm((current) => ({
                      ...current,
                      order_code: code,
                      name: !current.name.trim() && order ? `${order.code} · ${order.name}`.slice(0, 120) : current.name,
                    }));
                  }}
                >
                  <option value="">Selecione uma O.S.</option>
                  {form.order_code && !orders.some((order) => order.code === form.order_code) && <option value={form.order_code}>{form.order_code}</option>}
                  {orders.map((order) => <option key={order.id} value={order.code}>{order.code} · {order.name}</option>)}
                </select>
              </Label>
              <small id="plan-board-order-help">As tarefas usarão automaticamente a O.S. do quadro.</small>
              {!orders.length && !form.order_code && <small role="status">{account.role === "admin" ? "Cadastre uma O.S. na página Ordens de serviço antes de criar o quadro." : "Peça ao administrador para cadastrar uma O.S. antes de criar o quadro."}</small>}
              <Label title="Descrição (opcional)">
                <textarea
                  name="description"
                  rows={3}
                  maxLength={1000}
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  placeholder="Objetivo ou escopo do quadro"
                />
              </Label>
              {canManage && (
                <div className="board-dialog-members">
                  <strong>Compartilhar com</strong>
                  {users.isPending ? <p role="status">Carregando pessoas…</p> : users.isError ? <p role="alert">Não foi possível carregar as pessoas para compartilhamento.</p> : (
                    <div className="board-dialog-members-grid">
                      {(users.data ?? []).filter((user) => user.active).map((user) => (
                        <label key={user.id} className="plans-member-check">
                          <input
                            type="checkbox"
                            checked={form.user_ids.includes(user.id)}
                            onChange={(event) => setForm((current) => ({
                              ...current,
                              user_ids: event.target.checked ? [...current.user_ids, user.id] : current.user_ids.filter((id) => id !== user.id),
                            }))}
                          />
                          <span>{user.username}</span>
                          <small className="muted">({roleLabel(user.role)})</small>
                        </label>
                      ))}
                      {!users.data?.some((user) => user.active) && <p className="muted">Nenhuma pessoa disponível para compartilhar.</p>}
                    </div>
                  )}
                </div>
              )}
            </fieldset>
            </div>
            {saveError && <p role="alert" className="board-dialog-error">{saveError}</p>}
            <div className="profile-dialog-actions">
              <button type="submit" className="primary" disabled={saving || form.name.trim().length < 2 || !form.order_code}>
                {saving ? "Salvando…" : editingBoard ? "Salvar alterações" : "Criar quadro"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const baseName = editingBoard?.name ?? "";
                  const baseDesc = editingBoard?.description ?? "";
                  const baseOrder = editingBoard?.order_code ?? "";
                  const dirty =
                    form.name !== baseName ||
                    form.description !== baseDesc ||
                    form.order_code !== baseOrder;
                  if (dirty && !await confirmAction("Descartar alterações deste quadro?")) return;
                  setCreating(false);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        </FormDialog>
      )}

      {isPending ? (
        <Empty>Carregando quadros…</Empty>
      ) : isError ? (
        <Empty>{errorMessage ?? "Não foi possível carregar os quadros."}</Empty>
      ) : filtered.length === 0 ? (
        <Empty>Nenhum quadro encontrado neste filtro.</Empty>
      ) : compact ? (
        <ul className="plans-mobile-list" aria-label="Quadros disponíveis">
          {filtered.map((board, index) => {
            const shared = board.privacy === "shared" || (board.member_count ?? board.members?.length ?? 0) > 0;
            const pinned = pinnedIds.includes(board.id);
            const members = (board.members ?? []).slice(0, 3).map((member) => member.professional_name ?? member.username);
            const extraMembers = Math.max(0, (board.members?.length ?? 0) - members.length);
            return <li className="plans-mobile-card" key={board.id}>
              <div className="plans-mobile-card-heading">
                <span className="plans-badge-icon" style={{ background: PLAN_COLORS[(board.id || index) % PLAN_COLORS.length] }} aria-hidden="true"><Kanban size={18} /></span>
                <button type="button" className="plans-mobile-open" onClick={() => openPlan(board)}><strong>{board.name}</strong>{board.order_code && <span className="plans-os-tag">{board.order_code}</span>}</button>
                <button type="button" className={`plans-pin-btn${pinned ? " pinned" : ""}`} aria-label={`${pinned ? "Desafixar" : "Fixar"} ${board.name}`} aria-pressed={pinned} onClick={() => togglePin(board.id)}><Pin size={18} aria-hidden="true" /></button>
              </div>
              <dl className="plans-mobile-details">
                <div><dt>Privacidade</dt><dd className="plans-privacy">{shared ? <Users size={16} aria-hidden="true" /> : <Lock size={16} aria-hidden="true" />}{shared ? "Compartilhado" : "Somente você"}</dd></div>
                <div><dt>Acessado por você</dt><dd>{board.id === account.active_board_id ? "Agora mesmo" : board.created_at ? new Date(board.created_at).toLocaleDateString("pt-BR") : "—"}</dd></div>
                {(members.length > 0 || (board.member_count ?? 0) > 0) && <div className="plans-mobile-members"><dt>Compartilhado com</dt><dd>{members.length ? `${members.join(", ")}${extraMembers ? ` e mais ${extraMembers}` : ""}` : `${board.member_count} ${board.member_count === 1 ? "pessoa" : "pessoas"}`}</dd></div>}
              </dl>
              {canManage && <div className="plans-mobile-actions"><button type="button" onClick={() => openShare(board)}><Share2 size={16} aria-hidden="true" />Compartilhar</button>{!board.is_default && <button type="button" className="danger" aria-label={`Excluir quadro ${board.name}`} onClick={() => removePlan(board)}><Trash2 size={16} aria-hidden="true" />Excluir</button>}</div>}
            </li>;
          })}
        </ul>
      ) : (
        <div className="panel plans-table-panel">
          <div className="table-wrap">
            <table className="plans-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Acessado por você</th>
                  <th>Privacidade</th>
                  <th>Compartilhado com</th>
                  {canManage && <th>Ações</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((board, index) => {
                  const isShared = board.privacy === "shared" || (board.member_count ?? board.members?.length ?? 0) > 0;
                  const isPinned = pinnedIds.includes(board.id);
                  const color = PLAN_COLORS[(board.id || index) % PLAN_COLORS.length];
                  const memberNames = (board.members ?? []).map((member) => member.professional_name ?? member.username).slice(0, 3).join(", ");
                  const extraMembers = (board.members?.length ?? 0) > 3 ? ` +${board.members.length - 3}` : "";
                  return (
                    <tr key={board.id}>
                      <td>
                        <div className="plans-name-cell">
                          <button
                            type="button"
                            className={"plans-pin-btn" + (isPinned ? " pinned" : "")}
                            aria-label={isPinned ? `Desafixar ${board.name}` : `Fixar ${board.name}`}
                            aria-pressed={isPinned}
                            title={isPinned ? "Desafixar" : "Fixar"}
                            onClick={() => togglePin(board.id)}
                          >
                            <Pin size={14} aria-hidden="true" />
                          </button>
                          <span className="plans-badge-icon" style={{ background: color }} aria-hidden="true">
                            <Kanban size={14} />
                          </span>
                          <button type="button" className="plans-open-link" onClick={() => openPlan(board)}>
                            <strong>{board.name}</strong>
                            {board.order_code && <span className="plans-os-tag">{board.order_code}</span>}
                          </button>
                        </div>
                      </td>
                      <td className="muted">
                        {board.id === account.active_board_id
                          ? "Agora mesmo"
                          : board.created_at
                            ? new Date(board.created_at).toLocaleDateString("pt-BR")
                            : "—"}
                      </td>
                      <td>
                        <span className="plans-privacy">
                          {isShared ? <Users size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
                          {isShared ? "Compartilhado" : "Somente você"}
                        </span>
                      </td>
                      <td className="muted">
                        {memberNames
                          ? `${memberNames}${extraMembers}`
                          : (board.member_count ?? 0) > 0
                            ? `${board.member_count} membro(s)`
                            : "—"}
                      </td>
                      {canManage && (
                        <td>
                          <div className="actions">
                            <button type="button" onClick={() => openShare(board)}>
                              <Share2 size={14} aria-hidden="true" /> Compartilhar
                            </button>
                            {!board.is_default && (
                              <button
                                type="button"
                                className="danger"
                                aria-label={`Excluir quadro ${board.name}`}
                                onClick={() => removePlan(board)}
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
