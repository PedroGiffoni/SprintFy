import { z } from "zod";

export const taskSchema = z.object({
  title: z.string().min(1, "Informe o título.").max(240),
  description: z.string().trim().min(1).max(10000),
  orderId: z.string().min(1),
  projectId: z.string().min(1),
  report_service: z.string().trim().min(1).max(200),
  supplier_id: z.string().min(1),
  assignee_user_id: z.string(),
  sprint_id: z.string().optional(),
  due: z.string(),
  priority: z.coerce.number().int(),
  work_type: z.enum(["epic", "story", "task", "bug", "subtask"]),
  parent_id: z.string(),
});
