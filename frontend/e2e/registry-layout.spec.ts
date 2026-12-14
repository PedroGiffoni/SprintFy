import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  for (const theme of ["light", "dark"]) {
    test(`cadastros em ${width}px e tema ${theme}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => localStorage.setItem("gestao-demandas-theme", value), theme);
      const services = [{ id: -1, name: "Serviço original", profile: "Analista", category: "Especializado", complexity: "Média", scope: "Escopo original", deliverables: "Relatório", evidence: "Documento", acceptance: "Revisão" }];
      const writes: unknown[] = [];
      await page.route("**/api/v1/**", async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname.replace("/api/v1", "");
        if (path === "/catalog/services" && request.method() === "POST") {
          const saved = { id: 1, ...request.postDataJSON() };
          services.push(saved);
          writes.push(saved);
          return route.fulfill({ status: 201, json: saved });
        }
        const data: Record<string, unknown> = {
          "/auth/me": { id: 1, username: "admin", role: "admin", permissions: ["manage_sprints", "manage_planning"], csrf: "mock", active_board_id: 2 },
          "/boards": [{ id: 2, name: "Quadro de teste", description: "", privacy: "personal", members: [], member_count: 0 }],
          "/boards/eligible-members": [{ id: 1, username: "Administrador", role: "admin", active: true }],
          "/catalog": { orders: [{ id: 1, code: "OS 01", name: "Teste" }], projects: [], services: services.map((service) => service.name) },
          "/catalog/services": services,
          "/config": { timezone: "America/Sao_Paulo" },
          "/me/profile": { id: 1, username: "admin", display_name: "Administrador", contact_email: "", contact_phone: "", photo_url: null },
          "/me/notification-preferences": { email_enabled: false, email_delivery_configured: false },
          "/me/push-configuration": { available: false, active_on_this_browser: false, device_count: 0, device_limit: 5 },
        };
        await route.fulfill({ json: data[path] ?? [] });
      });
      const screenshots = width === 390 && theme === "dark" || width === 1280 && theme === "light";
      const assertCentered = async () => {
        const dialog = page.getByRole("dialog");
        expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(true);
        const box = (await dialog.boundingBox())!;
        expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
        expect(Math.abs(box.y + box.height / 2 - 450)).toBeLessThan(2);
        expect(box.width).toBeLessThan(width);
        expect(box.height).toBeLessThan(900);
        expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      };

      await page.goto("/planos");
      const createBoard = page.getByRole("button", { name: "Criar um quadro" });
      await createBoard.click();
      await assertCentered();
      await expect(page.getByLabel("Nome do quadro")).toBeFocused();
      if (screenshots) await page.screenshot({ path: testInfo.outputPath(`quadro-${width}-${theme}.png`), fullPage: true });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(createBoard).toBeFocused();

      await page.goto("/profissionais");
      await page.getByRole("button", { name: "Novo profissional" }).click();
      const professional = page.getByRole("dialog", { name: "Cadastrar profissional" });
      const name = (await professional.getByLabel("Nome", { exact: true }).boundingBox())!;
      const email = (await professional.getByLabel("E-mail", { exact: true }).boundingBox())!;
      const role = (await professional.getByLabel("Cargo", { exact: true }).boundingBox())!;
      const seniority = (await professional.getByLabel("Senioridade", { exact: true }).boundingBox())!;
      expect(name.width).toBeGreaterThan(width === 390 ? 280 : 650);
      expect(Math.abs(name.width - email.width)).toBeLessThan(2);
      expect(email.y).toBeGreaterThan(name.y + name.height);
      if (width === 390) expect(seniority.y).toBeGreaterThan(role.y + role.height);
      else { expect(Math.abs(role.y - seniority.y)).toBeLessThan(2); expect(seniority.width).toBeGreaterThan(240); }
      expect(await professional.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      if (screenshots) await page.screenshot({ path: testInfo.outputPath(`profissional-${width}-${theme}.png`), fullPage: true });

      await page.goto("/catalogo-de-servicos");
      await expect(page.getByText("Serviço original", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Novo serviço" }).click();
      await assertCentered();
      await expect(page.getByLabel("Nome do serviço")).toBeFocused();
      if (screenshots) await page.screenshot({ path: testInfo.outputPath(`servico-${width}-${theme}.png`), fullPage: true });
      const dialog = page.getByRole("dialog", { name: "Novo serviço" });
      await dialog.getByLabel("Nome do serviço").fill("Serviço cadastrado no teste");
      await dialog.getByLabel("Descrição / Escopo").fill("Escopo preservado no banco");
      await dialog.getByRole("button", { name: "Criar serviço" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByText("Serviço cadastrado no teste", { exact: true })).toBeVisible();
      expect(writes).toHaveLength(1);
      await page.getByText("Serviço cadastrado no teste", { exact: true }).click();
      await expect(page.getByText("Escopo preservado no banco", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Limpar filtros" }).click();
      await expect(page.getByText("Serviço original", { exact: true })).toBeVisible();
    });
  }
}
