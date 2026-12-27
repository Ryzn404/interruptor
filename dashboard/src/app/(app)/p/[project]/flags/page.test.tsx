import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MissedFailures } from "@/components/ui/MissedFailures";
import type { Flag } from "@/lib/types";
import FlagsPage from "./page";

vi.mock("next/navigation", async () => ({ ...(await import("@/test/navigation")), useParams: () => ({ project: "loja" }) }));

const cfg = { enabled: false, defaultValue: false, rolloutPercentage: 100, rules: [], updatedAt: "2026-01-01T00:00:00Z" };
const flag: Flag = {
  key: "a",
  name: "Flag A",
  description: "",
  createdAt: "2026-01-01T00:00:00Z",
  environments: { production: cfg, staging: cfg },
};
const project = {
  key: "loja",
  name: "Loja",
  createdAt: "2026-01-01T00:00:00Z",
  environments: [
    { key: "production", name: "Produção" },
    { key: "staging", name: "Staging" },
  ],
};
const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });

interface Options {
  role?: "ADMIN" | "VIEWER";
  projectsFail?: boolean;
  patch?: () => Promise<Response>;
  environments?: { key: string; name: string }[];
}

function backend(opts: Options = {}) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return opts.patch?.() ?? new Promise<Response>(() => undefined);
    if (url.endsWith("auth/me")) return Promise.resolve(json(200, { username: "u", role: opts.role ?? "ADMIN" }));
    if (url.endsWith("admin/projects")) return Promise.resolve(opts.projectsFail ? json(500, { detail: "boom" }) : json(200, [{ ...project, environments: opts.environments ?? project.environments }]));
    return Promise.resolve(json(200, [flag, { ...flag, key: "promo", name: "Promoção de Verão" }]));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
const tree = (page: React.ReactNode) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
    <MissedFailures>{page}</MissedFailures>
  </SWRConfig>
);
const mount = () => render(tree(<FlagsPage />));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

