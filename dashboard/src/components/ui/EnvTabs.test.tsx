import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnvTabs } from "./EnvTabs";

const envs = [
  { key: "production", name: "Produção" },
  { key: "staging", name: "Staging" },
];

afterEach(cleanup);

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
});
