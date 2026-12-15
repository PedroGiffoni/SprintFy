import { expect, test, type Page } from "@playwright/test";

async function setup(page: Page, theme = "light") {
  await page.addInitScript((value) => localStorage.setItem("gestao-demandas-theme", value), theme);
  const rows = Array.from({ length: 35 }, (_, index) => ({ id: index + 1, name: `Sprint ${index + 1}`, color: "#005eb8", starts: "2026-12-14", ends: "2026-12-28", objective: "", state: "planned", owner_id: 1, version: 1 }));
  let reject = false;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (path.startsWith("/sprints/") && request.method() === "PUT") {
      if (reject) return route.fulfill({ status: 503, json: { detail: { message: "Falha de validação para conferir o aviso de erro." } } });
      Object.assign(rows.find((row) => row.id === Number(path.split("/")[2]))!, request.postDataJSON());
      return route.fulfill({ json: { ok: true } });
    }
    const bodies: Record<string, unknown> = {
      "/auth/me": { id: 1, username: "admin", role: "admin", permissions: ["manage_sprints", "manage_planning"], csrf: "mock", active_board_id: 2 },
      "/boards": [{ id: 2, name: "Quadro de teste", members: [], order_professionals: [] }],
      "/sprints": rows,
      "/catalog": { orders: [], projects: [], services: [] }, "/config": { timezone: "America/Sao_Paulo" },
      "/me/profile": { username: "admin", display_name: "Administrador", contact_email: "", contact_phone: "", photo_url: null },
      "/me/notification-preferences": { email_enabled: false }, "/me/push-configuration": { available: false },
      "/workspace/updates": { cursor: 1, changed: false, statuses: [], more: false },
    };
    return route.fulfill({ json: bodies[path] ?? [] });
  });
  await page.clock.install({ time: new Date("2026-12-15T12:00:00Z") });
  await page.goto("/sprints");
  await expect(page.getByRole("button", { name: "Editar sprint", exact: true }).last()).toBeVisible();
  await page.clock.pauseAt(new Date("2026-12-15T12:01:00Z"));
  return { reject: () => { reject = true; } };
}
async function saveLastSprint(page: Page) {
  await page.getByRole("button", { name: "Editar sprint", exact: true }).last().click();
  const dialog = page.getByRole("dialog", { name: "Editar sprint", exact: true });
  await dialog.getByLabel("Nome da sprint").fill("Sprint editada");
  await dialog.getByRole("button", { name: "Salvar sprint", exact: true }).click();
  await expect.poll(async () => {
    await page.clock.runFor(1);
    return await page.locator(".operation-success").isVisible() || await page.locator("#conteudo > .notice").isVisible();
  }).toBe(true);
}

for (const [width, theme] of [[1280, "light"], [390, "dark"]] as const) {
  test(`sucesso centralizado com página rolada, tema ${theme} e ${width}px; fecha em 3s`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 850 });
    await setup(page, theme);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await saveLastSprint(page);
    const card = page.locator(".operation-success");
    await expect(card).toBeVisible();
    const viewport = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: innerHeight, scroll: scrollY }));
    expect(viewport.scroll).toBeGreaterThan(300);
    const box = (await card.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(10);
    expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(2);
    expect(box.width).toBeLessThan(width);
    expect(await card.evaluate((element) => element.matches(":popover-open"))).toBe(true);
    await expect(page.getByRole("button", { name: "Editar sprint", exact: true }).last()).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath(`sucesso-${width}-${theme}.png`) });
    await page.clock.runFor(2_900);
    await expect(card).toBeVisible();
    await page.clock.runFor(100);
    await expect(card).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("fecha ao clicar fora, preserva cliques internos e pode fechar no X", async ({ page }) => {
  await setup(page);
  await saveLastSprint(page);
  const card = page.locator(".operation-success");
  await card.getByText("Operação realizada.", { exact: true }).click();
  await expect(card).toBeVisible();
  await page.mouse.click(20, 100);
  await expect(card).toHaveCount(0);
  await saveLastSprint(page);
  await card.getByRole("button", { name: "Fechar aviso" }).click();
  await expect(card).toHaveCount(0);
});

test("um novo sucesso reinicia os 3s; erros permanecem visíveis", async ({ page }) => {
  const api = await setup(page);
  await saveLastSprint(page);
  await page.clock.runFor(2_000);
  await saveLastSprint(page);
  await page.clock.runFor(1_100);
  await expect(page.locator(".operation-success")).toBeVisible();
  await page.clock.runFor(1_900);
  await expect(page.locator(".operation-success")).toHaveCount(0);
  api.reject();
  await saveLastSprint(page);
  await page.clock.runFor(10_000);
  await expect(page.locator("#conteudo > .notice")).toContainText("Falha de validação");
  await expect(page.locator(".operation-success")).toHaveCount(0);
});
