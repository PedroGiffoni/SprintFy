import { useState } from "react";
import { Link } from "react-router-dom";
import type { WorkOrder } from "./WorkCatalog";
import "./manager-order-picker.css";

const searchable = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function ManagerOrderPicker({ orders, selected, onChange, loading, failed, onRetry }: {
  orders: WorkOrder[];
  selected: number[];
  onChange: (ids: number[]) => void;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const [search, setSearch] = useState("");
  const shown = orders.filter((order) => searchable(`${order.code} ${order.name}`).includes(searchable(search.trim())));
  return <fieldset className="manager-order-picker">
    <legend>O.S. para acesso</legend>
    <p className="muted">Marque uma ou mais O.S. para liberar os quadros correspondentes ao gestor.</p>
    {loading ? <p role="status">Carregando O.S.…</p> : failed ? <p role="alert">Não foi possível carregar as O.S. <button type="button" onClick={onRetry}>Tentar novamente</button></p> : !orders.length ? <p>Cadastre uma O.S. em <Link to="/os">Ordens de serviço</Link> para liberar o acesso.</p> : <>
      <label><span>Buscar O.S.</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Código ou nome da O.S." /></label>
      <p className="muted" role="status">{selected.length} O.S. {selected.length === 1 ? "selecionada" : "selecionadas"}.</p>
      <div className="manager-order-options">
        {shown.map((order) => <label className="manager-order-option" key={order.id}>
          <input type="checkbox" checked={selected.includes(order.id)} onChange={(event) => onChange(event.target.checked ? [...selected, order.id] : selected.filter((id) => id !== order.id))} />
          <span><strong>{order.code}</strong><span>{order.name}</span></span>
        </label>)}
        {!shown.length && <p>Nenhuma O.S. corresponde à busca.</p>}
      </div>
    </>}
  </fieldset>;
}
