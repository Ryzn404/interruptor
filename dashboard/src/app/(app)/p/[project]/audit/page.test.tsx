import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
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

/** Duas por página, do mais novo para o mais antigo, como o servidor; o filtro por flag tem um evento só. */
function backend(events = [event(3, "f3"), event(2, "f2"), event(1, "f1")], fail: { more?: boolean; flags?: boolean } = {}, flags = [flagStub("x")], history: string[] = []) {
  const fetchMock = vi.fn((url: string) => {
    const parsed = new URL(url, "http://painel.local");
    if (parsed.pathname.endsWith("/audit")) {
      if (parsed.searchParams.get("flagKey")) return Promise.resolve(json({ items: [event(9, "x")], hasMore: false }));
      const before = Number(parsed.searchParams.get("before") ?? Infinity);
      if (fail.more && before !== Infinity) return Promise.resolve(new Response("{}", { status: 502 }));
      const older = events.filter((e) => e.id < before);
      return Promise.resolve(json({ items: older.slice(0, 2), hasMore: older.length > 2 }));
    }
    if (parsed.pathname.endsWith("/audit/flags")) return Promise.resolve(json(history));
    if (parsed.pathname.endsWith("/flags")) return Promise.resolve(fail.flags ? new Response("{}", { status: 502 }) : json(flags));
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

  it("se carregar mais falha, o aviso fica junto do botão, e clicar de novo continua", async () => {
    const fail = { more: true };
    backend(undefined, fail);
    await mount();
    const more = () => screen.getByRole("button", { name: "Carregar mais" });
    await userEvent.click(more());
    const alert = await screen.findByRole("alert");
    expect(screen.getByRole("list").compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(has(/criou a flag f3/)).toBe(true);
    await userEvent.click(more());

    fail.more = false;
    await userEvent.click(more());
    expect(await screen.findByText(/criou a flag f1/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("um evento novo entre uma página e outra não repete nem esconde os antigos", async () => {
    const events = [event(3, "f3"), event(2, "f2"), event(1, "f1")];
    backend(events);
    await mount();

    events.unshift(event(4, "f4"));
    await userEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText(/criou a flag f1/)).toBeTruthy();
    const keys = screen.getAllByRole("listitem").map((li) => /f\d/.exec(li.textContent ?? "")?.[0]);
    expect(keys).toEqual(["f4", "f3", "f2", "f1"]);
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
    expect(urls(fetchMock).some((u) => u.includes("flagKey=x"))).toBe(true);
    expect(urls(fetchMock).some((u) => u.includes("flagKey=x") && u.includes("before="))).toBe(false);
  });

  it("o filtro oferece também as flags apagadas, que só existem no histórico", async () => {
    const fetchMock = backend(undefined, undefined, [flagStub("x")], ["antiga", "x"]);
    await mount();
    const filter = screen.getByLabelText<HTMLSelectElement>("Filtrar por flag");
    expect([...filter.options].map((o) => o.text)).toEqual(["Todas as flags", "Flag x", "antiga (apagada)"]);
    await userEvent.selectOptions(filter, "antiga");
    expect(urls(fetchMock).some((u) => u.includes("flagKey=antiga"))).toBe(true);
  });

  it("sem a lista de flags, o filtro não chama de apagada uma flag que pode existir", async () => {
    backend(undefined, { flags: true }, undefined, ["x"]);
    await mount();
    expect([...screen.getByLabelText<HTMLSelectElement>("Filtrar por flag").options].map((o) => o.text)).toEqual(["Todas as flags"]);
  });

  it("se a flag do filtro é apagada em outra tela, o seletor continua dizendo o que a lista mostra", async () => {
    const flags = [flagStub("x")];
    backend(undefined, undefined, flags);
    await mount();
    const filter = screen.getByLabelText<HTMLSelectElement>("Filtrar por flag");
    await userEvent.selectOptions(filter, "x");
    await screen.findByText(/criou a flag x/);
    flags.length = 0;
    act(() => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(filter.selectedOptions[0].text).toBe("x (apagada)"));
    expect([filter.value, screen.getAllByRole("listitem").length]).toEqual(["x", 1]);
  });

  it("com eventos na tela, o servidor que cai não vira um aviso de que a auditoria não carregou", async () => {
    backend();
    await mount();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    act(() => void window.dispatchEvent(new Event("online")));
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível atualizar. Os dados na tela podem estar velhos.");
  });

  it("mantém a ordem vinda do servidor", async () => {
    backend();
    await mount();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items[0]).toMatch(/f3/);
    expect(items[1]).toMatch(/f2/);
  });
});
