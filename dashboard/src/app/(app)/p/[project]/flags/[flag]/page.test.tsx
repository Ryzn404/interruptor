import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Flag, FlagConfig } from "@/lib/types";
import FlagPage from "./page";

vi.mock("next/navigation", () => ({
  useParams: () => ({ project: "loja", flag: "a" }),
  useRouter: () => ({ push: vi.fn() }),
}));

const cfg = (o: Partial<FlagConfig> = {}): FlagConfig => ({
  enabled: true,
  defaultValue: false,
  rolloutPercentage: 100,
  rules: [],
  updatedAt: "2026-01-01T00:00:00Z",
  ...o,
});
const mk = (production: Partial<FlagConfig>): Flag => ({
  key: "a",
  name: "Flag A",
  description: "",
  createdAt: "2026-01-01T00:00:00Z",
  environments: { production: cfg(production) },
});
const project = { key: "loja", name: "Loja", createdAt: "2026-01-01T00:00:00Z", environments: [{ key: "production", name: "Produção" }] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function backend(server: { config: Partial<FlagConfig> }, opts: { projectsFail?: boolean } = {}) {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        bodies.push(JSON.parse(String(init.body)));
        server.config = { ...server.config, ...JSON.parse(String(init.body)) };
        return Promise.resolve(json(200, mk(server.config)));
      }
      if (url.endsWith("auth/me")) return Promise.resolve(json(200, { username: "admin", role: "ADMIN" }));
      if (url.endsWith("admin/projects")) return Promise.resolve(opts.projectsFail ? json(500, { detail: "boom" }) : json(200, [project]));
      return Promise.resolve(json(200, [mk(server.config)]));
    }),
  );
  return bodies;
}

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 60));
  });
const mount = async () => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, focusThrottleInterval: 0, shouldRetryOnError: false }}>
      <FlagPage />
    </SWRConfig>,
  );
  await settle();
};
const slider = () => (screen.getByRole("slider") as HTMLInputElement).value;
const saveButton = () => screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement;
const refocus = async () => {
  await act(async () => {
    window.dispatchEvent(new window.Event("focus"));
  });
  await settle();
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("página da flag", () => {
  it("salva só o campo editado, sem desfazer a mudança de outra pessoa no rollout", async () => {
    const server = { config: { rolloutPercentage: 50 } as Partial<FlagConfig> };
    const bodies = backend(server);
    await mount();
    expect(slider()).toBe("50");

    server.config = { rolloutPercentage: 10 };
    await refocus();
    expect(slider()).toBe("10");
    expect(saveButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(saveButton());
    await settle();

    expect(bodies).toEqual([{ defaultValue: true }]);
  });

  it("mantém o rollout editado pelo usuário quando o servidor muda outro campo", async () => {
    const server = { config: { rolloutPercentage: 50 } as Partial<FlagConfig> };
    const bodies = backend(server);
    await mount();

    fireEvent.change(screen.getByRole("slider"), { target: { value: "70" } });
    server.config = { rolloutPercentage: 10 };
    await refocus();
    expect(slider()).toBe("70");

    fireEvent.click(saveButton());
    await settle();
    expect(bodies).toEqual([{ rolloutPercentage: 70 }]);
  });

  it("com a flag desligada diz que todos recebem false", async () => {
    backend({ config: { enabled: false, defaultValue: true } });
    await mount();
    expect(screen.getByText("Todos recebem false neste ambiente. O valor padrão só vale com a flag ligada.")).toBeTruthy();
  });

  it("avisa quando a lista de projetos falha", async () => {
    backend({ config: {} }, { projectsFail: true });
    await mount();
    expect(screen.getByRole("alert").textContent).toBe("Não foi possível carregar os projetos.");
  });
});
