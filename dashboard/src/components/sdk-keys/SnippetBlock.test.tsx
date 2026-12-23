import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SnippetBlock } from "./SnippetBlock";

const KEY = "sdk-production-abcdef0123456789";

afterEach(cleanup);

describe("SnippetBlock", () => {
  it("mascara a chave no código enquanto não é revelada, mas copia o código com a chave real", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    render(<SnippetBlock kind="node" sdkKey={KEY} baseUrl="http://localhost:8080" flagKey="novo-checkout" revealed={false} />);
    expect(document.body.textContent).not.toContain(KEY);
    expect(document.querySelector("pre")?.textContent).toContain("•");

    await user.click(screen.getByRole("button", { name: "Copiar código" }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain(KEY);
    expect(writeText.mock.calls[0][0]).not.toContain("•");
  });

  it("o código rola pelo teclado quando não cabe na tela", () => {
    render(<SnippetBlock kind="node" sdkKey={KEY} baseUrl="http://localhost:8080" flagKey="novo-checkout" revealed />);
    expect(screen.getByRole("region", { name: "Código de exemplo" }).tabIndex).toBe(0);
  });

  it("mostra a chave inteira no código quando revelada", () => {
    render(<SnippetBlock kind="react" sdkKey={KEY} baseUrl="http://localhost:8080" flagKey="novo-checkout" revealed />);
    expect(document.querySelector("pre")?.textContent).toContain(KEY);
  });
});
