import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import SdkKeysPage from "./page";

vi.mock("next/navigation", async () => ({ ...(await import("@/test/navigation")), useParams: () => ({ project: "loja" }) }));

const env = (key: string, name: string) => ({ key, name, sdkKey: `int-${key}-0123456789abcdef`, version: 3 });
const both = [env("staging", "Homologação"), env("production", "Produção")];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function backend(server: { environments: ReturnType<typeof env>[]; rotations?: number; rotateFails?: boolean; rotateGate?: Promise<void> }) {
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
      return json(200, []);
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
      <SdkKeysPage />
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

  it("projeto sem ambientes avisa em vez de ficar em branco", async () => {
    backend({ environments: [] });
    await mount();
    expect(screen.getByText(/Este projeto não tem ambientes/)).toBeTruthy();
  });
});
