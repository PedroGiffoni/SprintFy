import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmAction } from "./confirmAction";

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

describe("confirmação de ações", () => {
  function prepare() {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function(this: HTMLDialogElement) { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function(this: HTMLDialogElement) { this.open = false; } });
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    return trigger;
  }
  it("só autoriza após confirmação e devolve o foco", async () => {
    const trigger = prepare();
    const result = confirmAction("Excluir quadro?");
    const buttons = document.querySelectorAll<HTMLButtonElement>("dialog button");
    expect(document.activeElement).toBe(buttons[0]);
    buttons[1].click();
    expect(await result).toBe(true);
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
  it("cancelar pelo teclado preserva a ação", async () => {
    prepare();
    const result = confirmAction("Descartar rascunho?");
    document.querySelector("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(await result).toBe(false);
  });
});
