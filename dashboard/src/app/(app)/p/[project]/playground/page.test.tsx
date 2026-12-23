import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InterruptorError } from "interruptor-sdk";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlaygroundPage from "./page";

vi.mock("next/navigation", async () => ({ ...(await import("@/test/navigation")), useParams: () => ({ project: "loja" }) }));

type Emit = (event: string, payload: unknown) => void;
const created = vi.hoisted(() => [] as { sdkKey: string; close: ReturnType<typeof vi.fn>; emit: Emit }[]);
vi.mock("interruptor-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("interruptor-sdk")>();
  return {
    ...actual,
    createClient: ({ sdkKey }: { sdkKey: string }) => {
      const close = vi.fn();
      const handlers = new Map<string, (payload: unknown) => void>();
      created.push({ sdkKey, close, emit: (event, payload) => handlers.get(event)?.(payload) });
      return {
        ready: () => Promise.resolve(),
        isEnabled: () => false,
        evaluate: (_k: string, _c: unknown, fallback = false) => ({ value: fallback, reason: "CLIENT_NOT_READY" }),
        on: (event: string, handler: (payload: unknown) => void) => {
          handlers.set(event, handler);
          return () => handlers.delete(event);
        },
        getRuleset: () => undefined,
        close,
      };
    },
  };
});

const environments = [
  { key: "staging", name: "Staging", sdkKey: "sdk-staging", version: 1 },
  { key: "production", name: "Produção", sdkKey: "sdk-production", version: 1 },
];

const mount = async (list: unknown[] = environments) => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify(list), { status: 200, headers: { "content-type": "application/json" } }))));
  const view = render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <PlaygroundPage />
    </SWRConfig>,
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  return view;
};

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  created.length = 0;
  vi.unstubAllGlobals();
});

describe("Playground", () => {
  it("fecha o cliente anterior ao trocar de ambiente e o atual ao sair", async () => {
    const { unmount } = await mount();
    expect(created.map((c) => c.sdkKey)).toEqual(["sdk-production"]);

    await userEvent.selectOptions(screen.getByLabelText("Ambiente"), "staging");
    expect(created.map((c) => c.sdkKey)).toEqual(["sdk-production", "sdk-staging"]);
    expect(created[0].close).toHaveBeenCalledTimes(1);
    expect(created[1].close).not.toHaveBeenCalled();

    unmount();
    expect(created[1].close).toHaveBeenCalledTimes(1);
  });

  it("começa no ambiente do endereço", async () => {
    window.history.replaceState(null, "", "/?env=staging");
    await mount();
    expect(created.map((c) => c.sdkKey)).toEqual(["sdk-staging"]);
  });

  it("conta em português que perdeu o servidor", async () => {
    await mount();
    act(() => created[0].emit("error", new InterruptorError("Failed to load ruleset: HTTP 503", 503)));
    act(() => created[0].emit("error", new InterruptorError("Invalid SDK key", 401)));
    act(() => created[0].emit("error", new TypeError("Failed to fetch")));
    expect(screen.getByText("Sem conexão com o servidor. Tentando de novo.")).toBeTruthy();
    expect(screen.getByText("O servidor respondeu com erro 503. Tentando de novo.")).toBeTruthy();
    expect(screen.getByText("A chave de SDK deste ambiente não vale mais. Buscando a nova.")).toBeTruthy();
  });

  it("quando a conexão volta, o último evento diz que voltou", async () => {
    await mount();
    act(() => created[0].emit("error", new TypeError("Failed to fetch")));
    act(() => created[0].emit("connect", undefined));
    const log = within(screen.getByRole("region", { name: "Registro de eventos" }));
    expect(log.getAllByRole("listitem")[0].textContent).toContain("Conectado. As mudanças chegam na hora.");
  });

  it("a mesma falha repetida não empurra o resto do registro para fora", async () => {
    await mount();
    act(() => {
      for (let i = 0; i < 30; i++) created[0].emit("error", new TypeError("Failed to fetch"));
    });
    expect(screen.getAllByText("Sem conexão com o servidor. Tentando de novo.")).toHaveLength(1);
    expect(screen.getByText("Conectando ao ambiente Produção")).toBeTruthy();
  });

  it("quando a chave é girada em outra tela, busca a nova e reconecta", async () => {
    const list = structuredClone(environments);
    await mount(list);
    list[1].sdkKey = "sdk-nova";
    await act(async () => {
      created[0].emit("error", new InterruptorError("Invalid SDK key", 401));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(created.map((c) => c.sdkKey)).toEqual(["sdk-production", "sdk-nova"]);
    expect(created[0].close).toHaveBeenCalledTimes(1);
  });

  it("com a loja na tela, o painel que cai não vira um aviso de que os ambientes não carregaram", async () => {
    await mount();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    act(() => void window.dispatchEvent(new Event("online")));
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível atualizar. Os dados na tela podem estar velhos.");
  });

  it("projeto sem ambientes avisa em vez de ficar em branco", async () => {
    await mount([]);
    expect(screen.getByText(/Este projeto não tem ambientes/)).toBeTruthy();
    expect(created).toEqual([]);
  });
});
