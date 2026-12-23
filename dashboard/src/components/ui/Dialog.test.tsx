import { cleanup, render, screen } from "@testing-library/react";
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

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Apagar flag</button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Apagar flag?">
        <button onClick={() => setOpen(false)}>Cancelar</button>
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
});
