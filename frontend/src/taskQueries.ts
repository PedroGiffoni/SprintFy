import { queryOptions } from "@tanstack/react-query";
import { useEffect, type RefObject } from "react";
import { api } from "./api";
import type { ProjectColumn } from "./ProjectViews";
import type { Task } from "./types";

export interface SprintCreationOption {
  id: number;
  name: string;
  color?: string;
  starts: string;
  ends: string;
  state: string;
}

export const chatRoleLabels: Record<string, string> = {
  admin: "Admin",
  manager: "Gestor",
  supplier: "Profissional",
};

const AVATAR_PALETTE = [
  "#1e3a8a",
  "#0f766e",
  "#6d28d9",
  "#b91c1c",
  "#0369a1",
  "#15803d",
  "#b45309",
  "#4338ca",
];

export function initialsFor(name: string) {
  const first = name.trim()[0];
  return first ? first.toUpperCase() : "?";
}

export function avatarColorFor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function formatDatePtBr(iso?: string | null): string {
  if (!iso) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function taskSprintIds(task: Pick<Task, "sprint_id" | "sprint_ids">): number[] {
  return task.sprint_ids?.length ? task.sprint_ids : task.sprint_id ? [task.sprint_id] : [];
}

export function columnRequiresSprint(status?: string | null): boolean {
  return status === "backlog_sprint" || status === "todo";
}

export function isCreationColumnAllowed(columnKey: string): boolean {
  return columnKey !== "review" && columnKey !== "done";
}

export function buildSubtaskPayload(params: {
  title: string;
  description: string;
  orderCode: string;
  projectName: string;
  projectId: number | null;
  service: string;
  supplierId: number;
  due: string | null;
  plannedStart?: string | null;
  priority: number;
  parentId: number;
  parentWorkType?: Task["work_type"];
  childWorkType?: "story" | "task" | "bug" | "subtask";
  status: string;
  sprintIds: number[];
}) {
  const resolvedWorkType =
    params.childWorkType ?? (params.parentWorkType === "epic" ? "task" : "subtask");
  const primarySprintId = params.sprintIds.length
    ? params.sprintIds[params.sprintIds.length - 1]
    : null;
  return {
    title: params.title.trim(),
    description: params.description.trim(),
    report_os: params.orderCode,
    report_project: params.projectName,
    project_id: params.projectId,
    report_service: params.service.trim(),
    supplier_id: params.supplierId,
    due: params.due || null,
    planned_start: params.plannedStart || null,
    priority: params.priority,
    work_type: resolvedWorkType,
    parent_id: params.parentId,
    status: params.status,
    sprint_ids: params.sprintIds,
    sprint_id: primarySprintId,
    labels: [],
    checklist: [],
    estimate_policy: "absent" as const,
  };
}

export function boardColumnsQueryOptions(boardId?: number | null) {
  return queryOptions({
    queryKey: ["board-columns", boardId ?? "default"] as const,
    queryFn: () => api<ProjectColumn[]>("/board/columns"),
  });
}

export function sprintCreationOptionsQueryOptions() {
  return queryOptions({
    queryKey: ["sprint-creation-options"] as const,
    queryFn: () => api<SprintCreationOption[]>("/sprints/creation-options"),
  });
}

export function useDismissiblePopover(
  containerRef: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape, true);
    };
  }, [containerRef, open, onClose]);
}
