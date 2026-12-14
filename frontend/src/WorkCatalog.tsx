import { confirmAction } from "./confirmAction";
import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { Label } from "./App";

export type WorkOrder = { id: number; code: string; name: string };
export type WorkProject = { id: number; name: string; order_id: number };
export type WorkCatalogData = { orders: WorkOrder[]; projects: WorkProject[]; services: string[] };

export function useWorkCatalog(enabled = true) {
  return useQuery({
    queryKey: ["work-catalog"],
    enabled,
    queryFn: () => api<WorkCatalogData>("/catalog"),
  });
}

export function WorkCatalog({ kind, canManage }: { kind: "orders" | "projects"; canManage: boolean }) {
  const queryClient = useQueryClient();
  const catalog = useWorkCatalog();
  const [editing, setEditing] = useState<WorkOrder | WorkProject | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isOrder = kind === "orders";
  const title = isOrder ? "Ordens de serviço" : "Projetos";
  const current = editing === "new" ? null : editing;
  const currentId = current?.id;
  const orders = catalog.data?.orders ?? [];
  const rows = isOrder ? orders : catalog.data?.projects ?? [];
  const ordersById = new Map(orders.map((order) => [order.id, order]));
  const orderName = (id: number) => {
    const order = ordersById.get(id);
    return order ? `${order.code} · ${order.name}` : "—";
  };

  const mutate = async (identity: number | undefined, method: string, data?: unknown) => {
    setBusy(true);
    setError("");
    try {
      await api(`/catalog/${kind}${identity === undefined ? "" : `/${identity}`}`, method, data);
      await catalog.refetch();
      if (isOrder) {
        await queryClient.invalidateQueries({ queryKey: ["boards"] });
        await queryClient.invalidateQueries({ queryKey: ["professionals"] });
      }
      setEditing(null);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    const data = isOrder
      ? { name, code: String(form.get("code")).trim() }
      : { name, order_id: Number(form.get("order_id")) };
    void mutate(currentId, currentId === undefined ? "POST" : "PUT", data);
  };

  return (
    <section className="panel">
      <div className="section-title">
        <h2>{title}</h2>
        {canManage && <button className="primary" type="button" disabled={busy || catalog.isPending || catalog.isError || (!isOrder && orders.length === 0)} onClick={() => { setError(""); setEditing("new"); }}>
          {isOrder ? "Nova O.S." : "Novo projeto"}
        </button>}
      </div>
      {catalog.isPending && <p role="status">Carregando cadastro…</p>}
      {catalog.isError && <p role="alert">{catalog.error.message}</p>}
      {error && !editing && <p className="rejection" role="alert">{error}</p>}
      {canManage && editing && (
        <div
          className="planner-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget && !busy) {
              setEditing(null);
              setError("");
            }
          }}
        >
          <section
            className="planner-modal"
            style={{ width: "min(580px, 100%)" }}
            role="dialog"
            aria-modal="true"
            aria-label={current ? (isOrder ? "Editar O.S." : "Editar projeto") : isOrder ? "Cadastrar O.S." : "Cadastrar projeto"}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !busy) {
                setEditing(null);
                setError("");
              }
            }}
          >
            <div className="planner-modal-topbar">
              <div className="planner-modal-topbar-left">
                <span className="eyebrow">{isOrder ? "ORDENS DE SERVIÇO" : "PROJETOS"}</span>
                <strong>{current ? (isOrder ? "Editar O.S." : "Editar projeto") : isOrder ? "Cadastrar O.S." : "Cadastrar projeto"}</strong>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                disabled={busy}
                onClick={() => {
                  setEditing(null);
                  setError("");
                }}
              >
                <X size={18} aria-hidden="true" /> Fechar
              </button>
            </div>
            <div style={{ padding: "22px 24px", overflowY: "auto" }}>
              {error && <p className="rejection" role="alert" style={{ marginBottom: "12px" }}>{error}</p>}
              <form key={currentId ?? "new"} className="card-editor" onSubmit={save}>
                <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
                  {isOrder ? (
                    <Label title="Código">
                      <input name="code" defaultValue={current && "code" in current ? current.code : ""} required maxLength={80} autoFocus />
                    </Label>
                  ) : (
                    <Label title="O.S.">
                      <select name="order_id" defaultValue={current && "order_id" in current ? current.order_id : ""} required autoFocus>
                        <option value="">Selecione uma O.S.</option>
                        {orders.map((order) => (
                          <option key={order.id} value={order.id}>
                            {orderName(order.id)}
                          </option>
                        ))}
                      </select>
                    </Label>
                  )}
                  <Label title="Nome">
                    <input name="name" defaultValue={current?.name ?? ""} required maxLength={isOrder ? 160 : 200} />
                  </Label>
                </div>
                <div className="actions" style={{ justifyContent: "flex-end", marginTop: "8px" }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditing(null);
                      setError("");
                    }}
                  >
                    Cancelar
                  </button>
                  <button className="primary" disabled={busy}>
                    {busy ? "Salvando…" : "Salvar"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
      )}
      {catalog.data && (rows.length === 0 ? <p>Nenhum cadastro disponível.{!isOrder && orders.length === 0 && " Cadastre uma O.S. primeiro."}</p>
        : <div className="table-wrap"><table>
            <caption className="sr-only">{title}</caption>
            <thead><tr><th scope="col">Nome</th><th scope="col">{isOrder ? "Código" : "O.S."}</th>{canManage && <th scope="col">Ações</th>}</tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id}>
              <td>{row.name}</td><td>{"code" in row ? row.code : orderName(row.order_id)}</td>
              {canManage && <td><div className="actions">
                <button type="button" disabled={busy} aria-label={`Editar ${row.name}`} onClick={() => { setError(""); setEditing(row); }}>Editar</button>
                <button type="button" className="danger" disabled={busy} aria-label={`Excluir ${row.name}`} onClick={async () => {
                  if (await confirmAction(`Excluir “${row.name}” do catálogo?`)) void mutate(row.id, "DELETE");
                }}>Excluir</button>
              </div></td>}
            </tr>)}</tbody>
          </table></div>)}
    </section>
  );
}
