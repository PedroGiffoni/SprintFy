import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PlansView } from "./Plans";
import { api, setActiveBoardId } from "./api";
import type { Account, PlanBoard } from "./types";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  api: vi.fn(),
  setActiveBoardId: vi.fn(),
}));
const originalShowModal = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  "showModal",
);
const originalClose = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  "close",
);

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
  vi.mocked(api).mockImplementation(async (path, method) => {
    if (path === "/boards/eligible-members")
      return [{ id: 2, username: "Colega", role: "internal", active: true }];
    if (method === "POST") return { id: 20 };
    return { ok: true };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
afterAll(() => {
  for (const [name, descriptor] of [
    ["showModal", originalShowModal],
    ["close", originalClose],
  ] as const) {
    if (descriptor)
      Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});

const board: PlanBoard = {
  id: 19,
  name: "Quadro de teste",
  description: "Descrição atual",
  order_code: "OS 01",
  active: true,
  members: [{ id: 2, username: "Colega", role: "internal", active: true }],
  privacy: "shared",
};
const account: Account = {
  id: 1,
  username: "admin",
  role: "admin",
  csrf: "test",
  permissions: [],
  active_board_id: 19,
};

function renderPlans() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const onSelectBoard = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PlansView
          account={account}
          boards={[board]}
          isPending={false}
          isError={false}
          orders={[{ id: 1, code: "OS 01", name: "Ordem de teste" }]}
          run={async (action) => {
            try {
              await action();
            } catch {
              /* App reports the error; dialog retains it too. */
            }
          }}
          onSelectBoard={onSelectBoard}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onSelectBoard };
}

describe("janela de quadros", () => {
  it("cria quadro com descrição, O.S. e compartilhamento no diálogo", async () => {
    const { onSelectBoard } = renderPlans();
    fireEvent.click(screen.getByRole("button", { name: "Criar um quadro" }));
    const dialog = screen.getByRole("dialog", { name: "Criar um quadro" });
    expect(dialog).toHaveAttribute("open");
    fireEvent.change(within(dialog).getByLabelText("Nome do quadro"), {
      target: { value: "Quadro novo" },
    });
    fireEvent.change(within(dialog).getByLabelText("Descrição (opcional)"), {
      target: { value: "Objetivo do quadro" },
    });
    fireEvent.change(
      within(dialog).getByLabelText("O.S. vinculada (opcional)"),
      { target: { value: "OS 01" } },
    );
    fireEvent.click(
      await within(dialog).findByRole("checkbox", { name: /Colega/ }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Criar quadro" }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("/boards", "POST", {
        name: "Quadro novo",
        description: "Objetivo do quadro",
        order_code: "OS 01",
        user_ids: [2],
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(onSelectBoard).toHaveBeenCalledWith(20);
    expect(setActiveBoardId).toHaveBeenCalledWith(20);
  });
  it("edita com os dados atuais e mantém o preenchimento quando salvar falha", async () => {
    renderPlans();
    fireEvent.click(screen.getByRole("button", { name: "Compartilhar" }));
    const dialog = screen.getByRole("dialog", {
      name: /Compartilhar e editar/,
    });
    expect(within(dialog).getByLabelText("Nome do quadro")).toHaveValue(
      board.name,
    );
    expect(within(dialog).getByLabelText("Descrição (opcional)")).toHaveValue(
      board.description,
    );
    await within(dialog).findByRole("checkbox", { name: /Colega/ });
    vi.mocked(api).mockRejectedValueOnce(new Error("Falha ao salvar"));
    fireEvent.change(within(dialog).getByLabelText("Nome do quadro"), {
      target: { value: "Nome atualizado" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Falha ao salvar",
      ),
    );
    expect(dialog).toHaveAttribute("open");
    expect(within(dialog).getByLabelText("Nome do quadro")).toHaveValue(
      "Nome atualizado",
    );
    expect(api).toHaveBeenCalledWith(
      "/boards/19",
      "PUT",
      expect.objectContaining({ name: "Nome atualizado" }),
    );
  });
  it("cancela sem gravar e preserva a lista", () => {
    renderPlans();
    fireEvent.click(screen.getByRole("button", { name: "Criar um quadro" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `${board.name} OS 01` }),
    ).toBeInTheDocument();
    expect(api).not.toHaveBeenCalledWith("/boards", "POST", expect.anything());
  });
});
