import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  Bookmark,
  Bug,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Code,
  Cpu,
  Database,
  Eye,
  FileText,
  Flag,
  Flame,
  Folder,
  GitBranch,
  GitPullRequest,
  Globe,
  Heart,
  HelpCircle,
  Info,
  Layers,
  Lightbulb,
  Link2,
  ListTodo,
  Lock,
  Mail,
  MessageSquare,
  Package,
  Paperclip,
  PieChart,
  Pin,
  Rocket,
  Search,
  Server,
  Settings,
  Shield,
  Sparkles,
  Square,
  Star,
  Tag,
  Target,
  Terminal,
  ThumbsUp,
  TrendingUp,
  User,
  Users,
  Wrench,
  XCircle,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { memo, type ReactNode } from "react";

export type LucideCatalogEntry = {
  name: string;
  label: string;
  keywords: string;
  Icon: LucideIcon;
};

export const LUCIDE_ICON_CATALOG: LucideCatalogEntry[] = [
  { name: "check-circle", label: "Concluído", keywords: "ok check aprovado sucesso verde", Icon: CheckCircle2 },
  { name: "alert-triangle", label: "Alerta", keywords: "aviso atencao risco problema", Icon: AlertTriangle },
  { name: "info", label: "Informação", keywords: "info nota detalhe", Icon: Info },
  { name: "x-circle", label: "Erro / Bloqueio", keywords: "erro falha cancelar bloqueio", Icon: XCircle },
  { name: "help-circle", label: "Dúvida", keywords: "ajuda pergunta questao", Icon: HelpCircle },
  { name: "star", label: "Estrela", keywords: "destaque favorito prioridade", Icon: Star },
  { name: "flame", label: "Urgente", keywords: "fogo critico quente urgente", Icon: Flame },
  { name: "rocket", label: "Lançamento", keywords: "deploy foguete entrega subida", Icon: Rocket },
  { name: "target", label: "Meta", keywords: "objetivo alvo kpi", Icon: Target },
  { name: "flag", label: "Marco", keywords: "bandeira milestone marco", Icon: Flag },
  { name: "calendar", label: "Calendário", keywords: "data agenda prazo cronograma", Icon: Calendar },
  { name: "clock", label: "Tempo", keywords: "hora relogio prazo atraso", Icon: Clock },
  { name: "bug", label: "Bug", keywords: "erro defeito correcao", Icon: Bug },
  { name: "code", label: "Código", keywords: "dev programacao script", Icon: Code },
  { name: "terminal", label: "Terminal", keywords: "cli comando console", Icon: Terminal },
  { name: "database", label: "Banco de Dados", keywords: "sql tabela dados postgres", Icon: Database },
  { name: "server", label: "Servidor", keywords: "api backend infra deploy", Icon: Server },
  { name: "cpu", label: "Processamento", keywords: "sistema ia automacao", Icon: Cpu },
  { name: "globe", label: "Web", keywords: "site internet navegador link", Icon: Globe },
  { name: "folder", label: "Pasta", keywords: "diretorio arquivos projeto", Icon: Folder },
  { name: "file-text", label: "Documento", keywords: "relatorio pdf texto spec", Icon: FileText },
  { name: "clipboard-check", label: "Checklist", keywords: "verificacao auditoria tarefa", Icon: ClipboardCheck },
  { name: "list-todo", label: "Tarefas", keywords: "lista passos atividades", Icon: ListTodo },
  { name: "paperclip", label: "Anexo", keywords: "arquivo envio upload", Icon: Paperclip },
  { name: "link", label: "Link", keywords: "url referencia vinculo", Icon: Link2 },
  { name: "lock", label: "Segurança", keywords: "cadeado privado acesso senha", Icon: Lock },
  { name: "shield", label: "Proteção", keywords: "seguranca permissao compliance", Icon: Shield },
  { name: "users", label: "Equipe", keywords: "time grupo pessoas profissionais", Icon: Users },
  { name: "user", label: "Pessoa", keywords: "responsavel usuario perfil", Icon: User },
  { name: "message-square", label: "Comentário", keywords: "mensagem conversa chat", Icon: MessageSquare },
  { name: "bell", label: "Notificação", keywords: "alerta sino lembrete", Icon: Bell },
  { name: "mail", label: "E-mail", keywords: "contato mensagem envio", Icon: Mail },
  { name: "bar-chart", label: "Gráfico", keywords: "indicador relatorio metricas bi", Icon: BarChart3 },
  { name: "trending-up", label: "Evolução", keywords: "crescimento progresso subida", Icon: TrendingUp },
  { name: "pie-chart", label: "Distribuição", keywords: "pizza percentual relatorio", Icon: PieChart },
  { name: "layers", label: "Camadas", keywords: "arquitetura modulos stack", Icon: Layers },
  { name: "sparkles", label: "Destaque", keywords: "ia melhoria novidade brilho", Icon: Sparkles },
  { name: "zap", label: "Rápido", keywords: "raio performance energia", Icon: Zap },
  { name: "lightbulb", label: "Ideia", keywords: "insight sugestao solucao", Icon: Lightbulb },
  { name: "wrench", label: "Manutenção", keywords: "ajuste reparo ferramenta", Icon: Wrench },
  { name: "settings", label: "Configuração", keywords: "ajuste sistema parametros", Icon: Settings },
  { name: "search", label: "Busca", keywords: "pesquisa lupa investigar", Icon: Search },
  { name: "bookmark", label: "Marcador", keywords: "salvar referencia", Icon: Bookmark },
  { name: "tag", label: "Etiqueta", keywords: "categoria label tag", Icon: Tag },
  { name: "award", label: "Entrega", keywords: "qualidade conquista aprovacao", Icon: Award },
  { name: "thumbs-up", label: "Aprovado", keywords: "positivo curtida ok", Icon: ThumbsUp },
  { name: "heart", label: "Favorito", keywords: "coracao preferencia", Icon: Heart },
  { name: "pin", label: "Fixar", keywords: "alfinete importante topo", Icon: Pin },
  { name: "git-branch", label: "Branch", keywords: "git codigo versao", Icon: GitBranch },
  { name: "git-pull-request", label: "Pull Request", keywords: "pr revisao merge", Icon: GitPullRequest },
  { name: "package", label: "Pacote", keywords: "entrega modulo release", Icon: Package },
  { name: "eye", label: "Revisão", keywords: "visualizar acompanhar validar", Icon: Eye },
];

