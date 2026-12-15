import { expect, test, type Page } from "@playwright/test";

const person = { id: 1, user_id: 4, name: "Ana da O.S.", function: "Dev", active: true, order_codes: ["OS 01"] };
const outsider = { ...person, id: 2, user_id: 5, name: "Pessoa de outra O.S." };
const columns = ["production", "review", "done"].map((key, index) => ({ key, title: ["Fazendo", "Homologação", "Concluído"][index], category: key === "done" ? "done" : "in_progress", view_order: index, is_system: true }));
let revision = 0;
let task: Record<string, unknown>;
test.beforeEach(() => { revision = 0; task = { id: 1, activity_number: 1, title: "Entrega compartilhada", description: "Descrição", status: "production", supplier_id: 1, supplier_name: person.name, priority: 3, due: null, sprint_id: null, estimated_minutes: 0, used_minutes: 60, hours_version: 1, approval: "pending", version: 1, fields: [], values: {}, labels: [], report_os: "OS 01", report_project: "Projeto A" }; });
async function setup(page: Page, role: string) {
  await page.clock.install();
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1", "");
    if (path === "/workspace/updates") {
      const changed = url.searchParams.has("after") && Number(url.searchParams.get("after")) < revision;
      return route.fulfill({ json: { cursor: revision, changed, more: false, statuses: changed ? [{ id: revision, task_title: task.title, activity_number: 1, actor: "Administrador", origin: "production", destination: task.status }] : [] } });
    }
    if (path === "/tasks/1/move") {
      task = { ...task, status: route.request().postDataJSON().status, version: Number(task.version) + 1 };
      revision++;
      return route.fulfill({ json: task });
    }
    const data: Record<string, unknown> = {
      "/auth/me": { id: role === "admin" ? 1 : role === "manager" ? 2 : 4, username: role, role, csrf: "mock", active_board_id: 2, permissions: ["create_tasks", "manage_planning"] },
      "/boards": [{ id: 2, name: "Quadro da O.S.", order_code: "OS 01", members: [], order_professionals: [], description: "" }],
      "/boards/2/suppliers": url.searchParams.has("assignable") ? [person] : [person],
      "/suppliers": [person, outsider], "/tasks": [task], "/board/columns": columns,
      "/catalog": { orders: [{ id: 1, code: "OS 01", name: "Contrato A" }, { id: 2, code: "OS 02", name: "Outro" }], projects: [{ id: 1, name: "Projeto A", order_id: 1 }], services: ["Serviço técnico"] },
      "/config": { timezone: "America/Sao_Paulo" },
      "/me/profile": { username: role, display_name: role, contact_email: "", contact_phone: "", photo_url: null },
      "/me/notification-preferences": { email_enabled: false }, "/me/push-configuration": { available: false },
    };
    return route.fulfill({ json: data[path] ?? [] });
  });
  await page.goto("/planos/2");
  await expect(page.getByRole("button", { name: "Arrastar Entrega compartilhada" })).toBeVisible();
}

test("nova tarefa tem O.S. fixa, responsáveis do contexto e apenas etiquetas livres", async ({ page }, testInfo) => {
  await setup(page, "admin");
  await page.locator(".kanban-column-add-task").first().click();
  const form = page.locator(".card-editor");
  await expect(form.getByLabel("O.S.", { exact: true })).toHaveValue("OS 01 · Contrato A");
  await expect(form.getByLabel("O.S.", { exact: true })).toHaveAttribute("readonly", "");
  await expect(form.getByLabel("Profissional responsável").locator("option")).toHaveText(["Selecione um profissional", person.name]);
  await form.getByText("Opções adicionais", { exact: true }).click();
  await expect(form.getByRole("button", { name: "+ Tag de Sprint" })).toHaveCount(0);
  await expect(form.getByRole("button", { name: "+ Tag de Produto" })).toHaveCount(0);
  await form.getByRole("button", { name: "+ Nova etiqueta" }).click();
  await expect(form.getByLabel("Texto da etiqueta 1")).toHaveValue("");
  await page.screenshot({ path: testInfo.outputPath("tarefa-contexto.png"), fullPage: true });
});

for (const role of ["manager", "supplier"]) test(`duas sessões: arraste atualiza ${role} em 30s e respeita o perfil do aviso`, async ({ browser }, testInfo) => {
  const first = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const second = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  try {
    await setup(first, "admin"); await setup(second, role);
    const handle = first.getByRole("button", { name: "Arrastar Entrega compartilhada" });
    const from = (await handle.boundingBox())!;
    const target = (await first.locator(".kanban-column").nth(1).boundingBox())!;
    await first.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await first.mouse.down();
    await first.mouse.move(target.x + target.width / 2, from.y + from.height / 2, { steps: 25 });
    await first.mouse.up();
    await expect.poll(() => task.status).toBe("review");
    await second.clock.runFor(30_000);
    await expect(second.locator(".kanban-column").nth(1).getByRole("button", { name: "Arrastar Entrega compartilhada" })).toBeVisible();
    await expect(second.getByLabel("Mudanças de status")).toHaveCount(role === "manager" ? 1 : 0);
    await second.screenshot({ path: testInfo.outputPath(`sincronizacao-${role}.png`), fullPage: true });
  } finally { await first.close(); await second.close(); }
});

test("rolagem automática horizontal avança devagar perto da borda", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await setup(page, "admin");
  const board = page.locator("#kanban-columns");
  const from = (await page.getByRole("button", { name: "Arrastar Entrega compartilhada" }).boundingBox())!;
  const rect = (await board.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width - 3, from.y + from.height / 2, { steps: 15 });
  const initial = await board.evaluate((element) => element.scrollLeft);
  await page.clock.runFor(800);
  const distance = await board.evaluate((element) => element.scrollLeft) - initial;
  expect(distance).toBeGreaterThan(0);
  expect(distance).toBeLessThanOrEqual(120);
  await page.keyboard.press("Escape");
  await page.mouse.up();
});
