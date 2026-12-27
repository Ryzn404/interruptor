import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MissedFailures } from "@/components/ui/MissedFailures";
import SdkKeysPage from "./page";

vi.mock("next/navigation", async () => ({ ...(await import("@/test/navigation")), useParams: () => ({ project: "loja" }) }));

const env = (key: string, name: string) => ({ key, name, sdkKey: `int-${key}-0123456789abcdef`, version: 3 });
const both = [env("staging", "Homologação"), env("production", "Produção")];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function backend(server: { environments: ReturnType<typeof env>[]; rotations?: number; rotateFails?: boolean; rotateGate?: Promise<void>; flags?: { key: string }[] }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        server.rotations = (server.rotations ?? 0) + 1;
        await server.rotateGate;
        return server.rotateFails ? json(409, { detail: "Tente de novo." }) : json(200, server.environments[0]);
      }
      if (url.endsWith("auth/me")) return json(200, { username: "admin", role: "ADMIN" });
      if (url.endsWith("admin/projects")) return json(200, [{ key: "loja", name: "Loja", createdAt: "", environments: both }]);
      if (url.endsWith("/environments")) return json(200, server.environments);
      return json(200, server.flags ?? []);
    }),
  );
}

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 60));
  });
const mount = async () => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, focusThrottleInterval: 0 }}>
      <MissedFailures>
        <SdkKeysPage />
      </MissedFailures>
    </SWRConfig>,
  );
  await settle();
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("Chaves de SDK", () => {
  it("clique duplo em Girar chave gira uma vez só", async () => {
    const server: Parameters<typeof backend>[0] = { environments: both };
    backend(server);
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Girar chave" }));
    const confirm = screen.getAllByText("Girar chave")[1];
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await settle();
    expect(server.rotations).toBe(1);
  });

  it("o erro de uma tentativa não aparece ao abrir a confirmação de novo", async () => {
    backend({ environments: both, rotateFails: true });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Girar chave" }));
    fireEvent.click(screen.getAllByText("Girar chave")[1]);
    await settle();
    expect(screen.getByText("Tente de novo.")).toBeTruthy();
    fireEvent.click(screen.getByText("Cancelar"));
    fireEvent.click(screen.getByRole("button", { name: "Girar chave" }));
    expect(screen.queryByText("Tente de novo.")).toBeNull();
  });

  it("se girar falha depois que o diálogo foi fechado, ele volta com o motivo", async () => {
    let release!: () => void;
    backend({ environments: both, rotateFails: true, rotateGate: new Promise((r) => (release = r)) });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Girar chave" }));
    fireEvent.click(screen.getAllByText("Girar chave")[1]);
    fireEvent(screen.getByText("Cancelar").closest("dialog")!, new Event("close"));
    expect(screen.queryByText("Cancelar")).toBeNull();

    release();
    await settle();
    expect(screen.getByText("Tente de novo.")).toBeTruthy();
  });

  it("se girar falha depois de trocar de aba, o aviso diz de qual ambiente era a chave", async () => {
    let release!: () => void;
    backend({ environments: both, rotateFails: true, rotateGate: new Promise((r) => (release = r)) });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Girar chave" }));
    fireEvent.click(screen.getAllByText("Girar chave")[1]);
    fireEvent.click(screen.getByText("Cancelar"));
    fireEvent.click(screen.getByRole("button", { name: "Produção" }));

    release();
    await settle();
    expect(screen.queryByRole("alert")?.textContent).toBe("Falha ao girar a chave de Homologação: Tente de novo.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    { closed: false, alert: "Falha ao girar a chave de Homologação: Tente de novo." },
    { closed: true, alert: undefined },
  ])("a falha ao girar que mal apareceu continua ao trocar de aba, a menos que a pessoa a tenha fechado: %o", async ({ closed, alert }) => {
    backend({ environments: both, rotateFails: true });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Girar chave" }));
    fireEvent.click(screen.getAllByText("Girar chave")[1]);
    await settle();
    expect(screen.getByText("Tente de novo.")).toBeTruthy();
    if (closed) fireEvent.click(screen.getByText("Cancelar"));
    fireEvent.click(screen.getByText("Produção"));
    expect(screen.queryByRole("alert")?.textContent).toBe(alert);
  });

  it("se o ambiente escolhido foi apagado, mostra o que sobrou", async () => {
    window.history.replaceState(null, "", "/?env=production");
    const server = { environments: both };
    backend(server);
    await mount();
    expect(screen.getByRole("heading", { name: "Chave de SDK de Produção" })).toBeTruthy();
    server.environments = [both[0]];
    await act(async () => {
      window.dispatchEvent(new window.Event("focus"));
    });
    await settle();
    expect(screen.getByRole("heading", { name: "Chave de SDK de Homologação" })).toBeTruthy();
  });

  it("se a flag do exemplo é apagada em outra tela, o código passa para a que o seletor mostra", async () => {
    const server = { environments: both, flags: [{ key: "primeira" }, { key: "segunda" }] };
    backend(server);
    await mount();
    const select = screen.getByLabelText<HTMLSelectElement>("Flag do exemplo");
    const code = () => screen.getByRole("region", { name: "Código de exemplo" }).textContent;
    fireEvent.change(select, { target: { value: "segunda" } });
    expect(code()).toContain("'segunda'");
    server.flags = [{ key: "primeira" }];
    act(() => void window.dispatchEvent(new window.Event("online")));
    await settle();
    expect(select.value).toBe("primeira");
    expect(code()).toContain("'primeira'");
  });

  it("com a chave na tela, o servidor que cai não vira um aviso de que ela não carregou", async () => {
    backend({ environments: both });
    await mount();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    act(() => void window.dispatchEvent(new window.Event("online")));
    await settle();
    expect(screen.getAllByRole("alert").map((e) => e.textContent)).toEqual(["Não foi possível atualizar. Os dados na tela podem estar velhos."]);
    expect(screen.getByTestId("sdk-key")).toBeTruthy();
  });

  it("Mostrar vira Ocultar sem também se anunciar como pressionado", async () => {
    backend({ environments: both });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(screen.getByTestId("sdk-key").textContent).toBe(both[0].sdkKey);
    expect(screen.getByRole("button", { name: "Ocultar" }).getAttribute("aria-pressed")).toBeNull();
  });

  it("projeto sem ambientes avisa em vez de ficar em branco", async () => {
    backend({ environments: [] });
    await mount();
    expect(screen.getByText(/Este projeto não tem ambientes/)).toBeTruthy();
  });
});
