import {
  Baseline,
  Bold,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Code,
  Download,
  Eye,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  MessageSquare,
  Mic,
  MicOff,
  Minus,
  Paperclip,
  Plus,
  Quote,
  Redo2,
  Send,
  Smile,
  Sparkles,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  Upload,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FocusEventHandler,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, download, upload } from "./api";
import type { Run } from "./App";
import { confirmAction } from "./confirmAction";
import { HistoryTimeline } from "./HistoryTimeline";
import { JiraRichContent, LUCIDE_ICON_CATALOG, plainDescriptionPreview } from "./richText";
import { useDismissiblePopover } from "./taskQueries";
import { formatTimestamp } from "./types";

export { JiraRichContent, LUCIDE_ICON_CATALOG, plainDescriptionPreview };

export interface JiraChatComment {
  id: number;
  body: string;
  author_id: number;
  author_name?: string;
  author_role?: string;
  author_photo_url?: string | null;
  created_at: string;
}

export interface QueuedMessage {
  id: string;
  body: string;
  created_at: string;
}

export interface MentionPerson {
  id: number;
  name: string;
  photo_url?: string | null;
}

const EMOJI_CATALOG = [
  "✅", "⚠️", "🚀", "💡", "📌", "🔥", "📊", "🎯",
  "🐛", "📝", "👍", "👏", "📎", "🔗", "🔒", "⏱️",
  "📅", "🧩", "🛠️", "✨", "📢", "📁", "🧾", "💬",
];

const TEXT_COLOR_SWATCHES = [
  { label: "Padrão", value: "" },
  { label: "Azul Sebrae", value: "#005EB8" },
  { label: "Vermelho", value: "#DC2626" },
  { label: "Verde", value: "#15803D" },
  { label: "Laranja", value: "#B45309" },
  { label: "Roxo", value: "#7C3AED" },
  { label: "Cinza", value: "#64748B" },
];

const BG_COLOR_SWATCHES = [
  { label: "Sem destaque", value: "" },
  { label: "Amarelo", value: "#FEF08A" },
  { label: "Azul claro", value: "#DBEAFE" },
  { label: "Verde claro", value: "#DCFCE7" },
  { label: "Rosa claro", value: "#FEE2E2" },
  { label: "Roxo claro", value: "#EDE9FE" },
];

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
]);

type BrowserSpeechResultItem = { transcript: string };
type BrowserSpeechResultList = ArrayLike<ArrayLike<BrowserSpeechResultItem>>;
type BrowserSpeechEvent = { results: BrowserSpeechResultList };
type BrowserSpeechInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type BrowserSpeechConstructor = new () => BrowserSpeechInstance;

