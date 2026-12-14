export function confirmAction(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const previous = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "confirmation-dialog panel";
    dialog.setAttribute("aria-labelledby", "confirmation-title");
    const title = document.createElement("h2");
    title.id = "confirmation-title";
    title.textContent = "Confirmar ação";
    const body = document.createElement("p");
    body.textContent = message;
    const actions = document.createElement("div");
    actions.className = "actions";
    const cancel = document.createElement("button");
    cancel.textContent = "Cancelar";
    const accept = document.createElement("button");
    accept.className = "primary";
    accept.textContent = "Confirmar";
    let finished = false;
    const finish = (value: boolean) => {
      if (finished) return;
      finished = true;
      dialog.close();
      dialog.remove();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      resolve(value);
    };
    cancel.onclick = () => finish(false);
    accept.onclick = () => finish(true);
    dialog.oncancel = (event) => { event.preventDefault(); finish(false); };
    dialog.onkeydown = (event) => {
      if (event.key !== "Tab") return;
      if (event.shiftKey && document.activeElement === cancel) { event.preventDefault(); accept.focus(); }
      else if (!event.shiftKey && document.activeElement === accept) { event.preventDefault(); cancel.focus(); }
    };
    actions.append(cancel, accept);
    dialog.append(title, body, actions);
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}