describe("FlagsPage", () => {
  it("ADMIN pode mexer: interruptor e Nova flag habilitados", async () => {
    backend({ role: "ADMIN" });
    mount();
    await screen.findByRole("switch", { name: /Flag A/ });
    await waitFor(() => expect((screen.getByRole("switch", { name: /Flag A/ }) as HTMLButtonElement).disabled).toBe(false));
    expect((screen.getByRole("button", { name: "Nova flag" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("VIEWER (papel vindo da sessão) vê tudo desabilitado", async () => {
    const fetchMock = backend({ role: "VIEWER" });
    mount();
    await screen.findByRole("switch", { name: /Flag A/ });
    await settle();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("auth/me"))).toBe(true);
    expect((screen.getByRole("switch", { name: /Flag A/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Nova flag" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("ao trocar de aba, o erro que mal apareceu continua, com o nome do ambiente dele", async () => {
    backend({ patch: () => Promise.resolve(json(403, { detail: "Seu papel não permite esta ação." }, "application/problem+json")) });
    mount();
    await waitFor(() => expect((screen.getByRole("switch", { name: /Flag A/ }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("switch", { name: /Flag A/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("Seu papel não permite esta ação.");

    await userEvent.click(screen.getByRole("button", { name: "Staging" }));
    expect(screen.getByRole("alert").textContent).toBe("Falha ao ligar a flag Flag A em Produção: Seu papel não permite esta ação.");
  });

  it("avisa quando a lista de projetos falha, em vez de ficar em branco", async () => {
    backend({ projectsFail: true });
    mount();
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível carregar os projetos.");
  });

  it("com a lista na tela, o servidor que cai vira um aviso só, sem dizer que ela não carregou", async () => {
    backend();
    mount();
    await screen.findByText("Flag A");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    act(() => void window.dispatchEvent(new Event("online")));
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível atualizar. Os dados na tela podem estar velhos.");
    await settle();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("Flag A")).toBeTruthy();
  });

  it("leva o ambiente escolhido para a página da flag", async () => {
    backend();
    mount();
    await userEvent.click(await screen.findByRole("button", { name: "Staging" }));
    expect(window.location.search).toBe("?env=staging");
    expect(screen.getByRole("link", { name: "Flag A" }).getAttribute("href")).toBe("/p/loja/flags/a?env=staging");
    expect(screen.getByRole("switch", { name: "Flag A em Staging" })).toBeTruthy();
  });

  it("a busca ignora acentos e maiúsculas", async () => {
    backend();
    mount();
    await screen.findByRole("link", { name: "Flag A" });
    await userEvent.type(screen.getByLabelText("Buscar flags"), "PROMOCAO de verao");
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Promoção de Verão"]);
  });

  it("a flag criada aparece na lista mesmo com uma busca que não a acharia", async () => {
    const flags = [flag];
    const answer = backend().getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(((url: string, init?: RequestInit) => {
      if (init?.method === "POST") flags.push({ ...flag, ...(JSON.parse(init.body as string) as Flag) });
      return url.endsWith("/flags") ? Promise.resolve(json(200, flags)) : answer(url, init);
    }) as typeof fetch);
    mount();
    await screen.findByRole("switch", { name: /Flag A/ });
    await userEvent.type(screen.getByLabelText("Buscar flags"), "flag a");
    await userEvent.click(screen.getByRole("button", { name: "Nova flag" }));
    await userEvent.type(screen.getByLabelText("Chave"), "frete");
    await userEvent.type(screen.getByLabelText("Nome"), "Frete");
    await userEvent.click(screen.getByRole("button", { name: "Criar flag", hidden: true }));
    expect(await screen.findByRole("link", { name: "Frete" })).toBeTruthy();
  });

  it("se criar falha depois que o diálogo foi fechado, ele volta com o motivo e com o que foi digitado", async () => {
    let fail = () => {};
    const answer = backend().getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(((url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((resolve) => (fail = () => resolve(json(409, { detail: "Já existe uma flag com a chave a neste projeto." }))))
        : answer(url, init)) as typeof fetch);
    const typed = () => ["Chave", "Nome", "Descrição"].map((label) => screen.getByLabelText<HTMLInputElement>(label).value);
    mount();
    await screen.findByRole("switch", { name: /Flag A/ });
    await userEvent.click(screen.getByRole("button", { name: "Nova flag" }));
    await userEvent.type(screen.getByLabelText("Chave"), "a");
    await userEvent.type(screen.getByLabelText("Nome"), "Outra A");
    await userEvent.type(screen.getByLabelText("Descrição"), "Teste");
    await userEvent.click(screen.getByRole("button", { name: "Criar flag", hidden: true }));
    fireEvent(screen.getByLabelText("Chave").closest("dialog")!, new Event("cancel"));
    expect(screen.queryByLabelText("Chave")).toBeNull();

    fail();
    expect((await screen.findByRole("alert", { hidden: true })).textContent).toBe("Já existe uma flag com a chave a neste projeto.");
    expect(typed()).toEqual(["a", "Outra A", "Teste"]);

    await userEvent.click(screen.getByRole("button", { name: "Cancelar", hidden: true }));
    await userEvent.click(screen.getByRole("button", { name: "Nova flag" }));
    expect(typed()).toEqual(["", "", ""]);
    expect(screen.queryByRole("alert", { hidden: true })).toBeNull();
  });

  it.each(["antes", "depois"])("se criar falha pouco %s de a página trocar, o motivo aparece na outra", async (when) => {
    let fail = () => {};
    const answer = backend().getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(((url: string, init?: RequestInit) =>
      init?.method === "POST" ? new Promise<Response>((resolve) => (fail = () => resolve(json(502, { detail: "fora do ar" })))) : answer(url, init)) as typeof fetch);
    const { rerender } = mount();
    await screen.findByRole("switch", { name: /Flag A/ });
    await userEvent.click(screen.getByRole("button", { name: "Nova flag" }));
    await userEvent.type(screen.getByLabelText("Chave"), "frete");
    await userEvent.type(screen.getByLabelText("Nome"), "Frete");
    await userEvent.click(screen.getByRole("button", { name: "Criar flag", hidden: true }));
    if (when === "antes") {
      fail();
      await screen.findByRole("alert", { hidden: true });
    }
    rerender(tree(<p>Outra página</p>));
    fail();
    expect((await screen.findByRole("alert")).textContent).toBe("Falha ao criar a flag frete: fora do ar");
  });

  it("projeto sem ambientes explica por que não há flags na tela", async () => {
    backend({ environments: [] });
    mount();
    expect(await screen.findByText(/Este projeto não tem ambientes/)).toBeTruthy();
  });

  it("mostra carregando enquanto os projetos não chegam", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.endsWith("admin/projects")) return new Promise<Response>(() => undefined);
        return Promise.resolve(json(200, url.endsWith("auth/me") ? { username: "u", role: "ADMIN" } : [flag]));
      }),
    );
    mount();
    await settle();
    expect(screen.getByRole("status").textContent).toMatch(/Carregando/);
  });
});
