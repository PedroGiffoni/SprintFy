import { test, expect } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`confirmação acessível em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.evaluate(async () => {
      const modulePath = "/src/confirmAction.ts";
      const { confirmAction } = await import(modulePath);
      const button = document.createElement("button");
      button.id = "confirmation-test-trigger";
      button.textContent = "Testar confirmação";
      button.onclick = () => { void confirmAction("Descartar o preenchimento desta tarefa?"); };
      document.body.append(button);
      button.focus();
    });
    const trigger = page.locator("#confirmation-test-trigger");
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Confirmar ação" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("button", { name: "Confirmar", exact: true })).toBeFocused();
    const bounds = await dialog.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}
