import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuditPage from "./page";

vi.mock("next/navigation", () => ({ useParams: () => ({ project: "loja" }) }));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const event = (id: number, flagKey: string) => ({
  id,
  createdAt: `2026-01-0${id}T10:00:00Z`,
  actor: "ana",
  action: "FLAG_CREATED",
  environment: null,
  flagKey,
  before: null,
  after: null,
});
const flagStub = (key: string) => ({ key, name: `Flag ${key}`, description: "", createdAt: "2026-01-01T00:00:00Z", environments: {} });

/** Três eventos no total, duas por página; o filtro por flag tem um só. */
function backend() {
  const fetchMock = vi.fn((url: string) => {
    const parsed = new URL(url, "http://painel.local");
    if (parsed.pathname.endsWith("/audit")) {
      const page = Number(parsed.searchParams.get("page") ?? 0);
      if (parsed.searchParams.get("flagKey")) return Promise.resolve(json({ items: [event(9, "x")], page: 0, size: 2, totalItems: 1 }));
      const pages = [[event(3, "f3"), event(2, "f2")], [event(1, "f1")]];
      return Promise.resolve(json({ items: pages[page] ?? [], page, size: 2, totalItems: 3 }));
    }
    if (parsed.pathname.endsWith("/flags")) return Promise.resolve(json([flagStub("x")]));
    return Promise.resolve(json([]));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const mount = async () => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <AuditPage />
    </SWRConfig>,
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
};
const has = (text: RegExp) => screen.queryByText(text) !== null;
const urls = (fetchMock: ReturnType<typeof backend>) => fetchMock.mock.calls.map(([url]) => String(url));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("página de auditoria", () => {
  it("carrega mais enquanto houver eventos e esconde o botão no fim", async () => {
    backend();
    await mount();
    expect(has(/criou a flag f3/) && has(/criou a flag f2/)).toBe(true);
    expect(has(/criou a flag f1/)).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText(/criou a flag f1/)).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Carregar mais" })).toBeNull();
  });

  it("trocar o filtro volta à primeira página", async () => {
    const fetchMock = backend();
    await mount();
    await userEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    await screen.findByText(/criou a flag f1/);

    await userEvent.selectOptions(screen.getByLabelText("Filtrar por flag"), "x");
    expect(await screen.findByText(/criou a flag x/)).toBeTruthy();
    expect(has(/criou a flag f3/)).toBe(false);
    expect(screen.queryByRole("button", { name: "Carregar mais" })).toBeNull();
    expect(urls(fetchMock).some((u) => u.includes("flagKey=x") && u.includes("page=0"))).toBe(true);
    expect(urls(fetchMock).some((u) => u.includes("flagKey=x") && u.includes("page=1"))).toBe(false);
  });

  it("mantém a ordem vinda do servidor", async () => {
    backend();
    await mount();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items[0]).toMatch(/f3/);
    expect(items[1]).toMatch(/f2/);
  });
});
