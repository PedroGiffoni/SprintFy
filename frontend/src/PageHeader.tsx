import { CalendarDays } from "lucide-react";
import "./page-header.css";

export function PageHeader({ title, showDate, board }: { title: string; showDate: boolean; board: boolean }) {
  return <header className="app-page-header">
    <h1 id={board ? "kanban-heading" : "page-title"}>{title}</h1>
    {showDate && <span className="date">
      <CalendarDays size={16} aria-hidden="true" />
      {new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(new Date())}
    </span>}
  </header>;
}

export const pageTitles: Record<string, string> = {
  "/": "Visão geral",
  "/sprints": "Configuração de Sprints",
  "/planos": "Meus quadros",
  "/backlog": "Minhas tarefas",
  "/aprovacoes": "Atividades para aprovação",
  "/planejamento": "Releases, componentes e capacidade",
  "/filtros-salvos": "Assinaturas de filtros",
  "/os": "Ordens de serviço",
  "/catalogo-de-servicos": "Catálogo de serviços",
  "/projetos": "Projetos",
  "/profissionais": "Profissionais",
  "/profissionais/tarifas": "Tarifas de profissionais",
  "/fornecedores": "Tarifas de profissionais",
  "/relatorios": "Relatórios",
  "/administracao": "Administração e permissões",
  "/quadros": "Quadros e acessos",
};
