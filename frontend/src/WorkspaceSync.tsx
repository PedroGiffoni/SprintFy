import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { activityLabel, stages, type Account } from "./types";

type StatusUpdate = { board_name?: string; origin_title?: string; destination_title?: string; id: number; task_title: string; activity_number: number; actor: string; origin: string; destination: string };
type Updates = { cursor: number; changed: boolean; statuses: StatusUpdate[]; more: boolean };

export function WorkspaceSync({ account }: { account: Account }) {
  const client = useQueryClient();
  const [alerts, setAlerts] = useState<StatusUpdate[]>([]);
  useEffect(() => {
    let active = true;
    let cursor: number | undefined;
    let loading = false;
    let pending = false;
    let flushing = false;
    let generation = 0;
    let retryAt = 0;
    const flush = async () => {
      const editing = [...document.querySelectorAll('.card-editor, [data-board-dragging="true"], .shell[aria-busy="true"]')].some((element) => element.getClientRects().length > 0 || element.getAttribute("data-board-dragging") === "true");
      if (!active || !pending || editing || flushing || Date.now() < retryAt || document.visibilityState === "hidden") return;
      flushing = true;
      pending = false;
      try {
        const keys = new Set(["board", "tasks", "task", "suppliers", "board-columns", "board-suppliers", "assignable-board-suppliers", "boards", "sprints", "sprint-creation-options", "comments", "task-hours-history"]);
        await client.invalidateQueries({ predicate: (query) => keys.has(String(query.queryKey[0])) }, { throwOnError: true });
        retryAt = 0;
      } catch {
        pending = true;
        retryAt = Date.now() + 30_000;
      } finally { flushing = false; }
    };
    const refresh = async () => {
      if (!active || loading || document.visibilityState === "hidden") return;
      loading = true;
      const requestGeneration = generation;
      try {
        // Drain pages without dropping intermediate status changes.
        let result: Updates;
        do {
          result = await api<Updates>(`/workspace/updates${cursor === undefined ? "" : `?after=${cursor}`}`);
          if (!active || requestGeneration !== generation) return;
          cursor = result.cursor;
          pending ||= result.changed;
          if ((account.role === "admin" || account.role === "manager") && result.statuses.length) {
            setAlerts((current) => [...current, ...result.statuses]);
          }
        } while (result.more);
        await flush();
      } catch { /* Keep the cursor and the current board during temporary failures. */ }
      finally { loading = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    const deferred = window.setInterval(() => { void flush(); }, 1_000);
    const resumed = () => {
      if (document.visibilityState === "hidden") { generation++; cursor = undefined; pending = true; }
      else void refresh();
    };
    window.addEventListener("focus", resumed);
    document.addEventListener("visibilitychange", resumed);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearInterval(deferred);
      window.removeEventListener("focus", resumed);
      document.removeEventListener("visibilitychange", resumed);
    };
  }, [account.id, account.role, client]);
  if (!alerts.length || !["admin", "manager"].includes(account.role)) return null;
  return <aside className="workspace-status-alerts" role="status" aria-label="Mudanças de status" aria-live="polite">
    <strong>Atualizações de tarefas</strong>
    <button type="button" aria-label="Dispensar avisos de status" onClick={() => setAlerts([])}>Fechar</button>
    <ul>{alerts.map((entry) => <li key={entry.id}>{entry.actor} moveu {activityLabel(entry.activity_number)} — {entry.task_title}: {entry.origin_title ?? stages[entry.origin] ?? entry.origin} → {entry.destination_title ?? stages[entry.destination] ?? entry.destination}{entry.board_name ? ` (${entry.board_name})` : ""}.</li>)}</ul>
  </aside>;
}
