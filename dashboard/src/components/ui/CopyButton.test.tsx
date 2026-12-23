import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "./CopyButton";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CopyButton", () => {
  it("avisa quando o navegador não deixa copiar", async () => {
    userEvent.setup();
    // Fora de HTTPS e localhost, o navegador nem oferece a área de transferência.
    vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
    render(<CopyButton text="abc" label="Copiar chave" />);
    await userEvent.click(screen.getByRole("button", { name: "Copiar chave" }));
    expect(await screen.findByRole("button", { name: "Não foi possível copiar" })).toBeTruthy();
  });
});
