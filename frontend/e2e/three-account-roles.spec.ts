import { expect, test, type Page } from "@playwright/test";

async function mockApp(page: Page, role = "admin") {
  const calls: { path: string; method: string; data: unknown }[] = [];
  const professionals = [
    { id: 11, name: "Ana da O.S.", active: true, user_id: null, order_codes: ["OS 01"] },
    { id: 12, name: "Bruno vinculado", active: true, user_id: 4, order_codes: ["OS 01"] },
    { id: 13, name: "Sem contrato", active: true, user_id: null, order_codes: [] },
  ];
  const task = { id: 1, activity_number: 1, title: "Horas em análise", description: "Descrição", status: "review", supplier_id: 1, priority: 3, due: null, sprint_id: null, estimated_minutes: 0, used_minutes: 60, hours_version: 1, approval: "pending", version: 1, fields: [], values: {}, labels: [], report_os: "OS 01", report_project: "Projeto A" };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    calls.push({ path, method: request.method(), data: request.method() === "GET" ? undefined : request.postDataJSON() });
    if (request.method() !== "GET") return route.fulfill({ status: request.method() === "POST" ? 201 : 200, json: { id: 20, ok: true } });
    const data: Record<string, unknown> = {
      "/auth/me": { id: role === "admin" ? 1 : 2, username: role, role, csrf: "mock", active_board_id: 2, permissions: ["manage_users", "create_tasks", "approve_hours", "manage_planning"] },
      "/boards": [{ id: 2, name: "Quadro OS 01", order_code: "OS 01", active: true, members: [{ id: 4, username: "prof", role: "supplier", active: true }], order_professionals: [] }],
      "/users": [{ id: 1, username: "admin", role: "admin", active: true, grants: [] }, { id: 2, username: "gestor", role: "manager", active: true, grants: ["create_tasks", "approve_hours"] }, { id: 4, username: "prof", role: "supplier", active: true, grants: [] }],
      "/permissions": ["create_tasks", "approve_hours", "manage_sprints"],
      "/professionals": professionals,
      "/tasks": [task], "/tasks/1": task, "/tasks/1/watch": { watching: false },
      "/board/columns": [{ key: "review", title: "Homologação", is_system: true, category: "in_progress", view_order: 0 }],
      "/catalog": { orders: [{ id: 1, code: "OS 01", name: "Contrato" }], projects: [{ id: 1, order_id: 1, name: "Projeto A" }], services: ["Serviço"] },
      "/config": { timezone: "America/Sao_Paulo" }, "/me/profile": { username: role, display_name: role, contact_email: "", contact_phone: "", photo_url: null },
      "/me/notification-preferences": { email_enabled: false }, "/me/push-configuration": { available: false },
      "/workspace/updates": { cursor: 0, changed: false, more: false, statuses: [] },
    };
    return route.fulfill({ json: data[path] ?? [] });
  });
  return calls;
}

for (const width of [390, 1280]) test(`administração com três perfis e acesso por O.S. em ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 1000 });
  const calls = await mockApp(page);
  await page.goto("/administracao");
  const form = page.locator("#conteudo form").first();
  await expect(form.getByRole("combobox", { name: /^Perfil/ }).locator("option")).toHaveText(["Profissional", "Gestor", "Administrador"]);
  await expect(form.getByRole("combobox", { name: "Cadastro profissional", exact: true }).locator("option")).toHaveText(["Selecione um profissional ativo", "Ana da O.S."]);
  await expect(form.getByRole("combobox", { name: "Quadro para acesso", exact: true })).toHaveCount(0);
  await expect(page.getByText("Grupos internos", { exact: true })).toHaveCount(0);
  await form.getByRole("combobox", { name: /^Perfil/ }).selectOption("manager");
  await expect(page.locator("#account-profile-description")).toContainText("Não aprova nem rejeita horas");
  await expect(form.getByRole("combobox", { name: "Quadro para acesso", exact: true })).toBeVisible();
  await form.getByRole("combobox", { name: /^Perfil/ }).selectOption("supplier");
  await form.getByLabel("Usuário", { exact: true }).fill("novo_prof");
  await form.getByLabel(/Senha inicial/).fill("Prof12345");
  await form.getByRole("combobox", { name: "Cadastro profissional", exact: true }).selectOption("11");
  await form.getByRole("button", { name: "Criar usuário", exact: true }).click();
  await expect.poll(() => calls.filter((call) => call.path === "/users" && call.method === "POST").length).toBe(1);
  expect(calls.find((call) => call.path === "/users" && call.method === "POST")?.data).toEqual({ username: "novo_prof", password: "Prof12345", role: "supplier", professional_id: 11 });
  await page.getByRole("button", { name: "Vincular acesso", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Quadro para acesso")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Liberar acesso", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls.find((call) => call.path === "/users/4/professional-access")?.data).toEqual({ professional_id: 12 });
  await page.getByRole("button", { name: "Configurar acesso", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Aprovar e rejeitar horas", exact: true })).toHaveCount(0);
  expect(calls.some((call) => /user-groups|directory\/groups/.test(call.path))).toBe(false);
  await page.screenshot({ path: testInfo.outputPath(`administracao-${width}.png`), fullPage: true });
});

for (const role of ["manager", "admin"]) test(`aprovação de horas visível somente para admin: ${role}`, async ({ page }) => {
  await mockApp(page, role);
  await page.goto("/planos/2");
  await page.getByRole("button", { name: "Horas em análise", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "Atividade Horas em análise", exact: true });
  await expect(detail).toBeVisible();
  await expect(detail.getByRole("button", { name: "Aprovar horas", exact: true })).toHaveCount(role === "admin" ? 1 : 0);
  await expect(detail.getByRole("heading", { name: "Aprovação de horas", exact: true })).toHaveCount(role === "admin" ? 1 : 0);
});
