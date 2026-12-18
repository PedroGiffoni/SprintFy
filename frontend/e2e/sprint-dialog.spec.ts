import { expect, test, type Page } from "@playwright/test";

const sprint = {
  id: 19, name: "Sprint de validação", starts: "2026-12-14", ends: "2026-12-28",
  objective: "", state: "planned", owner_id: 1, version: 2, color: "#9933ff",
};

async function mockSprintApi(page: Page) {
  const rows = [{ ...sprint }];
  const writes: { method: string; path: string; data: Record<string, unknown> }[] = [];
  let rejectNextSave = false;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const method = request.method();
    if (path.startsWith("/sprints") && method !== "GET") {
      const data = request.postDataJSON() as Record<string, unknown>;
      writes.push({ method, path: new URL(request.url()).pathname + new URL(request.url()).search, data });
      if (rejectNextSave) {
        rejectNextSave = false;
        await route.fulfill({ status: 503, json: { detail: { message: "Não foi possível salvar a sprint. Tente novamente." } } });
        return;
      }
      if (method === "POST") rows.push({ ...sprint, ...data, id: 20, version: 1 });
      if (method === "PUT") Object.assign(rows[0], data, { version: 3 });
      await route.fulfill({ status: method === "POST" ? 201 : 200, json: method === "POST" ? { id: 20 } : { ok: true } });
      return;
    }
    const bodies: Record<string, unknown> = {
      "/auth/me": { id: 1, username: "admin", role: "admin", permissions: ["manage_sprints", "manage_planning"], csrf: "mock-csrf", active_board_id: 2 },
      "/boards": [{ id: 2, name: "Quadro de teste", privacy: "personal", members: [], member_count: 1 }],
      "/sprints": rows,
      "/catalog": { orders: [], projects: [], services: [] },
      "/config": { timezone: "America/Sao_Paulo" },
      "/me/profile": { id: 1, username: "admin", display_name: "Administrador de teste", contact_email: "", contact_phone: "", photo_url: null },
      "/me/notification-preferences": { email_enabled: false, email_delivery_configured: false },
      "/me/push-configuration": { available: false, active_on_this_browser: false, device_count: 0, device_limit: 5 },
    };
    await route.fulfill({ json: bodies[path] ?? [] });
  });
  return { writes, rejectNextSave: () => { rejectNextSave = true; } };
}

for (const viewport of [{ width: 390, height: 760 }, { width: 1280, height: 900 }]) {
  for (const theme of ["light", "dark"] as const) {
    test(`sprint centralizada em ${viewport.width}px no tema ${theme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((value) => localStorage.setItem("gestao-demandas-theme", value), theme);
      const { writes } = await mockSprintApi(page);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("/sprints");
      await expect(page.getByRole("heading", { name: "Configuração de Sprints" })).toBeVisible();
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*\bdark\b)/);
      const create = page.getByRole("button", { name: "+ Nova sprint" });
      await create.click();
      const dialog = page.getByRole("dialog", { name: "Nova sprint", exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveClass(/sprint-dialog/);
      expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(true);
      await expect(dialog.getByLabel("Nome da sprint")).toBeFocused();
      const close = dialog.getByRole("button", { name: "Fechar formulário da sprint" });
      await close.focus();
      await page.keyboard.press("Shift+Tab");
      await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      await dialog.getByLabel("Nome da sprint").focus();
      const bounds = await dialog.boundingBox();
      expect(bounds).not.toBeNull();
      expect(Math.abs(bounds!.x + bounds!.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(2);
      expect(Math.abs(bounds!.y + bounds!.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(2);
      expect(bounds!.x).toBeGreaterThanOrEqual(8);
      expect(bounds!.y).toBeGreaterThanOrEqual(8);
      expect(bounds!.width).toBeLessThanOrEqual(viewport.width - 16);
      expect(bounds!.height).toBeLessThanOrEqual(viewport.height - 16);
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await expect(dialog.getByLabel("Cor da sprint")).toHaveValue("#005eb8");
      await page.screenshot({ path: testInfo.outputPath(`sprint-dialog-${viewport.width}-${theme}.png`), fullPage: true });
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(create).toBeFocused();
      expect(writes).toHaveLength(0);

      const edit = page.getByRole("button", { name: "Editar sprint", exact: true });
      await edit.click();
      const editing = page.getByRole("dialog", { name: "Editar sprint", exact: true });
      await expect(editing).toBeVisible();
      await expect(editing.getByLabel("Nome da sprint")).toHaveValue(sprint.name);
      await expect(editing.getByLabel("Cor da sprint")).toHaveValue(sprint.color);
      await expect(editing.getByLabel("Data de início")).toHaveValue(sprint.starts);
      await expect(editing.getByLabel("Data de término")).toHaveValue(sprint.ends);
      await editing.getByLabel("Cor da sprint").fill("#22aa44");
      await editing.getByRole("button", { name: "Salvar sprint" }).click();
      await expect(editing).toHaveCount(0);
      expect(writes).toEqual([{ method: "PUT", path: "/api/v1/sprints/19?expected_version=2", data: { name: sprint.name, color: "#22aa44", starts: sprint.starts, ends: sprint.ends, objective: "" } }]);
      await expect(edit).toBeFocused();
      expect(errors).toEqual([]);
    });
  }
}

test("cria sprint no diálogo e mantém o preenchimento após falha", async ({ page }) => {
  const api = await mockSprintApi(page);
  await page.goto("/sprints");
  await page.getByRole("button", { name: "+ Nova sprint" }).click();
  const dialog = page.getByRole("dialog", { name: "Nova sprint", exact: true });
  await dialog.getByLabel("Nome da sprint").fill("Sprint criada no modal");
  await dialog.getByLabel("Cor da sprint").fill("#008844");
  await dialog.getByLabel("Data de início").fill("2026-12-14");
  await dialog.getByLabel("Data de término").fill("2026-12-28");
  api.rejectNextSave();
  await dialog.getByRole("button", { name: "Criar sprint" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Não foi possível salvar");
  await expect(dialog.getByLabel("Nome da sprint")).toHaveValue("Sprint criada no modal");
  await expect(dialog.getByLabel("Cor da sprint")).toHaveValue("#008844");
  await dialog.getByRole("button", { name: "Criar sprint" }).click();
  await expect(dialog).toHaveCount(0);
  expect(api.writes).toHaveLength(2);
  expect(api.writes[1]).toMatchObject({ method: "POST", path: "/api/v1/sprints", data: { name: "Sprint criada no modal", color: "#008844" } });

  await page.getByRole("button", { name: "+ Nova sprint" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Fechar formulário da sprint" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(api.writes).toHaveLength(2);
});
