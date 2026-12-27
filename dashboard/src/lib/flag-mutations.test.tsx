import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig, useSWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFlags } from "./api";
import { updateFlagConfig } from "./flag-mutations";
import type { Flag } from "./types";

const mk = (key: string, enabled: boolean): Flag => ({
  key,
  name: `Flag ${key.toUpperCase()}`,
  description: "",
  createdAt: "2026-01-01T00:00:00Z",
  environments: { production: { enabled, defaultValue: false, rolloutPercentage: 100, rules: [], updatedAt: "2026-01-01T00:00:00Z" } },
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Pending {
  key: string;
  enabled: boolean;
  resolve: (r: Response) => void;
  reject: (e: unknown) => void;
}

/** "Servidor" falso: guarda o estado e deixa o teste decidir quando cada PATCH volta. */
function fakeServer() {
  const state: Record<string, boolean> = { a: false, b: false };
  const pending: Pending[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        const key = /flags\/([^/]+)\/environments/.exec(url)![1];
        const { enabled } = JSON.parse(String(init.body)) as { enabled: boolean };
        return new Promise<Response>((resolve, reject) => pending.push({ key, enabled, resolve, reject }));
      }
      return Promise.resolve(json(200, Object.keys(state).map((k) => mk(k, state[k]))));
    }),
  );
  const apply = (p: Pending) => {
    state[p.key] = p.enabled;
    p.resolve(json(200, mk(p.key, p.enabled)));
  };
  return { state, pending, apply };
}

function Host() {
  const { data } = useFlags("loja");
  const { mutate } = useSWRConfig();
  if (!data) return <p>carregando</p>;
  return (
    <>
      {data.map((f) => {
        const on = f.environments.production.enabled;
        return (
          <button
            key={f.key}
            role="switch"
            aria-checked={on}
            aria-label={f.name}
            onClick={() => void updateFlagConfig(mutate, "loja", f.key, "production", { enabled: !on }).catch(() => undefined)}
          />
        );
      })}
    </>
  );
}

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
const isOn = (name: RegExp) => screen.getByRole("switch", { name }).getAttribute("aria-checked") === "true";
const A = /^Flag A/;
const B = /^Flag B/;

async function mount() {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, focusThrottleInterval: 0 }}>
      <Host />
    </SWRConfig>,
  );
  await settle();
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("updateFlagConfig", () => {
  it("ligar A e, antes da resposta, ligar B deixa as duas ligadas na tela e no servidor", async () => {
    const server = fakeServer();
    await mount();

    fireEvent.click(screen.getByRole("switch", { name: A }));
    fireEvent.click(screen.getByRole("switch", { name: B }));
    expect([isOn(A), isOn(B)]).toEqual([true, true]);

    server.apply(server.pending[0]);
    await settle();
    expect([isOn(A), isOn(B)]).toEqual([true, true]);

    server.apply(server.pending[1]);
    await settle();
    expect([isOn(A), isOn(B)]).toEqual([true, true]);
    expect(server.state).toEqual({ a: true, b: true });
  });

  it("se a primeira mudança termina depois da segunda, nenhuma volta atrás e a tela acaba igual ao servidor", async () => {
    const server = fakeServer();
    await mount();
    fireEvent.click(screen.getByRole("switch", { name: A }));
    fireEvent.click(screen.getByRole("switch", { name: B }));

    server.apply(server.pending[1]);
    await settle();
    expect([isOn(A), isOn(B)]).toEqual([true, true]);

    // Enquanto isso, outra pessoa desliga B.
    server.state.b = false;
    server.apply(server.pending[0]);
    await settle();
    expect([isOn(A), isOn(B)]).toEqual([true, false]);
  });

  it("uma falha aparece na hora, mesmo com outra mudança sem resposta", async () => {
    const server = fakeServer();
    await mount();
    fireEvent.click(screen.getByRole("switch", { name: A }));
    fireEvent.click(screen.getByRole("switch", { name: B }));

    server.pending[1].resolve(json(503, { detail: "não deu" }));
    await settle();
    expect(isOn(B)).toBe(false);

    server.apply(server.pending[0]);
    await settle();
    expect([isOn(A), isOn(B)]).toEqual([true, false]);
  });

  it("se a primeira falha depois de a segunda terminar, só ela volta atrás", async () => {
    const server = fakeServer();
    await mount();
    fireEvent.click(screen.getByRole("switch", { name: A }));
    fireEvent.click(screen.getByRole("switch", { name: B }));

    server.apply(server.pending[1]);
    await settle();
    server.pending[0].resolve(json(503, { detail: "não deu" }));
    await settle();
    expect([isOn(A), isOn(B)]).toEqual([false, true]);
  });

  it("ligar e desligar a mesma flag com o segundo PATCH caindo na rede mostra o que está no servidor", async () => {
    const server = fakeServer();
    await mount();

    fireEvent.click(screen.getByRole("switch", { name: A }));
    fireEvent.click(screen.getByRole("switch", { name: A }));
    expect(isOn(A)).toBe(false);

    server.apply(server.pending[0]);
    await settle();
    server.pending[1].reject(new TypeError("Failed to fetch"));
    await settle();

    expect(server.state.a).toBe(true);
    expect(isOn(A)).toBe(true);
  });
});
