import {
  Bold,
  CheckSquare,
  ChevronDown,
  Code,
  Download,
  FileText,
  Italic,
  Link2,
  List,
  ListOrdered,
  Paperclip,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FocusEventHandler,
  type ReactNode,
  type RefObject,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { api, upload } from "./api";
import type { Run } from "./App";
import { HistoryTimeline } from "./HistoryTimeline";
import { formatTimestamp } from "./types";

export interface JiraChatComment {
  id: number;
  body: string;
  author_id: number;
  author_name?: string;
  author_role?: string;
  created_at: string;
}

export interface MentionPerson {
  id: number;
  name: string;
  photo_url?: string | null;
}

export function JiraRichTextarea({
  value,
  onChange,
  placeholder,
  rows = 4,
  maxLength = 10000,
  required = false,
  ariaLabel,
  name,
  onBlur,
  onOpenChecklist,
  onTriggerAttachment,
  footer,
  textareaRef: externalRef,
  autoFocus = false,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  required?: boolean;
  ariaLabel?: string;
  name?: string;
  onBlur?: FocusEventHandler<HTMLTextAreaElement>;
  onOpenChecklist?: () => void;
  onTriggerAttachment?: () => void;
  footer?: ReactNode;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  autoFocus?: boolean;
}) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = externalRef ?? internalRef;
  const [listMenuOpen, setListMenuOpen] = useState(false);
  const listMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!listMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (listMenuRef.current && !listMenuRef.current.contains(event.target as Node)) {
        setListMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [listMenuOpen]);

  const applyWrap = (before: string, after: string, fallbackText: string) => {
    const el = inputRef.current;
    if (!el) {
      onChange(`${value}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackText;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next.slice(0, maxLength));
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const insertLinePrefix = (prefix: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? value.length;
    const needsNewline = start > 0 && value[start - 1] !== "\n";
    const insertion = (needsNewline ? "\n" : "") + prefix;
    const next = value.slice(0, start) + insertion + value.slice(start);
    onChange(next.slice(0, maxLength));
    window.requestAnimationFrame(() => {
      el?.focus();
      const pos = start + insertion.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  return (
    <div className="jira-rich-box">
      <div className="jira-rich-toolbar" role="toolbar" aria-label="Formatação de texto">
        <button
          type="button"
          className="jira-rich-tool-btn"
          title="Negrito"
          aria-label="Negrito"
          onClick={() => applyWrap("**", "**", "texto em negrito")}
        >
          <Bold size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="jira-rich-tool-btn"
          title="Itálico"
          aria-label="Itálico"
          onClick={() => applyWrap("*", "*", "texto em itálico")}
        >
          <Italic size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="jira-rich-tool-btn"
          title="Código inline"
          aria-label="Código"
          onClick={() => applyWrap("`", "`", "código")}
        >
          <Code size={14} aria-hidden="true" />
        </button>
        <span className="jira-rich-sep" aria-hidden="true" />
        <div className="jira-rich-list-picker" ref={listMenuRef}>
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Listas e Lista de Tarefas"
            aria-label="Listas e Lista de Tarefas"
            aria-expanded={listMenuOpen}
            onClick={() => setListMenuOpen((open) => !open)}
          >
            <List size={14} aria-hidden="true" />
            <ChevronDown size={12} aria-hidden="true" />
          </button>
          {listMenuOpen && (
            <div className="jira-rich-dropdown" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setListMenuOpen(false);
                  insertLinePrefix("- ");
                }}
              >
                <List size={14} aria-hidden="true" /> Lista com marcadores
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setListMenuOpen(false);
                  insertLinePrefix("1. ");
                }}
              >
                <ListOrdered size={14} aria-hidden="true" /> Lista numerada
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setListMenuOpen(false);
                  if (onOpenChecklist) onOpenChecklist();
                  else insertLinePrefix("- [ ] ");
                }}
              >
                <CheckSquare size={14} aria-hidden="true" /> Lista de Tarefas
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="jira-rich-tool-btn"
          title="Inserir link"
          aria-label="Inserir link"
          onClick={() => applyWrap("[", "](https://)", "descrição do link")}
        >
          <Link2 size={14} aria-hidden="true" />
        </button>
        {onTriggerAttachment && (
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Anexar arquivo"
            aria-label="Anexar arquivo"
            onClick={onTriggerAttachment}
          >
            <Paperclip size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      <textarea
        ref={inputRef}
        name={name}
        className="jira-rich-textarea"
        rows={rows}
        maxLength={maxLength}
        required={required}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        autoFocus={autoFocus}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
      {footer}
    </div>
  );
}

export function JiraAttachmentsSection({
  taskId,
  readOnly = false,
  run,
  queuedFiles = [],
  onQueueFiles,
  onRemoveQueuedFile,
  fileInputRef,
  forceOpen = false,
}: {
  taskId: number | null;
  readOnly?: boolean;
  run?: Run;
  queuedFiles?: File[];
  onQueueFiles?: (files: File[]) => void;
  onRemoveQueuedFile?: (index: number) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  forceOpen?: boolean;
}) {
  const attachments = useQuery({
    queryKey: ["attachments", taskId],
    queryFn: () => api<{ id: number; name: string; size: number; created_at: string }[]>(`/tasks/${taskId}/attachments`),
    enabled: taskId !== null,
  });

  const existing = attachments.data ?? [];
  const hasItems = existing.length > 0 || queuedFiles.length > 0;

  return (
    <>
      <input
        ref={fileInputRef}
        className="visually-hidden"
        type="file"
        accept="application/pdf,image/png,image/jpeg,text/plain"
        multiple={taskId === null}
        aria-label="Selecionar anexo"
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          if (!picked.length) return;
          if (taskId === null) {
            onQueueFiles?.(picked);
          } else if (run) {
            void run(async () => {
              for (const file of picked) {
                await upload(`/tasks/${taskId}/attachments`, file);
              }
              await attachments.refetch();
            });
          }
          event.target.value = "";
        }}
      />
      {(forceOpen || hasItems) && (
        <section className="jira-section-card" aria-label="Anexos da atividade">
          <div className="jira-section-card-header">
            <h4>
              <Paperclip size={15} aria-hidden="true" /> Anexos ({taskId === null ? queuedFiles.length : existing.length})
            </h4>
            {!readOnly && (
              <button
                type="button"
                className="jira-quick-pill"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} aria-hidden="true" /> Carregar arquivo
              </button>
            )}
          </div>
          {taskId === null ? (
            queuedFiles.length > 0 ? (
              <ul className="jira-attachments-list">
                {queuedFiles.map((file, idx) => (
                  <li key={`${file.name}-${idx}`} className="jira-attachment-row">
                    <div className="jira-attachment-info">
                      <FileText size={14} aria-hidden="true" />
                      <strong>{file.name}</strong>
                      <small className="muted">{Math.ceil(file.size / 1024)} KiB · será enviado ao salvar</small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remover ${file.name}`}
                      onClick={() => onRemoveQueuedFile?.(idx)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <small className="muted">PDF, PNG, JPEG ou texto UTF-8. Até 5 MiB por arquivo.</small>
            )
          ) : existing.length > 0 ? (
            <ul className="jira-attachments-list">
              {existing.map((file) => (
                <li key={file.id} className="jira-attachment-row">
                  <div className="jira-attachment-info">
                    <FileText size={14} aria-hidden="true" />
                    <a href={`/api/v1/attachments/${file.id}`}>{file.name}</a>
                    <small className="muted">
                      {Math.ceil(file.size / 1024)} KiB · {formatTimestamp(file.created_at)}
                    </small>
                  </div>
                  <a className="jira-quick-pill" href={`/api/v1/attachments/${file.id}`} title="Baixar anexo">
                    <Download size={13} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <small className="muted">Nenhum arquivo anexado ainda (PDF, PNG, JPEG ou texto até 5 MiB).</small>
          )}
          {attachments.error && <p role="alert" className="rejection">{attachments.error.message}</p>}
        </section>
      )}
    </>
  );
}

