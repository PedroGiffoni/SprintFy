import { WorkspaceSync } from "./WorkspaceSync";
import { ROLE_LABELS as roleNames } from "./accessLabels";
import { confirmAction } from "./confirmAction";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  ListTodo,
  CalendarRange,
  Columns3,
  UsersRound,
  ChartNoAxesCombined,
  Settings2,
  ClipboardCheck,
  Menu,
  X,
  Moon,
  Sun,
  LogOut,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Layers3,
  ShieldCheck,
  ChevronRight,
  Bell,
  Zap,
  ChevronDown,
  UserRound,
  Camera,
  PanelsTopLeft,
} from "lucide-react";
import { activityLabel, type Account } from "./types";
import { useTheme } from "./useTheme";
import { SprintfyLogo } from "./SprintfyLogo";
import { api, uploadImage } from "./api";
import { pushEndpointDigest, vapidKeyToUint8Array } from "./push";

type Notice = { id: number; task_id: number; activity_number?: number; task_title: string; action: string; source_label?: string | null; actor: string; created_at: string; read: boolean };
type NotificationPreferences = { email: string; email_enabled: boolean; email_delivery_configured: boolean };
type PushConfiguration = { available: boolean; public_key: string | null; device_count: number; device_limit: number; active_on_this_browser: boolean };
type UserProfile = { username: string; display_name: string; contact_email: string; contact_phone: string; photo_url: string | null };
const actionLabels: Record<string, string> = {
  status_changed: "alterou a etapa",
  hours_submitted: "enviou horas",
  hours_approved: "aprovou as horas",
  hours_rejected: "rejeitou as horas",
  task_updated: "atualizou a atividade",
  task_created: "criou a atividade",
  watch_started: "começou a acompanhar",
  watch_stopped: "parou de acompanhar",
  hours_decided: "registrou uma decisão sobre as horas",
  dependency_added: "adicionou uma dependência",
  dependency_removed: "removeu uma dependência",
  schedule_changed: "alterou o planejamento",
  archived: "arquivou a atividade",
  filter_match: "encontrou uma nova atividade no filtro salvo",
};

