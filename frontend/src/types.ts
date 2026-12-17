export interface Account {
  id: number;
  username: string;
  display_name?: string;
  photo_url?: string | null;
  role: string;
  permissions: string[];
  csrf: string;
  active_board_id: number;
}
export interface Field {
  id: string;
  label: string;
  type: string;
  native_key?:
    | "id"
    | "title"
    | "status"
    | "supplier_id"
    | "sprint_id"
    | "estimated_minutes"
    | "used_minutes"
    | "approval"
    | null;
  options: string[];
  required_for: string[];
  visible_to: string[];
  editable_by: string[];
}
export interface TaskLabel {
  text: string;
  color: string;
}
export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}
export interface Task {
  id: number;
  activity_number?: number;
  parent_activity_number?: number;
  title: string;
  description: string;
  report_os?: string | null;
  report_project?: string | null;
  project_id?: number | null;
  report_service?: string | null;
  responsible_photo_url?: string;
  board_read_only?: boolean;
  can_delete?: boolean;
  supplier_name?: string | null;
  work_type?: "epic" | "story" | "task" | "bug" | "subtask";
  parent_id?: number | null;
  release_ids?: number[];
  component_ids?: number[];
  links?: { id: number; task_id: number; activity_number?: number | null; direction: "incoming" | "outgoing"; type: string }[];
  labels?: TaskLabel[];
  checklist?: ChecklistItem[];
  status: string;
  status_title?: string;
  resolution?: "Done" | "Fixed" | "Duplicate" | "Won't Do" | "Cannot Reproduce" | "Other" | null;
  priority: number;
  due: string | null;
  planned_start?: string | null;
  supplier_id: number | null;
  assignee_user_id?: number | null;
  sprint_id: number | null;
  sprint_ids?: number[];
  estimated_minutes: number;
  used_minutes: number;
  worklog_comment?: string;
  hours_version: number;
  approval: string;
  approval_reason?: string;
  version: number;
  created_at?: string;
  cost_cents?: number | null;
  fields: Field[];
  values: Record<string, any>;
  rate_cents?: number | null;
}
export function activityLabel(number?: number | null) {
  return number == null ? "Atividade" : `Atividade ${number}`;
}

export interface Supplier {
  id: number;
  name: string;
  function: string;
  email?: string | null;
  order_codes?: string[];
  photo_url?: string | null;
  user_id: number | null;
  active: boolean;
  rate_cents?: number | null;
}
export interface Sprint {
  color?: string;
  id: number;
  name: string;
  objective: string;
  starts: string;
  ends: string;
  state: string;
  owner_id: number;
  version: number;
}
export interface DevelopmentEvent {
  id: number;
  provider: "github" | "gitlab" | "bitbucket";
  event_type: string;
  summary: string;
  url: string;
  actor: string;
  occurred_at: string | null;
  received_at: string;
  metadata: {
    repository?: string;
    branch?: string;
    commit?: string;
    pull_request?: string;
    state?: string;
    environment?: string;
  };
}
export interface PlanBoard {
  id: number;
  name: string;
  description: string;
  order_code?: string | null;
  created_at?: string;
  active: boolean;
  members: { id: number; username: string; role: string; active: boolean; professional_name?: string | null }[];
  order_professionals?: { id: number; name: string; function: string; user_id: number | null }[];
  member_count?: number;
  privacy?: "shared" | "personal";
  is_default?: boolean;
}
export type PriorityLevel = {
  value: number;
  key: "urgent" | "important" | "medium" | "low";
  label: "Urgente" | "Importante" | "Média" | "Baixa";
};
export const PRIORITIES: PriorityLevel[] = [
  { value: 1, key: "urgent", label: "Urgente" },
  { value: 2, key: "important", label: "Importante" },
  { value: 3, key: "medium", label: "Média" },
  { value: 4, key: "low", label: "Baixa" },
];
export function normalizePriority(priority: number): number {
  if (priority <= 1) return 1;
  if (priority === 2) return 2;
  if (priority === 3) return 3;
  return 4;
}
export function priorityMeta(priority: number): PriorityLevel {
  const normalized = normalizePriority(priority);
  return PRIORITIES.find((item) => item.value === normalized) ?? PRIORITIES[2];
}
export const stages: Record<string, string> = {
  backlog: "Backlog",
  backlog_sprint: "Backlog Sprint",
  todo: "A fazer",
  production: "Fazendo",
  review: "Homologação",
  done: "Concluído",
};
export const approvals: Record<string, string> = {
  pending: "Aguardando aprovação",
  approved: "Aprovado",
  rejected: "Rejeitado",
  resubmitted: "Reapresentado",
};
export const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    cents / 100,
  );
export function decimalToUnits(value: string, scale: number): number {
  if (scale === 60 && /^\d+:([0-5]\d)$/.test(value)) {
    const [hours, minutes] = value.split(":");
    return Number(hours) * 60 + Number(minutes);
  }
  const normalized = value.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized))
    throw new Error("Informe um valor positivo com até duas casas decimais.");
  const [whole, fraction = ""] = normalized.split(".");
  const hundredths = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (scale === 100) return hundredths;
  if ((hundredths * scale) % 100)
    throw new Error("Informe horas equivalentes a minutos inteiros.");
  return (hundredths * scale) / 100;
}
let configuredTimezone = "America/Sao_Paulo";
export function setTimezone(value: string) {
  configuredTimezone = value;
}
export function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: configuredTimezone,
  }).format(new Date(value));
}
export function hourInput(minutes: number) {
  return minutes % 3 === 0
    ? String(minutes / 60)
    : Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");
}
