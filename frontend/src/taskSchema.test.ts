import { describe, expect, it } from "vitest";
import { zodResolver } from "@hookform/resolvers/zod";
import { taskSchema } from "./taskSchema";

const validTask = {
  title: "Revisar indicadores", description: "Descrição da atividade", orderId: "1",
  projectId: "2", report_service: "Análise", supplier_id: "3", assignee_user_id: "",
  planned_start: "2026-12-10", due: "2026-12-20", priority: "2", work_type: "task" as const, parent_id: "",
};

describe("formulário de tarefa com Zod 4", () => {
  it("converte a prioridade do formulário em número e preserva data de início", async () => {
    const result = await zodResolver(taskSchema)(validTask, undefined, { fields: {}, shouldUseNativeValidation: false });
    expect(result.errors).toEqual({});
    expect(result.values).toMatchObject({ title: validTask.title, priority: 2, planned_start: "2026-12-10" });
  });
  it("devolve o erro de título para o formulário sem lançar exceção (incluindo apenas espaços)", async () => {
    const result = await zodResolver(taskSchema)({ ...validTask, title: "   " }, undefined, { fields: {}, shouldUseNativeValidation: false });
    expect(result.errors).toMatchObject({ title: { message: "Informe o título." } });
    expect(result.values).toEqual({});
  });
  it("mantém limites de texto e valida work_type vs parent_id", () => {
    expect(taskSchema.safeParse({ ...validTask, title: "a".repeat(241) }).success).toBe(false);
    expect(taskSchema.safeParse({ ...validTask, description: "a".repeat(10001) }).success).toBe(false);
    expect(taskSchema.safeParse({ ...validTask, priority: "inválida" }).success).toBe(false);
    expect(taskSchema.safeParse({ ...validTask, work_type: "subtask", parent_id: "" }).success).toBe(false);
    expect(taskSchema.safeParse({ ...validTask, work_type: "subtask", parent_id: "12" }).success).toBe(true);
    expect(taskSchema.safeParse({ ...validTask, work_type: "epic", parent_id: "12" }).success).toBe(false);
  });
});