const LUCIDE_BY_NAME = new Map<string, LucideCatalogEntry>(
  LUCIDE_ICON_CATALOG.map((item) => [item.name, item]),
);

export function plainDescriptionPreview(text: string): string {
  return text
    .replace(/\{color:#[0-9a-fA-F]{6}\}([\s\S]*?)\{\/color\}/g, "$1")
    .replace(/\{bg:#[0-9a-fA-F]{6}\}([\s\S]*?)\{\/bg\}/g, "$1")
    .replace(/:icon\[([a-z0-9-]+)\]:/g, "[$1]")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:#{1,3}\s+|>\s+|- \[[ xX]\]\s+|-\s+|\d+\.\s+|---+\s*$)/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\+\+([^+]+)\+\+/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function isSafeHref(raw: string, allowMailto = true): boolean {
  try {
    const parsed = new URL(raw, "https://sprintfy.local");
    return (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      (allowMailto && parsed.protocol === "mailto:")
    );
  } catch {
    return false;
  }
}

export function renderInlineTokens(text: string, keyPrefix = "in"): ReactNode[] {
  const tokenRegex =
    /(\{color:#[0-9a-fA-F]{6}\}[\s\S]*?\{\/color\}|\{bg:#[0-9a-fA-F]{6}\}[\s\S]*?\{\/bg\}|:icon\[[a-z0-9-]+\]:|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\+\+[^+\n]+\+\+|~~[^~\n]+~~)/g;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const k = `${keyPrefix}-${idx++}`;

    if (token.startsWith("{color:#")) {
      const hex = token.slice(7, 14);
      const inner = token.slice(15, -8);
      nodes.push(
        <span key={k} style={{ color: hex }}>
          {renderInlineTokens(inner, k)}
        </span>,
      );
    } else if (token.startsWith("{bg:#")) {
      const hex = token.slice(4, 11);
      const inner = token.slice(12, -5);
      nodes.push(
        <mark
          key={k}
          style={{
            backgroundColor: hex,
            color: "#0f172a",
            padding: "0 3px",
            borderRadius: 3,
          }}
        >
          {renderInlineTokens(inner, k)}
        </mark>,
      );
    } else if (token.startsWith(":icon[")) {
      const name = token.slice(6, -2);
      const entry = LUCIDE_BY_NAME.get(name);
      if (entry) {
        const IconComp = entry.Icon;
        nodes.push(
          <span
            key={k}
            role="img"
            className="jira-inline-lucide-icon"
            title={entry.label}
            aria-label={entry.label}
          >
            <IconComp size={15} aria-hidden="true" />
          </span>,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("![")) {
      const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      if (imgMatch && isSafeHref(imgMatch[2], false)) {
        nodes.push(
          <span key={k} className="jira-inline-image-wrap">
            <img
              className="jira-inline-image"
              src={imgMatch[2]}
              alt={imgMatch[1] || "Imagem da atividade"}
              loading="lazy"
            />
          </span>,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch && isSafeHref(linkMatch[2])) {
        nodes.push(
          <a key={k} href={linkMatch[2]} target="_blank" rel="noopener noreferrer">
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(linkMatch ? linkMatch[1] : token);
      }
    } else if (token.startsWith("`")) {
      nodes.push(<code key={k}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={k}>{renderInlineTokens(token.slice(2, -2), k)}</strong>);
    } else if (token.startsWith("*")) {
      nodes.push(<em key={k}>{renderInlineTokens(token.slice(1, -1), k)}</em>);
    } else if (token.startsWith("++")) {
      nodes.push(<u key={k}>{renderInlineTokens(token.slice(2, -2), k)}</u>);
    } else if (token.startsWith("~~")) {
      nodes.push(<s key={k}>{renderInlineTokens(token.slice(2, -2), k)}</s>);
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function isTableStart(lines: string[], idx: number): boolean {
  return (
    lines[idx].includes("|") &&
    idx + 1 < lines.length &&
    /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[idx + 1])
  );
}

export const JiraRichContent = memo(function JiraRichContent({
  text,
  placeholder,
}: {
  text?: string | null;
  placeholder?: string;
}) {
  const raw = (text ?? "").trim();
  if (!raw) {
    return placeholder ? <span className="jira-desc-placeholder">{placeholder}</span> : null;
  }

  const lines = raw.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre key={`code-${i}`}>
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} />);
      i += 1;
      continue;
    }

    if (line.startsWith("### ")) {
      blocks.push(<h3 key={`h3-${i}`}>{renderInlineTokens(line.slice(4), `h3-${i}`)}</h3>);
      i += 1;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(<h2 key={`h2-${i}`}>{renderInlineTokens(line.slice(3), `h2-${i}`)}</h2>);
      i += 1;
      continue;
    }
    if (line.startsWith("# ")) {
      blocks.push(<h1 key={`h1-${i}`}>{renderInlineTokens(line.slice(2), `h1-${i}`)}</h1>);
      i += 1;
      continue;
    }

    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        quoteLines.push(lines[i].slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote key={`q-${i}`}>
          {quoteLines.map((ql, idx) => (
            <div key={idx}>{renderInlineTokens(ql, `q-${i}-${idx}`)}</div>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (isTableStart(lines, i)) {
      const parseRow = (rowLine: string) =>
        rowLine.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        bodyRows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <table key={`tbl-${i}`}>
          <thead>
            <tr>
              {headers.map((h, hi) => (
                <th key={hi}>{renderInlineTokens(h, `th-${i}-${hi}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td key={ci}>{renderInlineTokens(cell, `td-${i}-${ri}-${ci}`)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }

    if (/^- \[[ xX]\] /.test(line)) {
      const items: { done: boolean; body: string }[] = [];
      while (i < lines.length && /^- \[[ xX]\] /.test(lines[i])) {
        const done = lines[i][3] === "x" || lines[i][3] === "X";
        items.push({ done, body: lines[i].slice(6) });
        i += 1;
      }
      blocks.push(
        <div key={`chk-${i}`} style={{ display: "grid", gap: 4 }}>
          {items.map((item, idx) => (
            <div key={idx} className="jira-rich-check-line">
              {item.done ? (
                <CheckSquare size={14} aria-hidden="true" style={{ color: "#16a34a" }} />
              ) : (
                <Square size={14} aria-hidden="true" style={{ color: "hsl(var(--muted-foreground))" }} />
              )}
              <span
                style={{
                  textDecoration: item.done ? "line-through" : "none",
                  opacity: item.done ? 0.72 : 1,
                }}
              >
                {renderInlineTokens(item.body, `chk-${i}-${idx}`)}
              </span>
            </div>
          ))}
        </div>,
      );
      continue;
    }

    if (line.startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith("- ") && !/^- \[[ xX]\] /.test(lines[i])) {
        items.push(lines[i].slice(2));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineTokens(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineTokens(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^---+$/.test(lines[i].trim()) &&
      !lines[i].startsWith("# ") &&
      !lines[i].startsWith("## ") &&
      !lines[i].startsWith("### ") &&
      !lines[i].startsWith("> ") &&
      !lines[i].startsWith("- ") &&
      !/^\d+\.\s/.test(lines[i]) &&
      !isTableStart(lines, i)
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`}>
        {paraLines.map((pl, idx) => (
          <span key={idx}>
            {idx > 0 && "\n"}
            {renderInlineTokens(pl, `p-${i}-${idx}`)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="jira-rich-content">{blocks}</div>;
});