function Navigation({
  account,
  collapsed = false,
  configurationOpen,
  toggleConfiguration,
  onNavigate,
}: {
  account: Account;
  collapsed?: boolean;
  configurationOpen: boolean;
  toggleConfiguration: () => void;
  onNavigate?: () => void;
}) {
  const [search, setSearch] = useState("");
  const location = useLocation();
  const items = [
    {
      to: "/",
      label: "Visão geral",
      icon: LayoutDashboard,
      group: "Operação",
      visible: true,
    },
    {
      to: "/sprints",
      label: "Configuração de Sprints",
      icon: CalendarRange,
      group: "Operação",
      visible: true,
    },
    {
      to: "/planos",
      label: "Kanban",
      icon: Columns3,
      group: "Operação",
      visible: true,
    },
    {
      to: "/backlog",
      label: "Minhas tarefas",
      icon: ListTodo,
      group: "Operação",
      visible: account.role === "supplier",
    },
    {
      to: "/planejamento",
      label: "Automações",
      icon: Zap,
      group: "Configuração",
      visible: account.role !== "supplier",
    },
    {
      to: "/os",
      label: "O.S.",
      icon: ClipboardCheck,
      group: "Gestão",
      visible: account.role === "admin",
    },
    {
      to: "/catalogo-de-servicos",
      label: "Catálogo de serviços",
      icon: ListTodo,
      group: "Gestão",
      visible: account.role === "admin",
    },
    {
      to: "/projetos",
      label: "Projetos",
      icon: Layers3,
      group: "Gestão",
      visible: account.role === "admin",
    },
    {
      to: "/profissionais",
      label: "Profissionais",
      icon: UsersRound,
      group: "Gestão",
      visible: account.role === "admin",
    },
    {
      to: "/relatorios",
      label: "Relatórios",
      icon: ChartNoAxesCombined,
      group: "Gestão",
      visible: account.role !== "supplier",
    },
    {
      to: "/administracao",
      label: "Administração e permissões",
      icon: Settings2,
      group: "Configuração",
      visible: account.permissions.includes("manage_users"),
    },
    {
      to: "/quadros",
      label: "Quadros e acessos",
      icon: PanelsTopLeft,
      group: "Configuração",
      visible: account.role === "admin" || account.role === "manager",
    },
  ].filter(
    (item) =>
      item.visible &&
      item.label
        .toLocaleLowerCase("pt-BR")
        .includes(search.toLocaleLowerCase("pt-BR")),
  );
  return (
    <>
      {!collapsed && (
        <div className="sidebar-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar no menu"
            placeholder="Buscar no menu"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      )}
      <nav aria-label="Menu principal">
        {["Operação", "Gestão", "Configuração"].map((group) => {
          const links = items.filter((item) => item.group === group);
          if (!links.length) return null;
          return <div className="nav-group" key={group}>
            {group === "Configuração" ? <button type="button" className="nav-group-toggle" aria-expanded={configurationOpen} aria-label={collapsed ? "Configuração" : undefined} title={collapsed ? "Configuração" : undefined} onClick={toggleConfiguration}>
              <Settings2 size={20} aria-hidden="true" />
              <span className={collapsed ? "sr-only" : ""}>Configuração</span>
              <ChevronDown className={`nav-group-chevron${configurationOpen ? " open" : ""}`} size={16} aria-hidden="true" />
            </button> : !collapsed && <p className="nav-group-label">{group}</p>}
            <div hidden={group === "Configuração" && !configurationOpen}>
              {links.map(({ to, label, icon: Icon }) => (
                <NavLink
                  end={to === "/"}
                  key={to}
                  to={to}
                  className={({ isActive }) => {
                    if (to === "/planos") {
                      return location.pathname === "/planos" || location.pathname.startsWith("/planos/") || location.pathname === "/kanban"
                        ? "active"
                        : undefined;
                    }
                    return isActive ? "active" : undefined;
                  }}
                  onClick={onNavigate}
                  title={collapsed ? label : undefined}
                  aria-label={collapsed ? label : undefined}
                >
                  <Icon size={20} aria-hidden="true" />
                  <span className={collapsed ? "sr-only" : ""}>{label}</span>
                  <ChevronRight className="nav-arrow" size={14} aria-hidden="true" />
                </NavLink>
              ))}
            </div>
          </div>;
        })}
        {items.length === 0 && (
          <p className="sidebar-empty">Nenhuma página encontrada.</p>
        )}
      </nav>
    </>
  );
}
export function AppShell({
  account,
  busy,
  onLogout,
  children,
}: {
  account: Account;
  busy: boolean;
  onLogout: () => void;
  children: ReactNode;
}) {
  const [dark, toggleTheme] = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [configurationOpen, setConfigurationOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const queryClient = useQueryClient();
  const [profileDraft, setProfileDraft] = useState({ display_name: "", contact_email: "", contact_phone: "" });
  const [profileError, setProfileError] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences | null>(null);
  const [notificationPreferencesError, setNotificationPreferencesError] = useState("");
  const [notificationPreferencesSaved, setNotificationPreferencesSaved] = useState(false);
  const [pushConfiguration, setPushConfiguration] = useState<PushConfiguration | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const drawer = useRef<HTMLDialogElement>(null);
  const profileDialog = useRef<HTMLDialogElement>(null);
  const profileMenu = useRef<HTMLDivElement>(null);
  const noticesRef = useRef<HTMLElement>(null);
  const noticesTrigger = useRef<HTMLButtonElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const location = useLocation();
  useEffect(() => {
    let active = true;
    const load = () => api<Notice[]>("/notifications?limit=30").then((rows) => { if (active) setNotices(rows); }).catch(() => {});
    void load();
    void api<NotificationPreferences>("/me/notification-preferences").then((value) => { if (active) setNotificationPreferences(value); }).catch(() => {});
    void (async () => {
      try {
        let config = await api<PushConfiguration>("/me/push-configuration");
        if (config.available && window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && Notification.permission === "granted") {
          const registration = await navigator.serviceWorker.register("/push-worker.js");
          const subscription = await registration.pushManager.getSubscription();
          if (subscription) {
            const digest = await pushEndpointDigest(subscription.endpoint);
            config = await api<PushConfiguration>(`/me/push-configuration?endpoint_identity=${digest}`);
          }
        }
        if (active) {
          setPushConfiguration(config);
          setPushEnabled(config.active_on_this_browser);
        }
      } catch {
        if (active) setPushConfiguration(null);
      }
    })();
    const timer = window.setInterval(load, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    let active = true;
    void api<UserProfile>("/me/profile").then((value) => {
      if (!active) return;
      setProfile(value);
      setProfileDraft({ display_name: value.display_name, contact_email: value.contact_email, contact_phone: value.contact_phone });
    }).catch(() => {});
    return () => { active = false; };
  }, [account.id]);
  useEffect(() => {
    if (location.pathname === "/planejamento" || location.pathname === "/administracao" || location.pathname === "/quadros") setConfigurationOpen(true);
  }, [location.pathname]);
  useEffect(() => {
    const element = profileDialog.current;
    if (!element || !profileOpen) return;
    const previous = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    if (!element.open) element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      if (element.open) element.close();
      document.body.style.overflow = prevOverflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [profileOpen]);
  useEffect(() => {
    if (!noticesOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !noticesRef.current?.contains(event.target) &&
        !noticesTrigger.current?.contains(event.target)
      ) {
        setNoticesOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNoticesOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [noticesOpen]);
  useEffect(() => {
    if (!profileMenuOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !profileMenu.current?.contains(event.target)) setProfileMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileMenuOpen]);
  const loadNotices = () => {
    setNoticesOpen((open) => {
      const next = !open;
      if (next) {
        void api<Notice[]>("/notifications?limit=30").then(setNotices).catch(() => {});
      }
      return next;
    });
  };
  const saveNotificationPreferences = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!notificationPreferences) return;
    setNotificationPreferencesError("");
    setNotificationPreferencesSaved(false);
    try {
      const saved = await api<NotificationPreferences>("/me/notification-preferences", "PUT", {
        email: notificationPreferences.email || null,
        email_enabled: notificationPreferences.email_enabled,
      });
      setNotificationPreferences(saved);
      setNotificationPreferencesSaved(true);
    } catch (error) {
      setNotificationPreferencesError(error instanceof Error ? error.message : "Não foi possível salvar as preferências.");
    }
  };
  const [credentialNotice, setCredentialNotice] = useState<{ message: string; error?: boolean }>();
  const changeCredentials = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setProfileBusy(true);
    setCredentialNotice(undefined);
    try {
      const saved = await api<UserProfile>("/me/credentials", "PUT", {
        username: values.get("username"),
        current_password: values.get("current_password"),
        new_password: values.get("new_password") || null,
      });
      form.reset();
      setProfile(saved);
      setCredentialNotice({ message: "Dados de acesso atualizados." });
    } catch (error) {
      setCredentialNotice({ message: error instanceof Error ? error.message : "Falha ao atualizar o acesso.", error: true });
    } finally {
      setProfileBusy(false);
    }
  };
  const openProfile = () => {
    setCredentialNotice(undefined);
    setProfileDraft({
      display_name: profile?.display_name ?? "",
      contact_email: profile?.contact_email ?? "",
      contact_phone: profile?.contact_phone ?? "",
    });
    setProfileError("");
    setProfileSaved(false);
    setProfileOpen(true);
    setProfileMenuOpen(false);
  };
  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileBusy(true);
    setProfileError("");
    setProfileSaved(false);
    try {
      const saved = await api<UserProfile>("/me/profile", "PUT", profileDraft);
      setProfile(saved);
      setProfileDraft({ display_name: saved.display_name, contact_email: saved.contact_email, contact_phone: saved.contact_phone });
      setProfileSaved(true);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Não foi possível salvar o perfil.");
    } finally {
      setProfileBusy(false);
    }
  };
  const updateProfilePhoto = async (file: File) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setProfileError("Escolha uma imagem JPG, PNG ou WebP.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setProfileError("A foto deve ter até 2 MiB.");
      return;
    }
    setProfileBusy(true);
    setProfileError("");
    setProfileSaved(false);
    try {
      const saved = await uploadImage("/me/profile/photo", file) as UserProfile;
      setProfile(saved);
      setProfileDraft({ display_name: saved.display_name, contact_email: saved.contact_email, contact_phone: saved.contact_phone });
      setProfileSaved(true);
      void queryClient.invalidateQueries({ queryKey: ["board"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["board-suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["assignable-board-suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["task"] });
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Não foi possível atualizar a foto.");
    } finally {
      setProfileBusy(false);
    }
  };
  const removeProfilePhoto = async () => {
    setProfileBusy(true);
    setProfileError("");
    setProfileSaved(false);
    try {
      const saved = await api<UserProfile>("/me/profile/photo", "DELETE");
      setProfile(saved);
      setProfileSaved(true);
      void queryClient.invalidateQueries({ queryKey: ["board"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["board-suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["assignable-board-suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["task"] });
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Não foi possível remover a foto.");
    } finally {
      setProfileBusy(false);
    }
  };
  const togglePushNotifications = async () => {
    if (!pushConfiguration?.available || !pushConfiguration.public_key) return;
    setPushBusy(true);
    setPushError("");
    try {
      if (!window.isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("Este navegador precisa de HTTPS e suporte a notificações push.");
      }
      const registration = await navigator.serviceWorker.register("/push-worker.js");
      let subscription = await registration.pushManager.getSubscription();
      if (pushEnabled) {
        if (subscription) {
          const digest = await pushEndpointDigest(subscription.endpoint);
          await api(`/me/push-subscriptions/${digest}`, "DELETE");
          await subscription.unsubscribe();
        }
        setPushEnabled(false);
        setPushConfiguration((current) => current ? { ...current, active_on_this_browser: false, device_count: Math.max(0, current.device_count - 1) } : current);
      } else {
        if (Notification.permission !== "granted") {
          const permission = await Notification.requestPermission();
          if (permission !== "granted") throw new Error("Permita notificações neste navegador para ativar o push.");
        }
        subscription ??= await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKeyToUint8Array(pushConfiguration.public_key),
        });
        const saved = await api<{ device_count: number }>("/me/push-subscriptions", "POST", subscription.toJSON());
        setPushEnabled(true);
        setPushConfiguration((current) => current ? { ...current, active_on_this_browser: true, device_count: saved.device_count } : current);
      }
    } catch (error) {
      setPushError(error instanceof Error ? error.message : "Não foi possível atualizar as notificações push.");
    } finally {
      setPushBusy(false);
    }
  };
  const revokeAllPushNotifications = async () => {
    if (!await confirmAction("Remover notificações push de todos os seus dispositivos?")) return;
    setPushBusy(true);
    setPushError("");
    try {
      await api("/me/push-subscriptions", "DELETE");
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = await registration?.pushManager.getSubscription();
        await subscription?.unsubscribe();
      }
      setPushEnabled(false);
      setPushConfiguration((current) => current ? { ...current, device_count: 0, active_on_this_browser: false } : current);
    } catch (error) {
      setPushError(error instanceof Error ? error.message : "Não foi possível remover os dispositivos push.");
    } finally {
      setPushBusy(false);
    }
  };
  useEffect(() => {
    const element = drawer.current!;
    if (menuOpen && !element.open) element.showModal();
    if (!menuOpen && element.open) element.close();
  }, [menuOpen]);
  return (
    <div className="shell" data-collapsed={collapsed} aria-busy={busy}>
      <WorkspaceSync account={account} />
      <a className="skip-link" href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className="institutional-header">
        <div className="institutional-brand">
          <button
            className="header-icon mobile-menu-trigger"
            aria-label="Abrir menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={22} aria-hidden="true" />
          </button>
          <NavLink
            to="/"
            className="official-logo"
            aria-label="Sebrae página inicial"
          >
            <img
              src="/marca/sebrae-white.svg"
              alt="Sebrae"
              width="100"
              height="56"
            />
          </NavLink>
          <div className="header-product">
            <SprintfyLogo width={112} onColor />
          </div>
        </div>
        <div className="header-actions">
          <button className="header-icon" aria-label={dark ? "Ativar modo claro" : "Ativar modo escuro"} title={dark ? "Ativar modo claro" : "Ativar modo escuro"} onClick={toggleTheme}>
            {dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
          </button>
          <button ref={noticesTrigger} className="header-icon notification-trigger" aria-label={`Notificações, ${notices.filter((notice) => !notice.read).length} não lidas`} aria-expanded={noticesOpen} onClick={loadNotices}>
            <Bell size={20} aria-hidden="true" />
            {notices.some((notice) => !notice.read) && <span className="notification-count">{notices.filter((notice) => !notice.read).length}</span>}
          </button>
          <div className="profile-menu-container" ref={profileMenu}>
            <button className="header-account-trigger" aria-haspopup="menu" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)}>
              {profile?.photo_url ? <img className="avatar-photo" src={profile.photo_url} alt="" /> : <span className="avatar">{((profile?.display_name || profile?.username || account.username).trim()[0] || "?").toUpperCase()}</span>}
              <span className="header-account-text">
                <strong>{profile?.display_name || profile?.username || account.username}</strong>
                <small>{profile?.contact_email || roleNames[account.role]}</small>
              </span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            {profileMenuOpen && <div className="profile-dropdown" role="menu" aria-label="Menu do perfil">
              <div className="profile-dropdown-head">
                {profile?.photo_url ? <img className="avatar-photo" src={profile.photo_url} alt="" /> : <span className="avatar">{((profile?.display_name || profile?.username || account.username).trim()[0] || "?").toUpperCase()}</span>}
                <div><strong>{profile?.display_name || profile?.username || account.username}</strong><small>{profile?.contact_email || roleNames[account.role]}</small></div>
              </div>
              <button role="menuitem" onClick={openProfile}><UserRound size={18} aria-hidden="true" /> Editar perfil</button>
              <hr />
              <button role="menuitem" onClick={onLogout} disabled={busy}><LogOut size={18} aria-hidden="true" /> Sair</button>
            </div>}
          </div>
        </div>
      </header>
      {noticesOpen && <section ref={noticesRef} className="notification-popover" aria-label="Notificações">
        <div className="section-title"><strong>Notificações</strong><button onClick={() => setNoticesOpen(false)}>Fechar</button></div>
        {notices.length === 0 ? <p className="muted">Você ainda não tem notificações.</p> : notices.map((notice) => <article className={notice.read ? "notice read" : "notice"} key={notice.id}>
          <div><strong>{activityLabel(notice.activity_number)} · {notice.task_title}</strong><p>{notice.actor} {actionLabels[notice.action] ?? "registrou uma atualização"}{notice.action === "filter_match" && notice.source_label ? ` “${notice.source_label}”` : ""}.</p><small>{new Date(notice.created_at).toLocaleString("pt-BR")}</small></div>
          {!notice.read && <button onClick={() => api(`/notifications/${notice.id}/read`, "PUT").then(() => setNotices((current) => current.map((row) => row.id === notice.id ? { ...row, read: true } : row))).catch(() => {})}>Marcar como lida</button>}
        </article>)}
        <form className="notification-email-preferences" onSubmit={(event) => void saveNotificationPreferences(event)}>
          <strong>Receber avisos por e-mail</strong>
          <label className="field-label">Seu e-mail<input type="email" maxLength={254} autoComplete="email" value={notificationPreferences?.email ?? ""} disabled={!notificationPreferences} onChange={(event) => { setNotificationPreferences((current) => current ? { ...current, email: event.target.value } : current); setNotificationPreferencesSaved(false); }} placeholder="nome@empresa.com.br" /></label>
          <label className="notification-email-toggle"><input type="checkbox" checked={notificationPreferences?.email_enabled ?? false} disabled={!notificationPreferences?.email_delivery_configured && !notificationPreferences?.email_enabled} onChange={(event) => { setNotificationPreferences((current) => current ? { ...current, email_enabled: event.target.checked } : current); setNotificationPreferencesSaved(false); }} /> Ativar notificações por e-mail</label>
          <small className="muted">O e-mail contém apenas um aviso genérico e um link para entrar na aplicação. Os detalhes do card aparecem depois do login, conforme suas permissões.{notificationPreferences && !notificationPreferences.email_delivery_configured ? " O envio ainda não foi configurado neste ambiente." : ""}</small>
          {notificationPreferencesError && <small className="rejection" role="alert">{notificationPreferencesError}</small>}
          {notificationPreferencesSaved && <small className="success-message" role="status">Preferências salvas.</small>}
          <button type="submit" disabled={!notificationPreferences}>Salvar preferências</button>
        </form>
        <section className="notification-push-preferences" aria-label="Notificações push">
          <strong>Notificações neste navegador</strong>
          <small className="muted">{pushConfiguration?.available ? `${pushConfiguration.device_count} de ${pushConfiguration.device_limit} dispositivos configurados.` : "Push indisponível neste ambiente até que as chaves VAPID sejam configuradas."} Os avisos são genéricos e não mostram dados do card.</small>
          {pushError && <small className="rejection" role="alert">{pushError}</small>}
          <button type="button" disabled={!pushConfiguration?.available || pushBusy} onClick={() => void togglePushNotifications()}>{pushBusy ? "Atualizando…" : pushEnabled ? "Desativar neste navegador" : "Ativar neste navegador"}</button>
          {(pushConfiguration?.device_count ?? 0) > 0 && <button type="button" disabled={pushBusy} onClick={() => void revokeAllPushNotifications()}>Remover de todos os dispositivos</button>}
        </section>
      </section>}
      <dialog
        ref={profileDialog}
        className="profile-dialog"
        aria-modal="true"
        aria-busy={profileBusy}
        aria-labelledby="profile-dialog-title"
        onCancel={async (event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          if (profileBusy) return;
          const dirty =
            profileDraft.display_name !== (profile?.display_name ?? "") ||
            profileDraft.contact_email !== (profile?.contact_email ?? "") ||
            profileDraft.contact_phone !== (profile?.contact_phone ?? "");
          if (dirty && !await confirmAction("Descartar alterações no perfil?")) return;
          setProfileOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const controls = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], summary, [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((el) => el.getClientRects().length > 0);
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (!first || !last) return;
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <form onSubmit={(event) => void saveProfile(event)}>
          <header className="profile-dialog-heading">
            <div><span className="eyebrow">MINHA CONTA</span><h2 id="profile-dialog-title">Editar perfil</h2></div>
            <button
              type="button"
              className="header-icon"
              aria-label="Fechar perfil"
              disabled={profileBusy}
              onClick={async () => {
                if (profileBusy) return;
                const dirty =
                  profileDraft.display_name !== (profile?.display_name ?? "") ||
                  profileDraft.contact_email !== (profile?.contact_email ?? "") ||
                  profileDraft.contact_phone !== (profile?.contact_phone ?? "");
                if (dirty && !await confirmAction("Descartar alterações no perfil?")) return;
                setProfileOpen(false);
              }}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          <section className="profile-photo-editor" aria-label="Foto de perfil">
            {profile?.photo_url ? <img className="profile-photo-preview" src={profile.photo_url} alt="Foto de perfil atual" /> : <span className="profile-photo-preview profile-photo-placeholder">{((profile?.display_name || profile?.username || account.username).trim()[0] || "?").toUpperCase()}</span>}
            <div><strong>{profile?.display_name || profile?.username || account.username}</strong><small>JPG, PNG ou WebP · até 2 MiB</small><div className="profile-photo-actions">
              <button type="button" onClick={() => photoInput.current?.click()} disabled={profileBusy}><Camera size={16} aria-hidden="true" /> Nova foto</button>
              {profile?.photo_url && <button type="button" className="quiet-button" onClick={() => void removeProfilePhoto()} disabled={profileBusy}>Remover foto</button>}
            </div></div>
            <input ref={photoInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Selecionar foto de perfil" onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void updateProfilePhoto(file); event.currentTarget.value = ""; }} />
          </section>
          <div className="profile-fields">
            <label className="field-label">Nome de exibição<input maxLength={120} autoComplete="name" value={profileDraft.display_name} onChange={(event) => { setProfileDraft({ ...profileDraft, display_name: event.target.value }); setProfileSaved(false); }} placeholder={account.username} /></label>
            <label className="field-label">E-mail de contato<input type="email" maxLength={254} autoComplete="email" value={profileDraft.contact_email} onChange={(event) => { setProfileDraft({ ...profileDraft, contact_email: event.target.value }); setProfileSaved(false); }} placeholder="nome@empresa.com.br" /></label>
            <label className="field-label">Telefone / WhatsApp<input type="tel" maxLength={40} autoComplete="tel" value={profileDraft.contact_phone} onChange={(event) => { setProfileDraft({ ...profileDraft, contact_phone: event.target.value }); setProfileSaved(false); }} placeholder="(85) 99999-9999" /></label>
          </div>
          {profileError && <p className="rejection" role="alert">{profileError}</p>}
          {profileSaved && <p className="success-message" role="status">Perfil atualizado.</p>}
          <footer className="profile-dialog-actions">
            <button
              type="button"
              className="quiet-button"
              disabled={profileBusy}
              onClick={async () => {
                const dirty =
                  profileDraft.display_name !== (profile?.display_name ?? "") ||
                  profileDraft.contact_email !== (profile?.contact_email ?? "") ||
                  profileDraft.contact_phone !== (profile?.contact_phone ?? "");
                if (dirty && !await confirmAction("Descartar alterações no perfil?")) return;
                setProfileOpen(false);
              }}
            >
              Fechar
            </button>
            <button type="submit" className="primary" disabled={profileBusy}>{profileBusy ? "Salvando…" : "Salvar perfil"}</button>
          </footer>
        </form>
        {profileOpen && <details className="profile-access card-disclosure">
          <summary>Alterar usuário ou senha</summary>
          <form key={profile?.username ?? account.username} onSubmit={changeCredentials}>
            <label className="field-label">Usuário<input name="username" defaultValue={profile?.username ?? account.username} autoComplete="username" minLength={3} maxLength={120} required /></label>
            <label className="field-label">Senha atual<input name="current_password" type="password" autoComplete="current-password" maxLength={256} required /></label>
            <label className="field-label">Nova senha (opcional)<input name="new_password" type="password" autoComplete="new-password" minLength={8} maxLength={256} pattern={account.role === "supplier" || account.role === "manager" ? "(?=.*[A-Za-z])(?=.*[0-9])[A-Za-z0-9]+" : undefined} /></label>
            <small>Mínimo de 8 caracteres{account.role === "supplier" || account.role === "manager" ? ", com letras e números" : ""}.</small>
            <button type="submit" className="primary" disabled={profileBusy}>Salvar dados de acesso</button>
          </form>
          {credentialNotice && <p className={credentialNotice.error ? "rejection" : "success-message"} role={credentialNotice.error ? "alert" : "status"}>{credentialNotice.message}</p>}
        </details>}
      </dialog>
      <aside className="desktop-sidebar">
        <div className="sidebar-heading">
          <Layers3 size={22} aria-hidden="true" />
          {!collapsed && (
            <div>
              <strong>Área de trabalho</strong>
              <small>Demandas e entregas</small>
            </div>
          )}
          <button
            className="sidebar-icon"
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <PanelLeftOpen size={20} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={20} aria-hidden="true" />
            )}
          </button>
        </div>
        <Navigation account={account} collapsed={collapsed} configurationOpen={configurationOpen} toggleConfiguration={() => setConfigurationOpen((open) => !open)} />
        <div className="sidebar-footnote">
          <ShieldCheck size={20} aria-hidden="true" />
          {!collapsed && (
            <span>
              Acesso por perfil
              <br />
              <strong>{roleNames[account.role]}</strong>
            </span>
          )}
        </div>
      </aside>
      <dialog
        id="mobile-navigation"
        ref={drawer}
        className="mobile-navigation"
        aria-label="Menu principal"
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          setMenuOpen(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const bounds = event.currentTarget.getBoundingClientRect();
            if (event.clientX > bounds.right) setMenuOpen(false);
          }
        }}
      >
        <div className="sidebar-heading">
          <strong>Navegar no sistema</strong>
          <button
            className="sidebar-icon"
            aria-label="Fechar menu"
            onClick={() => setMenuOpen(false)}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <Navigation account={account} configurationOpen={configurationOpen} toggleConfiguration={() => setConfigurationOpen((open) => !open)} onNavigate={() => setMenuOpen(false)} />
      </dialog>
      <div className="content">
        {children}
        <footer className="institutional-footer">
          <p style={{ margin: 0 }}>
            Unidade de Inteligência Estratégica e Orçamentária - UIEO
            <br />
            Núcleo de Inteligência Digital
          </p>
          <span>Versão 1.0</span>
        </footer>
      </div>
    </div>
  );
}
