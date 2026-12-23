import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnvTabs } from "./EnvTabs";

const envs = [
  { key: "production", name: "Produção" },
  { key: "staging", name: "Staging" },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EnvTabs", () => {
  it("é um grupo de botões com aria-pressed, sem papel de aba", async () => {
    const onChange = vi.fn();
    render(<EnvTabs environments={envs} value="production" onChange={onChange} />);
    expect(screen.getByRole("group", { name: "Ambiente" })).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("button", { name: "Produção" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Staging" }).getAttribute("aria-pressed")).toBe("false");

    await userEvent.click(screen.getByRole("button", { name: "Staging" }));
    expect(onChange).toHaveBeenCalledWith("staging");
  });

  it("no celular, onde as abas rolam, a escolhida aparece", () => {
    // Fileira de 300 px com a aba escolhida entre 300 e 400.
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return this.textContent?.trim() === "Staging" ? 300 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    render(<EnvTabs environments={envs} value="staging" onChange={vi.fn()} />);
    expect(screen.getByRole("group", { name: "Ambiente" }).scrollLeft).toBe(200);
  });
});