function getSpeechRecognitionCtor(): BrowserSpeechConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & {
    SpeechRecognition?: BrowserSpeechConstructor;
    webkitSpeechRecognition?: BrowserSpeechConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

type ActivePopover =
  | null
  | "styles"
  | "format"
  | "list"
  | "color"
  | "image"
  | "icons"
  | "plus"
  | "link";

export function JiraRichTextarea({
  id,
  value,
  onChange,
  placeholder,
  rows = 4,
  maxLength = 10000,
  required = false,
  ariaLabel,
  name,
  onBlur,
  onTriggerAttachment,
  footer,
  footerLeft,
  enableVoiceInput = true,
  textareaRef: externalRef,
  autoFocus = false,
  resetKey,
}: {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  required?: boolean;
  ariaLabel?: string;
  name?: string;
  onBlur?: FocusEventHandler<HTMLTextAreaElement>;
  onTriggerAttachment?: () => void;
  footer?: ReactNode;
  footerLeft?: ReactNode;
  enableVoiceInput?: boolean;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  autoFocus?: boolean;
  resetKey?: string | number;
}) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = externalRef ?? internalRef;
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [popover, setPopover] = useState<ActivePopover>(null);
  const [previewMode, setPreviewMode] = useState(false);

  const [historyState, setHistoryState] = useState<{ stack: string[]; index: number }>({
    stack: [value],
    index: 0,
  });
  const skipHistoryRef = useRef(false);

  const [iconTab, setIconTab] = useState<"lucide" | "emoji">("lucide");
  const [iconSearch, setIconSearch] = useState("");
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkLabel, setLinkLabel] = useState("");
  const [imgUrl, setImgUrl] = useState("https://");
  const [imgAlt, setImgAlt] = useState("");

  const [recording, setRecording] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState("");
  const speechRef = useRef<BrowserSpeechInstance | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valueRef.current = value;
  onChangeRef.current = onChange;

  useEffect(() => {
    setHistoryState({ stack: [value], index: 0 });
    setPopover(null);
    setPreviewMode(false);
  }, [resetKey]);

  useEffect(() => {
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      return;
    }
    setHistoryState((prev) => {
      if (prev.stack[prev.index] === value) return prev;
      const nextStack = [...prev.stack.slice(0, prev.index + 1), value];
      if (nextStack.length > 60) nextStack.shift();
      return { stack: nextStack, index: nextStack.length - 1 };
    });
  }, [value]);

  useDismissiblePopover(toolbarRef, popover !== null, () => setPopover(null));

  useEffect(() => {
    return () => {
      if (speechRef.current) {
        speechRef.current.onresult = null;
        speechRef.current.onerror = null;
        speechRef.current.onend = null;
        speechRef.current.stop();
        speechRef.current = null;
      }
    };
  }, []);

  const commitValue = (nextRaw: string) => {
    onChangeRef.current(nextRaw.slice(0, maxLength));
  };

  const canUndo = historyState.index > 0;
  const canRedo = historyState.index < historyState.stack.length - 1;

  const handleUndo = () => {
    if (historyState.index <= 0) return;
    const nextIdx = historyState.index - 1;
    const targetValue = historyState.stack[nextIdx];
    skipHistoryRef.current = true;
    setHistoryState((prev) => ({ ...prev, index: nextIdx }));
    onChange(targetValue);
  };

  const handleRedo = () => {
    if (historyState.index >= historyState.stack.length - 1) return;
    const nextIdx = historyState.index + 1;
    const targetValue = historyState.stack[nextIdx];
    skipHistoryRef.current = true;
    setHistoryState((prev) => ({ ...prev, index: nextIdx }));
    onChange(targetValue);
  };

  const stripTagsFromSelection = (pattern: RegExp) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? 0;
    const end = el?.selectionEnd ?? value.length;
    if (start === end) {
      commitValue(value.replace(pattern, "$1"));
      return;
    }
    const cleaned = value.slice(start, end).replace(pattern, "$1");
    commitValue(value.slice(0, start) + cleaned + value.slice(end));
  };

  const applyWrap = (before: string, after: string, fallbackText: string) => {
    const el = inputRef.current;
    if (!el) {
      commitValue(`${value}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackText;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    commitValue(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const insertAtCursor = (snippet: string) => {
    const el = inputRef.current;
    const current = valueRef.current;
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? current.length;
    const next = current.slice(0, start) + snippet + current.slice(end);
    commitValue(next);
    window.requestAnimationFrame(() => {
      el?.focus();
      const pos = start + snippet.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  const insertLinePrefix = (prefix: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? value.length;
    const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const currentLine = value.slice(lineStart, start);
    if (!prefix) {
      const cleaned = currentLine.replace(/^(#{1,3}\s+|>\s+|- \[[ xX]\]\s+|- \s+|\d+\.\s+)/, "");
      commitValue(value.slice(0, lineStart) + cleaned + value.slice(start));
      return;
    }
    const needsNewline = start > 0 && value[start - 1] !== "\n" && currentLine.trim().length > 0;
    const insertion = (needsNewline ? "\n" : "") + prefix;
    commitValue(value.slice(0, start) + insertion + value.slice(start));
    window.requestAnimationFrame(() => {
      el?.focus();
      const pos = start + insertion.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  const toggleVoiceInput = () => {
    setVoiceMessage("");
    if (recording) {
      speechRef.current?.stop();
      setRecording(false);
      return;
    }
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setVoiceMessage("Ditado por voz não suportado neste navegador.");
      return;
    }
    try {
      const recognition = new SpeechCtor();
      recognition.lang = "pt-BR";
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const transcript = Array.from({ length: event.results.length })
          .map((_, idx) => event.results[idx]?.[0]?.transcript ?? "")
          .join(" ")
          .trim();
        if (transcript) {
          const cur = valueRef.current;
          const prefix = cur && !cur.endsWith(" ") && !cur.endsWith("\n") ? " " : "";
          insertAtCursor(prefix + transcript);
        }
      };
      recognition.onerror = () => {
        setRecording(false);
        setVoiceMessage("Não foi possível capturar o áudio.");
      };
      recognition.onend = () => {
        setRecording(false);
      };
      speechRef.current = recognition;
      recognition.start();
      setRecording(true);
    } catch {
      setRecording(false);
      setVoiceMessage("Falha ao iniciar o microfone.");
    }
  };

  const openLinkPopover = () => {
    const el = inputRef.current;
    const selected = el ? value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0) : "";
    setLinkLabel(selected);
    setLinkUrl("https://");
    setPopover((cur) => (cur === "link" ? null : "link"));
  };

  const handleTextareaKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;
    const key = event.key.toLowerCase();

    if (key === "b" && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      applyWrap("**", "**", "texto em negrito");
    } else if (key === "b" && event.altKey) {
      event.preventDefault();
      setPopover((cur) => (cur === "color" ? null : "color"));
    } else if (key === "i" && !event.shiftKey) {
      event.preventDefault();
      applyWrap("*", "*", "texto em itálico");
    } else if (key === "k" && !event.shiftKey) {
      event.preventDefault();
      openLinkPopover();
    } else if (key === "z" && !event.shiftKey) {
      if (canUndo) {
        event.preventDefault();
        handleUndo();
      }
    } else if ((key === "y" && !event.shiftKey) || (key === "z" && event.shiftKey)) {
      if (canRedo) {
        event.preventDefault();
        handleRedo();
      }
    } else if (event.shiftKey && event.key === "8") {
      event.preventDefault();
      insertLinePrefix("- ");
    } else if (event.shiftKey && event.key === "7") {
      event.preventDefault();
      insertLinePrefix("1. ");
    } else if (event.shiftKey && event.key === "6") {
      event.preventDefault();
      insertLinePrefix("- [ ] ");
    } else if (key === "m" && event.ctrlKey && !event.metaKey && enableVoiceInput) {
      event.preventDefault();
      toggleVoiceInput();
    }
  };

  const normalizedSearch = iconSearch.trim().toLowerCase();
  const filteredLucide =
    popover === "icons"
      ? LUCIDE_ICON_CATALOG.filter(
          (item) =>
            !normalizedSearch ||
            item.name.includes(normalizedSearch) ||
            item.label.toLowerCase().includes(normalizedSearch) ||
            item.keywords.includes(normalizedSearch),
        )
      : [];

  const togglePopover = (target: Exclude<ActivePopover, null>) =>
    setPopover((cur) => (cur === target ? null : target));

  const voiceButton = enableVoiceInput ? (
    <button
      type="button"
      className={`jira-mic-btn${recording ? " recording" : ""}`}
      title={recording ? "Parar entrada de voz (Ctrl+M)" : "Clique para iniciar a entrada de voz (Ctrl+M)"}
      aria-label={recording ? "Parar entrada de voz" : "Entrada de voz (Ctrl+M)"}
      aria-pressed={recording}
      onClick={toggleVoiceInput}
    >
      {recording ? <MicOff size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
      {recording && <span>Ouvindo…</span>}
    </button>
  ) : null;

  return (
    <div className="jira-rich-box">
      <div className="jira-rich-toolbar" ref={toolbarRef} role="toolbar" aria-label="Formatação de texto">
        <div className="jira-rich-list-picker">
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Estilos de texto"
            aria-label="Estilos de texto"
            aria-haspopup="menu"
            aria-expanded={popover === "styles"}
            disabled={previewMode}
            onClick={() => togglePopover("styles")}
          >
            <Type size={14} aria-hidden="true" />
            <ChevronDown size={11} aria-hidden="true" />
          </button>
          {popover === "styles" && (
            <div className="jira-rich-dropdown" role="menu">
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertLinePrefix(""); }}>
                <Type size={14} aria-hidden="true" /> Texto normal
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertLinePrefix("# "); }}>
                <Heading1 size={14} aria-hidden="true" /> Título 1
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertLinePrefix("## "); }}>
                <Heading2 size={14} aria-hidden="true" /> Título 2
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertLinePrefix("### "); }}>
                <Heading3 size={14} aria-hidden="true" /> Título 3
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertLinePrefix("> "); }}>
                <Quote size={14} aria-hidden="true" /> Citação
              </button>
            </div>
          )}
        </div>

        <div className="jira-rich-tool-combo">
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Negrito (Ctrl+B)"
            aria-label="Negrito"
            disabled={previewMode}
            onClick={() => applyWrap("**", "**", "texto em negrito")}
          >
            <Bold size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="jira-rich-tool-btn compact"
            title="Mais formatações"
            aria-label="Mais formatações"
            aria-haspopup="menu"
            aria-expanded={popover === "format"}
            disabled={previewMode}
            onClick={() => togglePopover("format")}
          >
            <ChevronDown size={11} aria-hidden="true" />
          </button>
          {popover === "format" && (
            <div className="jira-rich-dropdown" role="menu">
              <button type="button" role="menuitem" onClick={() => { setPopover(null); applyWrap("*", "*", "texto em itálico"); }}>
                <Italic size={14} aria-hidden="true" /> Itálico (Ctrl+I)
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); applyWrap("++", "++", "sublinhado"); }}>
                <Underline size={14} aria-hidden="true" /> Sublinhado
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); applyWrap("~~", "~~", "tachado"); }}>
                <Strikethrough size={14} aria-hidden="true" /> Tachado
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); applyWrap("`", "`", "código"); }}>
                <Code size={14} aria-hidden="true" /> Código inline
              </button>
            </div>
          )}
        </div>

        <div className="jira-rich-list-picker">
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Listas no texto"
            aria-label="Listas e marcadores"
            aria-haspopup="menu"
            aria-expanded={popover === "list"}
            disabled={previewMode}
            onClick={() => togglePopover("list")}
          >
            <List size={14} aria-hidden="true" />
            <ChevronDown size={11} aria-hidden="true" />
          </button>
          {popover === "list" && (
            <div className="jira-rich-dropdown" role="menu">
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertLinePrefix("- "); }}>
                <List size={14} aria-hidden="true" /> Lista com marcadores
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertLinePrefix("1. "); }}>
                <ListOrdered size={14} aria-hidden="true" /> Lista numerada
              </button>
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertLinePrefix("- [ ] "); }}>
                <CheckSquare size={14} aria-hidden="true" /> Checklist no texto (- [ ])
              </button>
            </div>
          )}
        </div>

        <div className="jira-rich-list-picker">
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Cor do texto e de destaque (Ctrl+Alt+B)"
            aria-label="Cor do texto e de destaque"
            aria-expanded={popover === "color"}
            disabled={previewMode}
            onClick={() => togglePopover("color")}
          >
            <Baseline size={14} aria-hidden="true" />
          </button>
          {popover === "color" && (
            <div className="jira-rich-popover" role="dialog" aria-label="Cores de texto e destaque">
              <span className="jira-color-section-title">Cor do texto</span>
              <div className="jira-swatch-grid">
                {TEXT_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.label}
                    type="button"
                    className="jira-swatch-btn"
                    title={swatch.label}
                    aria-label={`Cor do texto ${swatch.label}`}
                    style={{
                      background: swatch.value || "hsl(var(--background))",
                      color: swatch.value ? "#fff" : "hsl(var(--foreground))",
                    }}
                    onClick={() => {
                      setPopover(null);
                      if (swatch.value) applyWrap(`{color:${swatch.value}}`, "{/color}", "texto colorido");
                      else stripTagsFromSelection(/\{color:#[0-9a-fA-F]{6}\}([\s\S]*?)\{\/color\}/g);
                    }}
                  >
                    A
                  </button>
                ))}
              </div>
              <span className="jira-color-section-title">Cor de destaque</span>
              <div className="jira-swatch-grid">
                {BG_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.label}
                    type="button"
                    className="jira-swatch-btn"
                    title={swatch.label}
                    aria-label={`Destaque ${swatch.label}`}
                    style={{
                      background: swatch.value || "hsl(var(--background))",
                      color: swatch.value ? "#0f172a" : "hsl(var(--foreground))",
                    }}
                    onClick={() => {
                      setPopover(null);
                      if (swatch.value) applyWrap(`{bg:${swatch.value}}`, "{/bg}", "texto destacado");
                      else stripTagsFromSelection(/\{bg:#[0-9a-fA-F]{6}\}([\s\S]*?)\{\/bg\}/g);
                    }}
                  >
                    {swatch.value ? "H" : "∅"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <span className="jira-rich-sep" aria-hidden="true" />

        <div className="jira-rich-list-picker">
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Adicionar imagem por URL ou anexo"
            aria-label="Adicionar imagem ou arquivo"
            aria-expanded={popover === "image"}
            disabled={previewMode}
            onClick={() => togglePopover("image")}
          >
            <ImageIcon size={14} aria-hidden="true" />
          </button>
          {popover === "image" && (
            <div className="jira-rich-popover" role="dialog" aria-label="Inserir imagem">
              {onTriggerAttachment && (
                <button
                  type="button"
                  className="jira-quick-pill"
                  onClick={() => {
                    setPopover(null);
                    onTriggerAttachment();
                  }}
                >
                  <Upload size={13} aria-hidden="true" /> Carregar arquivo do computador
                </button>
              )}
              <div className="jira-popover-form">
                <label>
                  URL da imagem
                  <input value={imgUrl} onChange={(e) => setImgUrl(e.target.value)} placeholder="https://..." />
                </label>
                <label>
                  Descrição (alt)
                  <input value={imgAlt} onChange={(e) => setImgAlt(e.target.value)} placeholder="Captura da tela" />
                </label>
                <div className="jira-popover-actions">
                  <button type="button" onClick={() => setPopover(null)}>Cancelar</button>
                  <button
                    type="button"
                    className="primary"
                    disabled={!imgUrl.trim() || imgUrl.trim() === "https://"}
                    onClick={() => {
                      insertAtCursor(`![${imgAlt.trim() || "imagem"}](${imgUrl.trim()})`);
                      setPopover(null);
                      setImgUrl("https://");
                      setImgAlt("");
                    }}
                  >
                    Inserir
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="jira-rich-tool-btn"
          title="Trecho de código (```)"
          aria-label="Trecho de código"
          disabled={previewMode}
          onClick={() => applyWrap("\n```\n", "\n```\n", "código")}
        >
          <Code size={14} aria-hidden="true" />
        </button>

        <div className="jira-rich-list-picker">
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Inserir ícone Lucide ou Emoji (:)"
            aria-label="Inserir ícone Lucide ou Emoji"
            aria-expanded={popover === "icons"}
            disabled={previewMode}
            onClick={() => {
              setIconSearch("");
              togglePopover("icons");
            }}
          >
            <Smile size={14} aria-hidden="true" />
          </button>
          {popover === "icons" && (
            <div className="jira-rich-popover right" role="dialog" aria-label="Seletor de ícones Lucide e emojis">
              <div className="jira-picker-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={iconTab === "lucide"}
                  onClick={() => setIconTab("lucide")}
                >
                  <Sparkles size={12} aria-hidden="true" style={{ marginRight: 4 }} /> Ícones Lucide
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={iconTab === "emoji"}
                  onClick={() => setIconTab("emoji")}
                >
                  Emojis
                </button>
              </div>
              {iconTab === "lucide" ? (
                <>
                  <input
                    type="search"
                    aria-label="Buscar ícone Lucide"
                    className="jira-picker-search"
                    placeholder="Buscar ícone (ex.: foguete, bug, alerta)…"
                    value={iconSearch}
                    autoFocus
                    onChange={(e) => setIconSearch(e.target.value)}
                  />
                  <div className="jira-lucide-grid">
                    {filteredLucide.map(({ name: iconName, label, Icon }) => (
                      <button
                        key={iconName}
                        type="button"
                        className="jira-lucide-item"
                        title={`${label} (Lucide: ${iconName})`}
                        aria-label={`Inserir ícone ${label}`}
                        onClick={() => {
                          insertAtCursor(`:icon[${iconName}]: `);
                          setPopover(null);
                        }}
                      >
                        <Icon size={16} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                  <small className="muted">Biblioteca gratuita Lucide Icons ({filteredLucide.length} ícones).</small>
                </>
              ) : (
                <div className="jira-lucide-grid">
                  {EMOJI_CATALOG.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="jira-lucide-item"
                      aria-label={`Inserir emoji ${emoji}`}
                      onClick={() => {
                        insertAtCursor(`${emoji} `);
                        setPopover(null);
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="jira-rich-list-picker">
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Inserir elemento"
            aria-label="Inserir elemento"
            aria-haspopup="menu"
            aria-expanded={popover === "plus"}
            disabled={previewMode}
            onClick={() => togglePopover("plus")}
          >
            <Plus size={14} aria-hidden="true" />
          </button>
          {popover === "plus" && (
            <div className="jira-rich-dropdown" role="menu">
              <button type="button" role="menuitem" onClick={() => { setPopover(null); insertAtCursor("\n---\n"); }}>
                <Minus size={14} aria-hidden="true" /> Linha divisória
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPopover(null);
                  insertAtCursor("\n| Item | Status |\n| --- | --- |\n| Exemplo | Pendente |\n");
                }}
              >
                <Table2 size={14} aria-hidden="true" /> Tabela simples
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPopover(null);
                  const today = new Intl.DateTimeFormat("pt-BR").format(new Date());
                  insertAtCursor(`${today} `);
                }}
              >
                <Calendar size={14} aria-hidden="true" /> Data de hoje
              </button>
            </div>
          )}
        </div>

        <div className="jira-rich-list-picker">
          <button
            type="button"
            className="jira-rich-tool-btn"
            title="Link (Ctrl+K)"
            aria-label="Inserir link"
            aria-expanded={popover === "link"}
            disabled={previewMode}
            onClick={openLinkPopover}
          >
            <Link2 size={14} aria-hidden="true" />
          </button>
          {popover === "link" && (
            <div className="jira-rich-popover right" role="dialog" aria-label="Inserir link">
              <div className="jira-popover-form">
                <label>
                  URL
                  <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://..." autoFocus />
                </label>
                <label>
                  Texto exibido
                  <input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder="Descrição do link" />
                </label>
                <div className="jira-popover-actions">
                  <button type="button" onClick={() => setPopover(null)}>Cancelar</button>
                  <button
                    type="button"
                    className="primary"
                    disabled={!linkUrl.trim() || linkUrl.trim() === "https://"}
                    onClick={() => {
                      const label = linkLabel.trim() || linkUrl.trim();
                      insertAtCursor(`[${label}](${linkUrl.trim()})`);
                      setPopover(null);
                    }}
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <span className="jira-rich-sep" aria-hidden="true" />

        <button
          type="button"
          className="jira-rich-tool-btn"
          title="Desfazer (Ctrl+Z)"
          aria-label="Desfazer"
          disabled={!canUndo || previewMode}
          onClick={handleUndo}
        >
          <Undo2 size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="jira-rich-tool-btn"
          title="Refazer (Ctrl+Y)"
          aria-label="Refazer"
          disabled={!canRedo || previewMode}
          onClick={handleRedo}
        >
          <Redo2 size={14} aria-hidden="true" />
        </button>

        <div className="jira-rich-toolbar-end">
          {voiceButton}
          <button
            type="button"
            className="jira-rich-tool-btn"
            title={previewMode ? "Voltar à edição" : "Visualizar formatação e ícones"}
            aria-label={previewMode ? "Editar texto" : "Visualizar"}
            aria-pressed={previewMode}
            onClick={() => {
              setPopover(null);
              setPreviewMode((p) => !p);
            }}
          >
            <Eye size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {previewMode && (
        <div className="jira-rich-preview">
          <JiraRichContent text={value} placeholder={placeholder ?? "Nada digitado ainda."} />
        </div>
      )}
      <textarea
        id={id}
        ref={inputRef}
        name={name}
        className={previewMode ? "visually-hidden" : "jira-rich-textarea"}
        rows={rows}
        maxLength={maxLength}
        required={required}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        autoFocus={autoFocus}
        onBlur={onBlur}
        onKeyDown={handleTextareaKeyDown}
        onChange={(event) => commitValue(event.target.value)}
      />

      {(footer || footerLeft || voiceMessage) && (
        <div className="jira-comment-composer-footer">
          <div className="jira-mention-strip">
            {footerLeft}
            {voiceMessage && <span className="jira-voice-hint" role="status">{voiceMessage}</span>}
          </div>
          {footer && (
            <div className="actions" style={{ alignItems: "center" }}>
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface QueuedAttachment {
  id: string;
  file: File;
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
  onPickerCancel,
}: {
  taskId: number | null;
  readOnly?: boolean;
  run?: Run;
  queuedFiles?: QueuedAttachment[];
  onQueueFiles?: (files: File[]) => void;
  onRemoveQueuedFile?: (id: string) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  forceOpen?: boolean;
  onPickerCancel?: () => void;
}) {
  const queryClient = useQueryClient();
  const [localError, setLocalError] = useState("");
  const [uploading, setUploading] = useState(false);
  const onPickerCancelRef = useRef(onPickerCancel);
  onPickerCancelRef.current = onPickerCancel;

  useEffect(() => {
    const input = fileInputRef.current;
    if (!input) return;
    const handleCancel = (event: Event) => {
      event.stopPropagation();
      onPickerCancelRef.current?.();
    };
    input.addEventListener("cancel", handleCancel);
    return () => input.removeEventListener("cancel", handleCancel);
  }, [fileInputRef]);

  const attachments = useQuery({
    queryKey: ["attachments", taskId],
    queryFn: () =>
      api<{ id: number; name: string; size: number; created_at: string }[]>(
        `/tasks/${taskId}/attachments`,
      ),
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
        multiple
        aria-label="Selecionar anexo"
        onChange={(event) => {
          setLocalError("");
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (!picked.length) return;

          const validFiles: File[] = [];
          for (const file of picked) {
            if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
              setLocalError(`“${file.name}” excede o limite de 5 MiB ou está vazio.`);
              continue;
            }
            if (file.type && !ALLOWED_ATTACHMENT_TYPES.has(file.type)) {
              setLocalError(`Tipo não suportado para “${file.name}”. Envie PDF, PNG, JPEG ou TXT.`);
              continue;
            }
            validFiles.push(file);
          }
          if (!validFiles.length) return;

          if (taskId === null) {
            onQueueFiles?.(validFiles);
            return;
          }

          const performUpload = async () => {
            setUploading(true);
            try {
              for (const file of validFiles) {
                await upload(`/tasks/${taskId}/attachments`, file);
              }
              await attachments.refetch();
              await queryClient.invalidateQueries({ queryKey: ["audit", taskId] });
            } catch (err) {
              setLocalError((err as Error).message || "Falha ao enviar o anexo.");
            } finally {
              setUploading(false);
            }
          };

          if (run) {
            void run(performUpload).catch((err) =>
              setLocalError((err as Error).message || "Falha ao enviar o anexo."),
            );
          } else {
            void performUpload();
          }
        }}
      />
      {(forceOpen || hasItems || Boolean(localError)) && (
        <section className="jira-section-card" aria-label="Anexos da atividade">
          <div className="jira-section-card-header">
            <h4>
              <Paperclip size={15} aria-hidden="true" /> Anexos (
              {taskId === null ? queuedFiles.length : existing.length})
            </h4>
            {!readOnly && (
              <button
                type="button"
                className="jira-quick-pill"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} aria-hidden="true" /> {uploading ? "Enviando…" : "Carregar arquivo"}
              </button>
            )}
          </div>
          {localError && <p role="alert" className="jira-inline-error">{localError}</p>}
          {taskId === null ? (
            queuedFiles.length > 0 ? (
              <ul className="jira-attachments-list">
                {queuedFiles.map((entry) => (
                  <li key={entry.id} className="jira-attachment-row">
                    <div className="jira-attachment-info">
                      <FileText size={14} aria-hidden="true" />
                      <strong>{entry.file.name}</strong>
                      <small className="muted">
                        {Math.ceil(entry.file.size / 1024)} KiB · será enviado ao salvar
                      </small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remover ${entry.file.name}`}
                      onClick={() => onRemoveQueuedFile?.(entry.id)}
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
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        void download(`/attachments/${file.id}`, file.name).catch((err) =>
                          setLocalError((err as Error).message || "Não foi possível baixar o anexo."),
                        )
                      }
                    >
                      {file.name}
                    </button>
                    <small className="muted">
                      {Math.ceil(file.size / 1024)} KiB · {formatTimestamp(file.created_at)}
                    </small>
                  </div>
                  <div className="actions" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="jira-quick-pill"
                      title={`Baixar ${file.name}`}
                      aria-label={`Baixar ${file.name}`}
                      onClick={() =>
                        void download(`/attachments/${file.id}`, file.name).catch((err) =>
                          setLocalError((err as Error).message || "Não foi possível baixar o anexo."),
                        )
                      }
                    >
                      <Download size={13} aria-hidden="true" />
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Excluir anexo ${file.name}`}
                        title={`Excluir ${file.name}`}
                        onClick={async () => {
                          if (!await confirmAction(`Excluir o anexo “${file.name}”?`)) return;
                          setLocalError("");
                          try {
                            const exec = async () => {
                              await api(`/tasks/${taskId}/attachments/${file.id}`, "DELETE");
                              await attachments.refetch();
                            };
                            if (run) await run(exec, { rethrow: true });
                            else await exec();
                          } catch (err) {
                            setLocalError((err as Error).message || "Não foi possível excluir o anexo.");
                          }
                        }}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <small className="muted">Nenhum arquivo anexado ainda (PDF, PNG, JPEG ou texto até 5 MiB).</small>
          )}
          {attachments.error && (
            <p role="alert" className="jira-inline-error">{attachments.error.message}</p>
          )}
        </section>
      )}
    </>
  );
}

const CHAT_COLLAPSE_THRESHOLD = 3;

export function JiraActivityFeed({
  taskId,
  canViewHistory = false,
  readOnly = false,
  shortcutEnabled = true,
  run,
  mentionPeople = [],
  currentUser,
  queuedMessages = [],
  onQueueMessage,
  onRemoveQueuedMessage,
  draftValue,
  onDraftChange,
  avatarInitial,
  avatarColor,
  roleLabels,
}: {
  taskId: number | null;
  canViewHistory?: boolean;
  readOnly?: boolean;
  shortcutEnabled?: boolean;
  run?: Run;
  mentionPeople?: MentionPerson[];
  currentUser?: { name: string; photo_url?: string | null; role?: string };
  queuedMessages?: QueuedMessage[];
  onQueueMessage?: (body: string) => void;
  onRemoveQueuedMessage?: (id: string) => void;
  draftValue?: string;
  onDraftChange?: (next: string) => void;
  avatarInitial: (name: string) => string;
  avatarColor: (seed: string) => string;
  roleLabels: Record<string, string>;
}) {
  const [filter, setFilter] = useState<"all" | "comments" | "history">("comments");
  const [internalDraft, setInternalDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [showAllMessages, setShowAllMessages] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const isControlledDraft = draftValue !== undefined && onDraftChange !== undefined;
  const draft = isControlledDraft ? draftValue : internalDraft;
  const updateDraft = (updater: string | ((prev: string) => string)) => {
    const next = typeof updater === "function" ? updater(draft) : updater;
    if (isControlledDraft) onDraftChange(next);
    else setInternalDraft(next);
  };

  useEffect(() => {
    setFilter("comments");
    if (!isControlledDraft) setInternalDraft("");
    setSendError("");
    setShowAllMessages(false);
  }, [taskId, isControlledDraft]);

  const commentsQuery = useQuery({
    queryKey: ["comments", taskId],
    queryFn: () => api<JiraChatComment[]>(`/tasks/${taskId}/comments`),
    enabled: taskId !== null,
  });

  useEffect(() => {
    if (readOnly || !shortcutEnabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "m" && event.key !== "M") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      event.preventDefault();
      setFilter("comments");
      composerRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [readOnly, shortcutEnabled]);

  const handleSend = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSendError("");
    if (taskId === null) {
      onQueueMessage?.(body);
      updateDraft("");
      return;
    }
    setSending(true);
    try {
      const exec = async () => {
        await api(`/tasks/${taskId}/comments`, "POST", { body });
        await commentsQuery.refetch();
      };
      if (run) await run(exec, { rethrow: true });
      else await exec();
      updateDraft("");
    } catch (err) {
      setSendError((err as Error).message || "Não foi possível enviar a mensagem.");
    } finally {
      setSending(false);
    }
  };

  const quickMentions = mentionPeople.slice(0, 4);
  const messages =
    taskId !== null
      ? (commentsQuery.data ?? []).map((comment) => ({
          key: String(comment.id),
          queuedId: null as string | null,
          body: comment.body,
          authorName: comment.author_name ?? `Usuário #${comment.author_id}`,
          authorRole: comment.author_role ?? "",
          authorPhoto: comment.author_photo_url ?? null,
          timestampLabel: formatTimestamp(comment.created_at),
        }))
      : queuedMessages.map((entry) => ({
          key: entry.id,
          queuedId: entry.id,
          body: entry.body,
          authorName: currentUser?.name || "Você",
          authorRole: currentUser?.role ?? "",
          authorPhoto: currentUser?.photo_url ?? null,
          timestampLabel: "Será enviada ao salvar",
        }));

  const hiddenCount =
    !showAllMessages && messages.length > CHAT_COLLAPSE_THRESHOLD
      ? messages.length - CHAT_COLLAPSE_THRESHOLD
      : 0;
  const visibleMessages = hiddenCount > 0 ? messages.slice(-CHAT_COLLAPSE_THRESHOLD) : messages;

  return (
    <section className="jira-activity-section" aria-label="Mensagens da atividade">
      <div className="jira-activity-header">
        <h3>
          <MessageSquare size={15} aria-hidden="true" style={{ verticalAlign: "-2px", marginRight: 6 }} />
          Mensagens{messages.length > 0 ? ` (${messages.length})` : ""}
        </h3>
        <span className="jira-activity-rule" aria-hidden="true" />
        {taskId !== null && canViewHistory && (
          <div className="jira-activity-pills" role="group" aria-label="Filtrar mensagens e histórico">
            <button type="button" aria-pressed={filter === "comments"} onClick={() => setFilter("comments")}>
              Mensagens
            </button>
            <button type="button" aria-pressed={filter === "history"} onClick={() => setFilter("history")}>
              Histórico
            </button>
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              Tudo
            </button>
          </div>
        )}
      </div>

      {filter !== "history" && (
        <div className="jira-chat-thread">
          {taskId !== null && commentsQuery.isPending ? (
            <p className="muted">Carregando mensagens…</p>
          ) : taskId !== null && commentsQuery.isError ? (
            <p role="alert" className="jira-inline-error">
              {(commentsQuery.error as Error)?.message || "Não foi possível carregar as mensagens."}
            </p>
          ) : messages.length > 0 ? (
            <>
              {messages.length > CHAT_COLLAPSE_THRESHOLD && (
                <button
                  type="button"
                  className="jira-chat-collapse-btn"
                  aria-expanded={showAllMessages}
                  onClick={() => setShowAllMessages((prev) => !prev)}
                >
                  {showAllMessages ? (
                    <>
                      <ChevronUp size={14} aria-hidden="true" /> Recolher mensagens anteriores
                    </>
                  ) : (
                    <>
                      <ChevronDown size={14} aria-hidden="true" />{" "}
                      Mostrar {hiddenCount}{" "}
                      {hiddenCount === 1 ? "mensagem anterior" : "mensagens anteriores"}
                    </>
                  )}
                </button>
              )}
              <div className="jira-comment-list">
                {visibleMessages.map((msg) => {
                  const role = msg.authorRole ? roleLabels[msg.authorRole] ?? msg.authorRole : "";
                  return (
                    <div key={msg.key} className="jira-comment-item">
                      {msg.authorPhoto ? (
                        <img
                          className="jira-comment-avatar"
                          src={msg.authorPhoto}
                          alt={msg.authorName}
                        />
                      ) : (
                        <span
                          className="jira-comment-avatar"
                          style={{ background: avatarColor(msg.authorName) }}
                          aria-hidden="true"
                        >
                          {avatarInitial(msg.authorName)}
                        </span>
                      )}
                      <div className="jira-comment-body">
                        <div className="jira-comment-meta">
                          <strong>{msg.authorName}</strong>
                          {role && <span>· {role}</span>}
                          <span>{msg.timestampLabel}</span>
                          {msg.queuedId && onRemoveQueuedMessage && (
                            <button
                              type="button"
                              className="icon-button"
                              style={{ marginLeft: "auto" }}
                              aria-label="Remover mensagem da fila"
                              onClick={() => onRemoveQueuedMessage(msg.queuedId!)}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <JiraRichContent text={msg.body} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <small className="muted">Nenhuma mensagem ainda. Inicie a conversa abaixo.</small>
          )}
        </div>
      )}

      {filter !== "history" && !readOnly && (
        <div className="jira-chat-composer">
          {sendError && (
            <p role="alert" className="jira-inline-error" style={{ margin: "8px 10px 0" }}>
              {sendError}
            </p>
          )}
          <textarea
            ref={composerRef}
            rows={2}
            maxLength={5000}
            aria-label="Escrever mensagem"
            placeholder="Escreva uma mensagem no chat… (Ctrl+Enter para enviar)"
            value={draft}
            onChange={(event) => updateDraft(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                void handleSend();
              }
            }}
          />
          <div className="jira-comment-composer-footer">
            <div className="jira-mention-strip">
              {quickMentions.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  className="jira-mention-chip"
                  onClick={() => {
                    updateDraft((prev) => `${prev ? prev.trimEnd() + " " : ""}@${person.name} `);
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
            <div className="actions" style={{ alignItems: "center" }}>
              {draft.trim() && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    updateDraft("");
                    setSendError("");
                  }}
                >
                  Limpar
                </button>
              )}
              <button
                type="button"
                className="primary"
                disabled={!draft.trim() || sending}
                onClick={() => void handleSend()}
              >
                <Send size={13} aria-hidden="true" /> {sending ? "Enviando…" : "Enviar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {taskId !== null && canViewHistory && (filter === "history" || filter === "all") && (
        <HistoryTimeline identity={taskId} />
      )}
    </section>
  );
}
