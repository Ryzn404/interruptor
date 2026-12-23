import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./page";

vi.mock("next/navigation", () => import("@/test/navigation"));

const replace = vi.fn();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function login(search: string, response: Response | typeof fetch, username = "ana") {
  vi.stubGlobal("location", { origin: "http://painel.test", search, replace });
  vi.stubGlobal("fetch", response instanceof Response ? vi.fn().mockResolvedValue(response) : response);
  render(<LoginPage />);
  await userEvent.type(screen.getByLabelText("Usuário"), username);
  await userEvent.type(screen.getByLabelText("Senha"), "segredo");
  await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

afterEach(() => {
  cleanup();
  replace.mockClear();
  vi.unstubAllGlobals();
});

describe("login", () => {
  it("volta para a página que a pessoa tinha pedido", async () => {
    await login("?next=%2Fp%2Floja%2Fflags%2Fa%3Fenv%3Dstaging", json(200, {}));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("http://painel.test/p/loja/flags/a?env=staging"));
    expect(screen.getByText("Entre para voltar à página que você abriu.")).toBeTruthy();
  });

  it("sem página pedida, vai para o início", async () => {
    await login("", json(200, {}));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("http://painel.test/"));
  });

  it.each(["https://golpe.test", "//golpe.test", "/\\golpe.test", "/\t/golpe.test", "javascript:alert(1)", "http://["])(
    "não leva para fora do painel: %j",
    async (next) => {
      await login(`?next=${encodeURIComponent(next)}`, json(200, {}));
      await waitFor(() => expect(replace).toHaveBeenCalledWith("http://painel.test/"));
    },
  );

  it("um caminho disfarçado de outro site continua no painel", async () => {
    await login(`?next=${encodeURIComponent("/.//golpe.test")}`, json(200, {}));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("http://painel.test//golpe.test"));
  });

  it("se o navegador não guardou a sessão, diz o motivo em vez de voltar ao login em silêncio", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json(200, {})).mockResolvedValueOnce(json(401, {}));
    await login("", fetch);
    expect((await screen.findByRole("alert")).textContent).toContain("O navegador não guardou a sessão.");
    expect(fetch).toHaveBeenLastCalledWith("/api/backend/auth/me");
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Entrar" })).toBeTruthy();
  });

  it("antes de o JavaScript assumir a página não dá para enviar: a senha iria para o endereço", () => {
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(<LoginPage />);
    expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(true);
    // Ao recarregar, o Firefox devolve o botão ligado de antes, a não ser com autocomplete="off".
    expect(screen.getByRole("button").getAttribute("autocomplete")).toBe("off");
    // E, se mesmo assim algo enviar o formulário, a senha vai no corpo.
    expect(container.querySelector("form")!.method).toBe("post");
    render(<LoginPage />, { container, hydrate: true });
    expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(false);
  });

  it("o teclado do celular não estraga o usuário", async () => {
    await login("", json(200, {}), "ana ");
    expect(screen.getByLabelText("Usuário").getAttribute("autocapitalize")).toBe("none");
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual({ username: "ana", password: "segredo" });
  });

  it("mostra o motivo que o servidor deu", async () => {
    await login("", json(502, { detail: "Não foi possível falar com o servidor." }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível falar com o servidor.");
    expect(replace).not.toHaveBeenCalled();
  });
});
