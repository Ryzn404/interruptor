import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { MissedFailures } from "@/components/ui/MissedFailures";
import { useFlags } from "@/lib/api";
import type { Flag } from "@/lib/types";
import { FlagToggle } from "./FlagToggle";

const flag: Flag = {
  key: "novo-checkout",
  name: "Novo checkout",
  description: "",
  createdAt: "2026-01-01T00:00:00Z",
  environments: {
    production: { enabled: false, defaultValue: false, rolloutPercentage: 100, rules: [], updatedAt: "2026-01-01T00:00:00Z" },
  },
};

function Host({ canWrite = true }: { canWrite?: boolean }) {
  const { data } = useFlags("loja");
  if (!data) return <p>carregando</p>;
  return <FlagToggle project="loja" flag={data[0]} env={{ key: "production", name: "Produção" }} canWrite={canWrite} />;
}

const tree = (page: React.ReactNode) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    <MissedFailures>{page}</MissedFailures>
  </SWRConfig>
);
const renderHost = (canWrite = true) => render(tree(<Host canWrite={canWrite} />));

const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });

let patch: Mock<(url: string, init: RequestInit) => Promise<Response>>;
/** O que o servidor tem guardado. */
let enabled: boolean;

beforeEach(() => {
  enabled = false;
  patch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") return patch(url, init);
      return Promise.resolve(json(200, [{ ...flag, environments: { production: { ...flag.environments.production, enabled } } }]));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("FlagToggle", () => {
  it("muda na hora e chama PATCH", async () => {
    let release!: (r: Response) => void;
    patch.mockReturnValue(new Promise<Response>((res) => (release = res)));
    renderHost();
    const toggle = await screen.findByRole("switch");
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    await userEvent.click(toggle);
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
    expect(patch).toHaveBeenCalledWith(
      "/api/backend/admin/projects/loja/flags/novo-checkout/environments/production",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ enabled: true }) }),
    );

    const updated = { ...flag, environments: { production: { ...flag.environments.production, enabled: true } } };
    release(json(200, updated));
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true"));
  });

  it("volta ao estado anterior e mostra a mensagem quando a API responde 403", async () => {
    patch.mockResolvedValue(json(403, { detail: "Sem permissão para alterar flags." }, "application/problem+json"));
    renderHost();
    const toggle = await screen.findByRole("switch");
    await userEvent.click(toggle);
    expect((await screen.findByRole("alert")).textContent).toMatch("Sem permissão para alterar flags.");
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false"));
  });

  it("volta ao estado anterior e avisa quando a rede cai", async () => {
    patch.mockRejectedValue(new TypeError("Failed to fetch"));
    renderHost();
    await userEvent.click(await screen.findByRole("switch"));
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível falar com o servidor.");
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false"));
  });

  it("dá para fechar o aviso de erro, e o foco volta para o interruptor", async () => {
    patch.mockRejectedValue(new TypeError("Failed to fetch"));
    renderHost();
    await userEvent.click(await screen.findByRole("switch"));
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("switch"));
  });

  it("o erro some quando a flag chega ao estado pedido, como numa resposta que se perdeu depois de gravar", async () => {
    patch.mockRejectedValue(new TypeError("Failed to fetch"));
    renderHost();
    await userEvent.click(await screen.findByRole("switch"));
    await screen.findByRole("alert");
    enabled = true;
    act(() => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a falha que chega depois que a pessoa saiu da tela aparece onde ela estiver", async () => {
    let fail!: () => void;
    patch.mockReturnValue(new Promise<Response>((_, reject) => (fail = () => reject(new TypeError("Failed to fetch")))));
    const { rerender } = renderHost();
    await userEvent.click(await screen.findByRole("switch"));
    rerender(tree(<p>Outra página</p>));
    fail();
    expect((await screen.findByRole("alert")).textContent).toBe("Falha ao ligar a flag Novo checkout em Produção: Não foi possível falar com o servidor.");
  });

  it("a falha que mal apareceu quando a página trocou continua na outra", async () => {
    patch.mockRejectedValue(new TypeError("Failed to fetch"));
    const { rerender } = renderHost();
    await userEvent.click(await screen.findByRole("switch"));
    await screen.findByRole("alert");
    rerender(tree(<p>Outra página</p>));
    expect(screen.getByRole("alert").textContent).toBe("Falha ao ligar a flag Novo checkout em Produção: Não foi possível falar com o servidor.");
  });

  it.each([
    ["fechada", async () => void (await userEvent.click(screen.getByRole("button", { name: "Fechar" })))],
    ["vista por 5 segundos", () => Promise.resolve(void vi.setSystemTime(Date.now() + 5000))],
    [
      "que deixou de valer",
      async () => {
        enabled = true;
        act(() => void window.dispatchEvent(new Event("online")));
        await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      },
    ],
  ])("a falha %s não vai junto para a outra página", async (_, before) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    patch.mockRejectedValue(new TypeError("Failed to fetch"));
    const { rerender } = renderHost();
    await userEvent.click(await screen.findByRole("switch"));
    await screen.findByRole("alert");
    await before();
    rerender(tree(<p>Outra página</p>));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ignora novos cliques enquanto o PATCH da mesma flag não voltou, sem usar disabled", async () => {
    let release!: (r: Response) => void;
    patch.mockReturnValue(new Promise<Response>((res) => (release = res)));
    renderHost();
    const toggle = (await screen.findByRole("switch")) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-busy")).not.toBe("true");

    await userEvent.click(toggle);
    await userEvent.click(toggle);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(toggle.getAttribute("aria-busy")).toBe("true");
    expect(toggle.disabled).toBe(false);

    const updated = { ...flag, environments: { production: { ...flag.environments.production, enabled: true } } };
    release(json(200, updated));
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-busy")).not.toBe("true"));
  });

  it("fica desabilitado para VIEWER", async () => {
    renderHost(false);
    expect((await screen.findByRole("switch")) as HTMLButtonElement).toHaveProperty("disabled", true);
  });
});
