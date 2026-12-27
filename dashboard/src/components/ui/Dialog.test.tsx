import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dialog } from "./Dialog";

// O jsdom não abre diálogos modais; basta o que o navegador faz com o foco e com `open`.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
    this.querySelector("button")?.focus();
  };
});
afterEach(cleanup);

function Page({ slow = false }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Apagar flag</button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Apagar flag?">
        <button onClick={() => (slow ? setTimeout(() => setOpen(false)) : setOpen(false))}>Cancelar</button>
      </Dialog>
    </>
  );
}

describe("Dialog", () => {
  it("devolve o foco para quem abriu, também no StrictMode do desenvolvimento", async () => {
    render(<Page />, { wrapper: StrictMode });

    await userEvent.click(screen.getByRole("button", { name: "Apagar flag" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Apagar flag" }));
  });

  it("ao fechar com a resposta de um pedido, o foco volta junto, sem passar pelo começo da página", async () => {
    render(<Page slow />);
    await userEvent.click(screen.getByRole("button", { name: "Apagar flag" }));
    const focused = new Promise((resolve) => new MutationObserver(() => resolve(document.activeElement)).observe(document.body, { childList: true, subtree: true }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    // O waitFor sai do act(), que rodaria os efeitos na hora: no navegador eles podem esperar.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await focused).toBe(screen.getByRole("button", { name: "Apagar flag" }));
  });
});
