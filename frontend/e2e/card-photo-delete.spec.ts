import { expect, test, type Page } from "@playwright/test";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaM0CAAF4APBhqwSeAAAAAElFTkSuQmCC", "base64");
const people = [{ id: 11, user_id: 4, name: "Ana Exemplo", function: "Dev", active: true, order_codes: ["OS 01"] }, { id: 22, user_id: 5, name: "Bruno Exemplo", function: "Dev", active: true, order_codes: ["OS 01"] }];
let revision = 0;
let photoVersion = 1;
let failPhoto = false;
let rows: { id: number; title: string; supplier_id: number; supplier_name: string; version: number }[];
let deletions: number[];
test.beforeEach(() => { revision = 0; photoVersion = 1; failPhoto = false; deletions = []; rows = people.map((person, index) => ({ id: index + 1, title: index ? "Card de outra pessoa" : "Meu card", supplier_id: person.id, supplier_name: person.name, version: 2 })); });
async function setup(page: Page, role: string) {
  await page.clock.install();
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request(); const url = new URL(request.url()); const path = url.pathname.replace("/api/v1", "");
    const profile = { username: role, display_name: role, contact_email: "", contact_phone: "", photo_url: `/api/v1/me/profile/photo?v=${photoVersion}` };
    if (path.endsWith("/responsible-photo") || path === "/me/profile/photo" && request.method() === "GET") return route.fulfill(failPhoto ? { status: 404, body: "Not found" } : { status: 200, contentType: "image/png", body: png });
    if (path === "/me/profile/photo" && request.method() === "PUT") {
      photoVersion++; revision++;
      return route.fulfill({ json: { ...profile, photo_url: `/api/v1/me/profile/photo?v=${photoVersion}` } });
    }
    if (path.startsWith("/tasks/") && request.method() === "DELETE") {
      const identity = Number(path.split("/")[2]); deletions.push(identity); rows = rows.filter((row) => row.id !== identity); revision++;
      return route.fulfill({ json: { ok: true } });
    }
    if (path === "/workspace/updates") return route.fulfill({ json: { cursor: revision, changed: url.searchParams.has("after") && Number(url.searchParams.get("after")) < revision, statuses: [], more: false } });
    const data: Record<string, unknown> = {
      "/auth/me": { id: role === "supplier" ? 4 : role === "manager" ? 2 : 1, username: role, role, permissions: ["create_tasks", "manage_planning"], csrf: "mock", active_board_id: 2 },
      "/boards": [{ id: 2, name: "Quadro OS 01", order_code: "OS 01", active: true, members: [], order_professionals: [] }],
      "/suppliers": people, "/boards/2/suppliers": people,
      "/tasks": rows.map((row) => ({ ...row, activity_number: row.id, description: "Descrição", status: "production", priority: 3, due: null, sprint_id: null, estimated_minutes: 0, used_minutes: 60, hours_version: 1, approval: "pending", fields: [], values: {}, labels: [], responsible_photo_url: `/api/v1/tasks/${row.id}/responsible-photo?v=${photoVersion}`, board_read_only: role === "supplier" && row.supplier_id !== 11, can_delete: role !== "supplier" || row.supplier_id === 11 })),
      "/board/columns": [{ key: "production", title: "Fazendo", category: "in_progress", view_order: 0, is_system: true }],
      "/catalog": { orders: [], projects: [], services: [] }, "/config": { timezone: "America/Sao_Paulo" },
      "/me/profile": profile, "/me/notification-preferences": { email_enabled: false }, "/me/push-configuration": { available: false },
    };
    return route.fulfill({ json: data[path] ?? [] });
  });
  await page.goto("/planos/2");
  await expect(page.locator(".kanban-card")).toHaveCount(2);
}

for (const role of ["admin", "manager", "supplier"]) test(`lixeira respeita perfil ${role}, confirmação e cancelamento`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: role === "supplier" ? 390 : 1280, height: 900 });
  await setup(page, role);
  await expect(page.getByRole("button", { name: "Excluir atividade Meu card", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Excluir atividade Card de outra pessoa", exact: true })).toHaveCount(role === "supplier" ? 0 : 1);
  const target = role === "supplier" ? "Meu card" : "Card de outra pessoa";
  await page.getByRole("button", { name: `Excluir atividade ${target}`, exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Confirmar ação", exact: true });
  await expect(confirm).toBeVisible();
  expect(deletions).toHaveLength(0);
  await confirm.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Excluir atividade ${target}`, exact: true })).toBeFocused();
  await expect(page.locator(".kanban-card")).toHaveCount(2);
  await page.getByRole("button", { name: `Excluir atividade ${target}`, exact: true }).click();
  await confirm.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.locator(".kanban-card")).toHaveCount(1);
  expect(deletions).toEqual([role === "supplier" ? 1 : 2]);
  await page.screenshot({ path: testInfo.outputPath(`lixeira-${role}.png`) });
});

test("foto trocada pelo profissional atualiza na sessão do admin", async ({ browser }, testInfo) => {
  const admin = await browser.newPage(); const professional = await browser.newPage();
  try {
    await setup(admin, "admin"); await setup(professional, "supplier");
    const avatar = admin.locator(".kanban-card").first().locator(".assignee-avatar-img");
    await expect(avatar).toHaveAttribute("src", /v=1/);
    await expect.poll(() => avatar.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await professional.locator(".header-account-trigger").click();
    await professional.getByRole("menuitem", { name: "Editar perfil", exact: true }).click();
    await professional.getByLabel("Selecionar foto de perfil").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: png });
    await expect.poll(() => photoVersion).toBe(2);
    await admin.clock.runFor(30_000);
    await expect(avatar).toHaveAttribute("src", /v=2/);
    await expect.poll(() => avatar.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await admin.screenshot({ path: testInfo.outputPath("foto-atualizada-admin.png") });
  } finally { await admin.close(); await professional.close(); }
});

test("foto indisponível usa iniciais e volta a carregar quando a foto muda", async ({ page }) => {
  failPhoto = true;
  await setup(page, "admin");
  const card = page.locator(".kanban-card").first();
  await expect(card.locator(".assignee-avatar-initial")).toHaveText("A");
  await expect(card.locator(".assignee-avatar-img")).toHaveCount(0);
  failPhoto = false; photoVersion++; revision++;
  await page.clock.runFor(30_000);
  await expect(card.locator(".assignee-avatar-img")).toHaveAttribute("src", /v=2/);
  await expect.poll(() => card.locator(".assignee-avatar-img").evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
