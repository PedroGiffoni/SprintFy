import { z } from "zod";

export const taskSchema = z
  .object({
    title: z.string().trim().min(1, "Informe o título.").max(240, "Máximo de 240 caracteres."),
    description: z.string().trim().min(1, "Informe a descrição.").max(10000, "Máximo de 10.000 caracteres."),
    orderId: z.string().min(1, "O.S. obrigatória."),
    projectId: z.string().min(1, "Selecione um projeto."),
    report_service: z.string().trim().min(1, "Selecione um serviço do catálogo.").max(200),
    supplier_id: z.string().min(1, "Selecione o profissional responsável."),
    assignee_user_id: z.string(),
    sprint_id: z.string().optional(),
    due: z.string(),
    planned_start: z.string().optional(),
    priority: z.coerce.number().int(),
    work_type: z.enum(["epic", "story", "task", "bug", "subtask"]),
    parent_id: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.work_type === "subtask" && !data.parent_id.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["parent_id"],
        message: "Subtarefas exigem um card pai vinculado.",
      });
    }
    if (data.work_type === "epic" && data.parent_id.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["parent_id"],
        message: "Épicos não podem ter card pai.",
      });
    }
  });
