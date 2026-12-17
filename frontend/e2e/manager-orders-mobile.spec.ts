import { expect, test, type Page } from "@playwright/test";

async function setup(page: Page, role = "admin") {
  const writes: { path: string; body: any }[] = [];
  const orders = [{ id: 1, code: "OS 03", name: "Capacita Dados" }, { id: 2, code: "OS 06", name: "Gestão da Estratégia" }, { id: 3, code: "OS 02", name: "Sustentação de BI" }];
  const people = [{ id: 1, username: "admin", role: "admin", active: true, grants: [], order_ids: [] }, { id: 2, username: "gestor", role: "manager", active: true, grants: ["create_tasks", "manage_sprints"], order_ids: [1] }];
  const person = { id: 11, name: "Ana Exemplo", function: "Desenvolvimento", user_id: 4, active: true, order_codes: ["OS 03"] };
  const boards = orders.map((order, index) => ({ id: index + 2, name: order.name, order_code: order.code, active: true, description: "Atividades do contrato", privacy: "shared", members: people, member_count: 2, created_at: "2026-12-09T12:00:00Z" }));
  const task = { id: 1, activity_number: 1, title: "Portal de atendimento", description: "Entrega do contrato", status: "production", supplier_id: 11, supplier_name: person.name, priority: 3, due: null, sprint_id: null, estimated_minutes: 0, used_minutes: 60, hours_version: 1, approval: "pending", version: 1, fields: [], values: {}, labels: [], report_os: "OS 03", report_project: "Projeto A", can_delete: true };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (request.method() !== "GET") {
      const body = request.postDataJSON();
      writes.push({ path, body });
      if (path === "/users") people.push({ id: 20, ...body, active: true, grants: ["create_tasks", "manage_sprints"] });
      if (path === "/users/20/manager-access") Object.assign(people.find((person) => person.id === 20)!, body);
      return route.fulfill({ status: path === "/users" ? 201 : 200, json: { id: 20, ok: true } });
    }
    const data: Record<string, unknown> = {
      "/auth/me": { id: role === "admin" ? 1 : role === "manager" ? 2 : 4, username: role, role, csrf: "mock", active_board_id: 2, permissions: role === "supplier" ? [] : ["manage_users", "create_tasks", "manage_sprints", "manage_planning"] },
      "/boards": boards, "/users": people, "/permissions": ["create_tasks", "manage_sprints", "approve_hours"], "/professionals": [person], "/suppliers": [person], "/boards/eligible-members": people,
      "/boards/2/suppliers": [person], "/tasks": [task], "/board/columns": ["production", "review", "done"].map((key, i) => ({ key, title: ["Fazendo", "Homologação", "Concluído"][i], category: key === "done" ? "done" : "in_progress", view_order: i, is_system: true })),
      "/catalog": { orders, projects: [{ id: 1, name: "Projeto A", order_id: 1 }], services: ["Desenvolvimento"] }, "/config": { timezone: "America/Sao_Paulo" },
      "/me/profile": { username: role, display_name: role, contact_email: "", contact_phone: "", photo_url: null }, "/me/notification-preferences": { email_enabled: false }, "/me/push-configuration": { available: false },
      "/workspace/updates": { cursor: 0, changed: false, more: false, statuses: [] },
    };
    return route.fulfill({ json: data[path] ?? [] });
  });
  return writes;
}

for (const width of [390, 1280]) test(`gestor criado e editado com várias O.S. em ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  const writes = await setup(page);
  await page.goto("/administracao");
  const form = page.locator("#conteudo form").first();
  await form.getByRole("combobox", { name: /^Perfil/ }).selectOption("manager");
  await form.getByLabel("Usuário", { exact: true }).fill("novo_gestor");
  await form.getByLabel(/Senha inicial/).fill("Gestor1234");
  await expect(form.getByRole("button", { name: "Criar usuário", exact: true })).toBeDisabled();
  await form.getByRole("checkbox", { name: /OS 03/ }).check();
  await form.getByRole("searchbox", { name: "Buscar O.S.", exact: true }).fill("Gestao");
  await form.getByRole("checkbox", { name: /OS 06/ }).check();
  await form.getByRole("searchbox", { name: "Buscar O.S.", exact: true }).clear();
  await expect(form.getByRole("checkbox", { name: /OS 03/ })).toBeChecked();
  await form.getByRole("button", { name: "Criar usuário", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toEqual({ path: "/users", body: { username: "novo_gestor", password: "Gestor1234", role: "manager", order_ids: [1, 2] } });
  const row = page.getByRole("row").filter({ hasText: "novo_gestor" });
  await row.getByRole("button", { name: "Configurar acesso", exact: true }).click();
  await form.getByRole("searchbox", { name: "Buscar O.S.", exact: true }).clear();
  await form.getByRole("checkbox", { name: /OS 03/ }).uncheck();
  await form.getByRole("checkbox", { name: "Gerenciar sprints", exact: true }).uncheck();
  await form.getByRole("button", { name: "Salvar acessos", exact: true }).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toEqual({ path: "/users/20/manager-access", body: { grants: ["create_tasks"], order_ids: [2] } });
  await page.screenshot({ path: testInfo.outputPath(`gestor-os-${width}.png`), fullPage: true });
});

for (const [width, role] of [[320, "admin"], [390, "manager"], [430, "supplier"]] as const) test(`quadros em cards no celular ${width}px com ${role}`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  await setup(page, role);
  await page.goto("/planos");
  const cards = page.getByRole("list", { name: "Quadros disponíveis", exact: true }).getByRole("listitem");
  await expect(cards).toHaveCount(3);
  await expect(page.locator(".plans-table")).toHaveCount(0);
  const title = cards.first().getByRole("button", { name: "Capacita Dados OS 03", exact: true });
  const box = (await title.boundingBox())!;
  expect(box.width).toBeGreaterThan(120);
  expect(box.height).toBeLessThan(110);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(cards.first().getByRole("button", { name: "Compartilhar", exact: true })).toHaveCount(role === "supplier" ? 0 : 1);
  await page.screenshot({ path: testInfo.outputPath(`quadros-${width}.png`), fullPage: true });
  await cards.first().getByRole("button", { name: "Fixar Capacita Dados", exact: true }).click();
  await page.getByRole("tab", { name: "Fixado", exact: true }).click();
  await expect(cards).toHaveCount(1);
  await page.getByRole("tab", { name: "Recente", exact: true }).click();
  await page.getByRole("searchbox", { name: "Buscar quadro", exact: true }).fill("Capacita");
  await expect(cards).toHaveCount(1);
  await title.click();
  await expect(page.getByRole("button", { name: "Portal de atendimento", exact: true })).toBeVisible();
  await page.goto("/planos");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator(".plans-table")).toBeVisible();
  await expect(page.locator(".plans-mobile-list")).toHaveCount(0);
});

test("Kanban aberto permite navegar pelas colunas com toque sem alargar a página", async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  try {
    await setup(page, "manager");
    await page.goto("/planos/2");
    const board = page.locator("#kanban-columns");
    await expect(page.getByRole("button", { name: "Portal de atendimento", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await board.scrollIntoViewIfNeeded();
    const box = (await board.boundingBox())!;
    const y = Math.min(box.y + 350, 770);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + box.width - 25, y }] });
    for (let step = 1; step <= 12; step++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: box.x + box.width - 25 - (box.width - 50) * step / 12, y }] });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => board.evaluate((element) => element.scrollLeft)).toBeGreaterThan(50);
    await page.screenshot({ path: testInfo.outputPath("kanban-toque-390.png"), fullPage: true });
  } finally { await context.close(); }
});
