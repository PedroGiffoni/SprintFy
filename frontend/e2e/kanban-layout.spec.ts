import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`colunas uniformes e profissionais por quadro em ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((theme) => localStorage.setItem("gestao-demandas-theme", theme), width === 390 ? "dark" : "light");
    const ana = { id: 21, user_id: 11, name: "Ana vinculada", function: "Analista", active: true };
    const bruno = { id: 22, user_id: 12, name: "Bruno vinculado", function: "Analista", active: true };
    const outside = { id: 23, user_id: 13, name: "Fora de qualquer quadro", function: "Analista", active: true };
    const columns = [
      { key: "in_progress", title: "Fazendo", category: "in_progress", is_system: true, view_order: 0, wip_limit: 1 },
      { key: "done", title: "Concluído", category: "done", is_system: true, view_order: 1, wip_limit: 1 },
      { key: "custom_blocked", title: "Bloqueio", category: "in_progress", is_system: false, view_order: 2, wip_limit: 1 },
    ];
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
      const data: Record<string, unknown> = {
        "/auth/me": { id: 1, username: "admin", role: "admin", permissions: ["manage_sprints", "manage_planning"], csrf: "mock", active_board_id: 2 },
        "/boards": [2, 3, 4].map((id) => ({ id, name: `Quadro ${id}`, description: "", members: [], order_professionals: [], privacy: "personal" })),
        "/boards/2/suppliers": [ana], "/boards/3/suppliers": [bruno], "/boards/4/suppliers": [],
        "/suppliers": [ana, bruno, outside], "/board/columns": columns,
        "/catalog": { orders: [], projects: [], services: [] },
        "/config": { timezone: "America/Sao_Paulo" },
        "/me/profile": { id: 1, username: "admin", display_name: "Administrador", contact_email: "", contact_phone: "", photo_url: null },
        "/me/notification-preferences": { email_enabled: false, email_delivery_configured: false },
        "/me/push-configuration": { available: false, active_on_this_browser: false, device_count: 0, device_limit: 5 },
      };
      await route.fulfill({ json: data[path] ?? [] });
    });
    await page.goto("/planos/2");
    const filter = page.getByRole("combobox", { name: "Filtrar por profissional" });
    await expect(filter.locator("option")).toHaveText(["Profissional: Todos", ana.name]);
    await expect(page.getByText("Sem profissional", { exact: true })).toBeVisible();
    await expect(page.locator(".kanban-column")).toHaveCount(3);
    await expect(page.getByLabel(/Limite WIP/)).toHaveCount(0);
    await expect(page.getByText("WIP", { exact: true })).toHaveCount(0);
    await expect(page.locator(".kanban-card-count")).toHaveText(["0", "0", "0"]);
    const positions = await page.locator(".kanban-column").evaluateAll((elements) => elements.map((element) => ({
      category: element.querySelector(".kanban-column-category")!.getBoundingClientRect().y,
      tools: element.querySelector(".kanban-column-tools")!.getBoundingClientRect().y,
      add: element.querySelector(".kanban-column-add-task")!.getBoundingClientRect().y,
      slots: element.querySelector(".kanban-column-tools")!.children.length,
    })));
    for (const position of positions) {
      expect(Math.abs(position.category - positions[0].category)).toBeLessThan(1);
      expect(Math.abs(position.tools - positions[0].tools)).toBeLessThan(1);
      expect(Math.abs(position.add - positions[0].add)).toBeLessThan(1);
      expect(position.slots).toBe(4);
    }
    await expect(page.getByRole("button", { name: "Excluir Bloqueio", exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Excluir Fazendo", exact: true })).toHaveCount(0);
    if (width === 390) await page.getByRole("button", { name: "Editar Bloqueio", exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`kanban-${width}.png`), fullPage: true });
    await filter.selectOption(String(ana.id));
    await expect(filter).toHaveValue(String(ana.id));
    await page.evaluate(() => { history.pushState({}, "", "/planos/3"); dispatchEvent(new PopStateEvent("popstate")); });
    await expect(filter.locator("option")).toHaveText(["Profissional: Todos", bruno.name]);
    await expect(filter).toHaveValue("");
    await page.evaluate(() => { history.pushState({}, "", "/planos/4"); dispatchEvent(new PopStateEvent("popstate")); });
    await expect(filter.locator("option")).toHaveText(["Profissional: Todos"]);
    await expect(filter).toHaveValue("");
  });
}
