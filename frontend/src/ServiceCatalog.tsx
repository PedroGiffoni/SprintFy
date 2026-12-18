import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus } from "lucide-react";
import { api } from "./api";
import { confirmAction } from "./confirmAction";
import { FormDialog } from "./FormDialog";
import "./service-catalog.css";

export interface CatalogService {
  id: number;
  name: string;
  profile: string;
  category: string;
  complexity: string;
  scope: string;
  deliverables: string;
  evidence: string;
  acceptance: string;
}

const detailFields = [
  ["scope", "Descrição / Escopo"],
  ["deliverables", "Entregáveis"],
  ["evidence", "Evidência de entrega"],
  ["acceptance", "Critério de aceite"],
] as const;

export function ServiceCatalog() {
  const client = useQueryClient();
  const catalog = useQuery({ queryKey: ["service-catalog"], queryFn: () => api<CatalogService[]>("/catalog/services") });
  const [creating, setCreating] = useState(false);
  const [creatingDirty, setCreatingDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState("");
  const [complexity, setComplexity] = useState("");
  const services = catalog.data ?? [];
  const profiles = [...new Set(services.map((item) => item.profile).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const categories = [...new Set(services.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const filtered = services.filter((item) => (!profile || item.profile === profile || item.profile === "Todos os perfis") &&
    (!complexity || item.complexity === complexity) &&
    (!term || [item.name, item.profile, item.category, item.complexity, item.scope, item.deliverables, item.evidence, item.acceptance].join(" ").toLocaleLowerCase("pt-BR").includes(term)));
  const displayed = !term && !profile && !complexity ? [...filtered].sort((a, b) =>
    Number(a.profile === "Todos os perfis") - Number(b.profile === "Todos os perfis") || a.profile.localeCompare(b.profile, "pt-BR") || a.name.localeCompare(b.name, "pt-BR")) : filtered;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(["name", "profile", "category", "complexity", ...detailFields.map(([key]) => key)].map((key) => [key, String(form.get(key) ?? "").trim()]));
    setBusy(true);
    setError("");
    try {
      const saved = await api<CatalogService>("/catalog/services", "POST", payload);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["service-catalog"] }),
        client.invalidateQueries({ queryKey: ["work-catalog"] }),
      ]);
      setSearch(saved.name);
      setProfile("");
      setComplexity("");
      setCreating(false);
      setCreatingDirty(false);
      setNotice("Serviço cadastrado e disponível para os cards.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível cadastrar o serviço. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  return <section className="service-catalog-page">
    <div className="page-intro">
      <p className="muted">Consulte os serviços e cadastre novas opções para as atividades.</p>
      <button type="button" className="primary" disabled={catalog.isPending || catalog.isError} onClick={() => { setError(""); setNotice(""); setCreatingDirty(false); setCreating(true); }}><Plus size={16} aria-hidden="true" /> Novo serviço</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    <div className="panel service-catalog-filters" role="search" aria-label="Filtros do catálogo">
      <label><span>Buscar serviço</span><input type="search" placeholder="Ex.: dashboard, API, modelagem…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <label><span>Perfil</span><select value={profile} onChange={(event) => setProfile(event.target.value)}><option value="">Todos os perfis</option>{profiles.map((value) => <option key={value}>{value}</option>)}</select></label>
      <label><span>Complexidade</span><select value={complexity} onChange={(event) => setComplexity(event.target.value)}><option value="">Todas</option>{["Baixa", "Média", "Alta", "Especializada"].map((value) => <option key={value}>{value}</option>)}</select></label>
      <button type="button" onClick={() => { setSearch(""); setProfile(""); setComplexity(""); }}>Limpar filtros</button>
    </div>
    {catalog.isPending ? <p role="status">Carregando catálogo…</p> : catalog.isError ? <p role="alert">{catalog.error.message} <button type="button" onClick={() => void catalog.refetch()}>Tentar novamente</button></p> : <>
      <p className="muted" aria-live="polite">{displayed.length} {displayed.length === 1 ? "serviço encontrado" : "serviços encontrados"}. Abra um serviço para consultar os detalhes.</p>
      <div className="service-catalog-list">
        {displayed.map((service) => <details key={service.id} className="service-catalog-item">
          <summary><span><span className="muted service-catalog-profile">{service.profile || "Sem perfil definido"}</span><strong>{service.name}</strong></span><span className="service-catalog-badges">{service.complexity && <span className="badge">{service.complexity}</span>}{service.category && <span className="badge">{service.category}</span>}</span><ChevronDown className="service-catalog-chevron" size={20} aria-hidden="true" /></summary>
          <dl>{detailFields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{service[key] || "Não informado."}</dd></div>)}</dl>
        </details>)}
        {!displayed.length && <p>Nenhum serviço corresponde aos filtros selecionados.</p>}
      </div>
      <p className="service-catalog-note"><strong>Regra para horas de alinhamento</strong> — cerimônias e reuniões permanecem como atividade transversal contabilizável para todos os perfis, desde que vinculadas a uma OS ou demanda, com duração, objetivo e evidência registrados. O mesmo período não pode ser apontado simultaneamente em outro serviço.</p>
      <p className="muted">Catálogo proposto para gestão e validação das entregas do contrato. A complexidade deve ser confirmada na abertura da OS conforme escopo, risco, dependências e esforço estimado.</p>
    </>}
    {creating && <FormDialog title="Novo serviço" description="Cadastre o serviço que ficará disponível no catálogo e na seleção dos cards." onDismiss={() => void (async () => {
      if (busy) return;
      if (creatingDirty) {
        const ok = await confirmAction("Descartar as alterações feitas para o novo serviço?");
        if (!ok) return;
      }
      setCreatingDirty(false);
      setCreating(false);
    })()} busy={busy} wide>
      <form onChange={() => setCreatingDirty(true)} onSubmit={(event) => void submit(event)}>
        <div className="form-dialog-fields-scroll">
        <fieldset disabled={busy} className="service-catalog-fields">
          <label className="service-catalog-full"><span>Nome do serviço</span><input name="name" required maxLength={200} placeholder="Ex.: Revisão de qualidade dos dados" /></label>
          <label><span>Perfil profissional</span><input name="profile" list="catalog-service-profiles" maxLength={160} placeholder="Ex.: Analista de Dados" /><datalist id="catalog-service-profiles">{profiles.map((value) => <option key={value} value={value} />)}</datalist></label>
          <label><span>Categoria</span><input name="category" list="catalog-service-categories" maxLength={160} /><datalist id="catalog-service-categories">{categories.map((value) => <option key={value} value={value} />)}</datalist></label>
          <label className="service-catalog-full"><span>Complexidade</span><select name="complexity" defaultValue=""><option value="">Não definida</option>{["Baixa", "Média", "Alta", "Especializada"].map((value) => <option key={value}>{value}</option>)}</select></label>
          {detailFields.map(([key, label]) => <label key={key} className="service-catalog-full"><span>{label}</span><textarea name={key} maxLength={10000} rows={3} /></label>)}
        </fieldset>
        </div>
        {error && <p className="form-dialog-error" role="alert">{error}</p>}
        <div className="profile-dialog-actions"><button type="submit" className="primary" disabled={busy}>{busy ? "Salvando…" : "Criar serviço"}</button><button type="button" disabled={busy} onClick={() => void (async () => {
          if (creatingDirty) {
            const ok = await confirmAction("Descartar as alterações feitas para o novo serviço?");
            if (!ok) return;
          }
          setCreatingDirty(false);
          setCreating(false);
        })()}>Cancelar</button></div>
      </form>
    </FormDialog>}
  </section>;
}