export function JiraActivityFeed({
  taskId,
  canViewHistory,
  readOnly = false,
  run,
  pendingComments = [],
  onAddPendingComment,
  mentionPeople = [],
  avatarInitial,
  avatarColor,
  roleLabels,
}: {
  taskId: number | null;
  canViewHistory: boolean;
  readOnly?: boolean;
  run?: Run;
  pendingComments?: string[];
  onAddPendingComment?: (body: string) => void;
  mentionPeople?: MentionPerson[];
  avatarInitial: (name: string) => string;
  avatarColor: (seed: string) => string;
  roleLabels: Record<string, string>;
}) {
  const [filter, setFilter] = useState<"all" | "comments" | "history">("comments");
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const comments = useQuery({
    queryKey: ["comments", taskId],
    queryFn: () => api<JiraChatComment[]>(`/tasks/${taskId}/comments`),
    enabled: taskId !== null,
  });

  useEffect(() => {
    if (taskId === null || readOnly) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "m" && event.key !== "M") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      event.preventDefault();
      setComposing(true);
      window.requestAnimationFrame(() => composerRef.current?.focus());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [taskId, readOnly]);

  const handleSend = () => {
    const body = draft.trim();
    if (!body) return;
    if (taskId === null) {
      onAddPendingComment?.(body);
      setDraft("");
      setComposing(false);
      return;
    }
    if (!run) return;
    setDraft("");
    setComposing(false);
    void run(async () => {
      await api(`/tasks/${taskId}/comments`, "POST", { body });
      await comments.refetch();
    });
  };

  const quickMentions = mentionPeople.slice(0, 4);

  return (
    <section className="jira-activity-section" aria-label="Atividade e comentários">
      <div className="jira-activity-header">
        <h3>Atividade</h3>
        <span className="jira-activity-rule" aria-hidden="true" />
        <div className="jira-activity-pills" role="group" aria-label="Filtrar atividade">
          {taskId !== null && canViewHistory && (
            <button
              type="button"
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
            >
              Tudo
            </button>
          )}
          <button
            type="button"
            aria-pressed={filter === "comments"}
            onClick={() => setFilter("comments")}
          >
            Comentários
          </button>
          {taskId !== null && canViewHistory && (
            <button
              type="button"
              aria-pressed={filter === "history"}
              onClick={() => setFilter("history")}
            >
              Histórico
            </button>
          )}
        </div>
      </div>

      {filter !== "history" && !readOnly && (
        !composing ? (
          <button
            type="button"
            className="jira-comment-idle"
            onClick={() => {
              setComposing(true);
              window.requestAnimationFrame(() => composerRef.current?.focus());
            }}
          >
            <span>Faça um comentário ou pressione M</span>
            {taskId !== null && <kbd>M</kbd>}
          </button>
        ) : (
          <JiraRichTextarea
            textareaRef={composerRef}
            value={draft}
            onChange={setDraft}
            rows={3}
            maxLength={5000}
            ariaLabel="Escrever comentário"
            placeholder="Escreva um comentário e mencione alguém com @ se necessário…"
            autoFocus
            footer={
              <div className="jira-comment-composer-footer">
                <div className="jira-mention-strip">
                  {quickMentions.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      className="jira-mention-chip"
                      onClick={() => {
                        setDraft((prev) => `${prev ? prev.trimEnd() + " " : ""}@${person.name} `);
                        composerRef.current?.focus();
                      }}
                    >
                      {person.photo_url ? (
                        <img className="jira-comment-avatar sm" src={person.photo_url} alt="" />
                      ) : (
                        <span
                          className="jira-comment-avatar sm"
                          style={{ background: avatarColor(person.name) }}
                        >
                          {avatarInitial(person.name)}
                        </span>
                      )}
                      <span>{person.name.split(" ")[0]} +</span>
                    </button>
                  ))}
                </div>
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => {
                      setComposing(false);
                      setDraft("");
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={!draft.trim()}
                    onClick={handleSend}
                  >
                    <Send size={13} aria-hidden="true" /> Enviar
                  </button>
                </div>
              </div>
            }
          />
        )
      )}

      {filter !== "history" && (
        <div className="jira-comment-list">
          {taskId === null ? (
            pendingComments.length > 0 ? (
              pendingComments.map((msg, idx) => (
                <div key={idx} className="jira-comment-item">
                  <span className="jira-comment-avatar" style={{ background: "#1e3a8a" }}>
                    V
                  </span>
                  <div className="jira-comment-body">
                    <div className="jira-comment-meta">
                      <strong>Você</strong>
                      <span>será publicado ao salvar</span>
                    </div>
                    <p>{msg}</p>
                  </div>
                </div>
              ))
            ) : (
              <small className="muted">Adicione um comentário inicial que será salvo junto com a atividade.</small>
            )
          ) : comments.isPending ? (
            <p className="muted">Carregando comentários…</p>
          ) : comments.data && comments.data.length > 0 ? (
            comments.data.map((comment) => {
              const author = comment.author_name ?? `Usuário #${comment.author_id}`;
              const role = comment.author_role ? roleLabels[comment.author_role] ?? comment.author_role : "";
              return (
                <div key={comment.id} className="jira-comment-item">
                  <span className="jira-comment-avatar" style={{ background: avatarColor(author) }}>
                    {avatarInitial(author)}
                  </span>
                  <div className="jira-comment-body">
                    <div className="jira-comment-meta">
                      <strong>{author}</strong>
                      {role && <span>· {role}</span>}
                      <span>{formatTimestamp(comment.created_at)}</span>
                    </div>
                    <p>{comment.body}</p>
                  </div>
                </div>
              );
            })
          ) : (
            <small className="muted">Nenhum comentário ainda.</small>
          )}
        </div>
      )}

      {taskId !== null && canViewHistory && (filter === "history" || filter === "all") && (
        <HistoryTimeline identity={taskId} />
      )}
    </section>
  );
}
