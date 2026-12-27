import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MissedFailures } from "@/components/ui/MissedFailures";
import type { Flag, FlagConfig } from "@/lib/types";
import FlagPage from "./page";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async () => ({
  ...(await import("@/test/navigation")),
  useParams: () => ({ project: "loja", flag: "a" }),
  useRouter: () => ({ push }),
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
  environments: { development: cfg({ rolloutPercentage: 7 }), production: cfg(production) },
});
const project = { key: "loja", name: "Loja", createdAt: "2026-01-01T00:00:00Z", environments: [{ key: "production", name: "Produção" }, { key: "development", name: "Desenvolvimento" }] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Options {
  projectsFail?: boolean;
  flagsFail?: boolean;
  /** Segura a resposta do PATCH até o teste liberar. */
  patchGate?: Promise<void>;
  patchFails?: boolean;
  deletes?: number;
  /** Segura a resposta do DELETE até o teste liberar. */
  deleteGate?: Promise<void>;
  deleteFails?: boolean;
  sessionEnded?: boolean;
  /** Ambiente apagado pela API, que some das flags e dos projetos ou, por um instante, só das flags. */
  gone?: { env: string; onlyFromFlags?: boolean };
}

function backend(server: { config: Partial<FlagConfig> }, opts: Options = {}) {
  const bodies: Record<string, unknown>[] = [];
  let deleted = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (opts.sessionEnded) return json(401, { detail: "Autenticação necessária." });
      if (init?.method === "DELETE") {
        await opts.deleteGate;
        if (opts.deleteFails) return json(502, { detail: "fora do ar" });
        opts.deletes = (opts.deletes ?? 0) + 1;
        const status = deleted ? 404 : 204;
        deleted = true;
        return status === 204 ? new Response(null, { status }) : json(404, { detail: "Flag a não encontrada no projeto loja." });
      }
      if (init?.method === "PATCH") {
        await opts.patchGate;
        if (opts.patchFails) return json(502, { detail: "fora do ar" });
        bodies.push(JSON.parse(String(init.body)));
        server.config = { ...server.config, ...JSON.parse(String(init.body)) };
        return Promise.resolve(json(200, mk(server.config)));
      }
      if (url.endsWith("auth/me")) return Promise.resolve(json(200, { username: "admin", role: "ADMIN" }));
      if (url.endsWith("admin/projects")) {
        if (opts.projectsFail) return Promise.resolve(json(500, { detail: "boom" }));
        const gone = opts.gone?.onlyFromFlags ? undefined : opts.gone?.env;
        return Promise.resolve(json(200, [{ ...project, environments: project.environments.filter((e) => e.key !== gone) }]));
      }
      if (opts.flagsFail) return Promise.resolve(json(502, { detail: "fora do ar" }));
      const flag = mk(server.config);
      if (opts.gone) delete flag.environments[opts.gone.env];
      return Promise.resolve(json(200, deleted ? [] : [flag]));
    }),
  );
  return bodies;
}

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 60));
  });
const tree = (page: React.ReactNode) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, focusThrottleInterval: 0, shouldRetryOnError: false }}>
    <MissedFailures>{page}</MissedFailures>
  </SWRConfig>
);
const mount = async () => {
  const view = render(tree(<FlagPage />));
  await settle();
  return view;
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
  push.mockClear();
  window.history.replaceState(null, "", "/");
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
    expect([saveButton().disabled, saveButton().getAttribute("aria-disabled")]).toEqual([false, "true"]);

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

  it("o que foi editado enquanto salvava continua na tela e pode ser salvo depois", async () => {
    let release!: () => void;
    const bodies = backend({ config: {} }, { patchGate: new Promise((r) => (release = r)) });
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole("checkbox"));

    release();
    await settle();

    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(saveButton());
    await settle();
    expect(bodies).toEqual([{ rolloutPercentage: 40 }, { defaultValue: true }]);
    expect([saveButton().disabled, saveButton().getAttribute("aria-disabled")]).toEqual([false, "true"]);
  });

  it("quem já voltou a um campo das regras não perde o foco quando o salvamento termina", async () => {
    let release = () => {};
    const patchGate = new Promise<void>((resolve) => (release = resolve));
    backend({ config: { rules: [{ attribute: "country", operator: "in", values: ["BR"] }] } }, { patchGate });
    await mount();
    fireEvent.change(screen.getByLabelText("Valores"), { target: { value: "BR, PT" } });
    fireEvent.click(saveButton());
    await settle();
    screen.getByLabelText("Valores").focus();
    release();
    await settle();
    expect(screen.getByRole("status").textContent).toBe("Alterações salvas.");
    expect(document.activeElement).toBe(screen.getByLabelText("Valores"));
  });

  it("regras mudadas por outra pessoa aparecem no editor que não foi mexido", async () => {
    const server: { config: Partial<FlagConfig> } = { config: { rules: [{ attribute: "country", operator: "in", values: ["BR"] }] } };
    backend(server);
    await mount();
    server.config = { rules: [{ attribute: "country", operator: "in", values: ["AR"] }] };
    await refocus();
    expect((screen.getByLabelText("Valores") as HTMLInputElement).value).toBe("AR");
  });

  it("uma falha passageira do servidor não apaga o que estava sendo editado", async () => {
    const opts: Options = {};
    backend({ config: {} }, opts);
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });

    opts.flagsFail = true;
    await refocus();
    expect(slider()).toBe("40");
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível");
    opts.flagsFail = false;
    await refocus();

    expect(slider()).toBe("40");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("avisa quando outra pessoa mudou o mesmo campo que está sendo editado", async () => {
    const server = { config: { rolloutPercentage: 10 } };
    backend(server);
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });
    expect(screen.queryByText(/mudou enquanto você editava/)).toBeNull();

    server.config = { rolloutPercentage: 80 };
    await refocus();
    expect(screen.getByText(/O rollout mudou enquanto você editava/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Descartar minha edição" }));

    expect(slider()).toBe("80");
    expect(screen.queryByText(/mudou enquanto você editava/)).toBeNull();
  });

  it("confere antes de salvar se outra pessoa mudou o campo, mesmo sem recarregar a tela", async () => {
    const server = { config: { rolloutPercentage: 10 } };
    const bodies = backend(server);
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });

    server.config = { rolloutPercentage: 80 };
    fireEvent.click(saveButton());
    await settle();
    expect(bodies).toEqual([]);
    expect(screen.getByText(/O rollout mudou enquanto você editava/)).toBeTruthy();

    fireEvent.click(saveButton());
    await settle();
    expect(bodies).toEqual([{ rolloutPercentage: 40 }]);
    expect(screen.queryByText(/mudou enquanto você editava/)).toBeNull();
  });

  it.each([true, false])("outra pessoa gravar o mesmo valor não é conflito (tela atualizada antes de salvar: %s)", async (refreshed) => {
    const server = { config: { rolloutPercentage: 10 } };
    backend(server);
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });

    server.config = { rolloutPercentage: 40 };
    if (refreshed) await refocus();
    expect(screen.queryByText(/mudou enquanto você editava/)).toBeNull();
    fireEvent.click(saveButton());
    await settle();
    expect(screen.getByRole("status").textContent).toBe("Alterações salvas.");
  });

  it("abre no ambiente do endereço e guarda a troca nele", async () => {
    window.history.replaceState(null, "", "/?env=development");
    backend({ config: { rolloutPercentage: 80 } });
    await mount();
    expect(slider()).toBe("7");

    fireEvent.click(screen.getByRole("button", { name: "Produção" }));
    expect(slider()).toBe("80");
    expect(window.location.search).toBe("?env=production");
    expect(screen.getByRole("link", { name: "← Flags" }).getAttribute("href")).toBe("/p/loja/flags?env=production");
  });

  it("trocar de ambiente guarda a edição de cada um e marca a aba", async () => {
    backend({ config: { rolloutPercentage: 50 } });
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Desenvolvimento" }));
    expect(slider()).toBe("7");
    expect([saveButton().disabled, saveButton().getAttribute("aria-disabled")]).toEqual([false, "true"]);

    fireEvent.click(screen.getByRole("button", { name: "Produção (edição não salva)" }));
    expect(slider()).toBe("70");
    fireEvent.click(saveButton());
    await settle();
    expect(screen.getByRole("button", { name: "Produção" })).toBeTruthy();
  });

  it("se a mudança falha com outro ambiente já aberto, o aviso aparece mesmo assim", async () => {
    let release!: () => void;
    backend({ config: {} }, { patchFails: true, patchGate: new Promise((r) => (release = r)) });
    await mount();
    fireEvent.click(screen.getByRole("switch", { name: "Flag A em Produção" }));
    fireEvent.click(screen.getByRole("button", { name: "Desenvolvimento" }));
    release();
    await settle();
    expect(screen.queryByRole("alert")?.textContent).toBe("Falha ao desligar a flag Flag A em Produção: fora do ar");
  });

  it("seguir um link com uma edição não salva pede confirmação", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    backend({ config: {} });
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("link", { name: "← Flags" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(slider()).toBe("70");
    confirm.mockRestore();
  });

  it.each([{ onlyFromFlags: false }, { onlyFromFlags: true }])("a edição num ambiente apagado pela API não prende mais ninguém na página: %o", async (gone) => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const opts: Options = {};
    window.history.replaceState(null, "", "/?env=development");
    backend({ config: { rolloutPercentage: 50 } }, opts);
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "70" } });

    opts.gone = { env: "development", ...gone };
    await refocus();
    expect(screen.queryByRole("button", { name: /Desenvolvimento/ })).toBeNull();
    expect(slider()).toBe("50");
    fireEvent.click(screen.getByRole("link", { name: "← Flags" }));
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("a sessão que termina no meio da edição não joga a edição fora", async () => {
    const opts: Options = {};
    const bodies = backend({ config: {} }, opts);
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "70" } });
    opts.sessionEnded = true;
    fireEvent.click(saveButton());
    await settle();
    expect(screen.getByText("Sua sessão terminou. Entre de novo em outra aba e salve outra vez.")).toBeTruthy();
    expect(slider()).toBe("70");

    opts.sessionEnded = false;
    fireEvent.click(saveButton());
    await settle();
    expect(bodies).toEqual([{ rolloutPercentage: 70 }]);
  });

  it("o erro ao salvar some quando a edição é desfeita, e não volta na próxima", async () => {
    backend({ config: { rolloutPercentage: 50 } }, { patchFails: true });
    await mount();
    const move = (value: string) => fireEvent.change(screen.getByRole("slider"), { target: { value } });
    move("70");
    fireEvent.click(saveButton());
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("fora do ar");
    move("50");
    expect(screen.queryByRole("alert")).toBeNull();
    move("60");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("voltar, durante o salvamento, ao valor que está sendo salvo não perde a edição se ele falhar", async () => {
    let release!: () => void;
    backend({ config: { rolloutPercentage: 50 } }, { patchFails: true, patchGate: new Promise((r) => (release = r)) });
    await mount();
    const move = (value: string) => fireEvent.change(screen.getByRole("slider"), { target: { value } });
    move("70");
    fireEvent.click(saveButton());
    await settle();
    move("60");
    move("70");
    release();
    await settle();
    expect(slider()).toBe("70");
    expect(screen.getByRole("alert").textContent).toBe("fora do ar");
  });

  it("descartar a edição não perde o foco", async () => {
    const server = { config: { rolloutPercentage: 10 } };
    backend(server);
    await mount();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });
    server.config = { rolloutPercentage: 80 };
    await refocus();
    fireEvent.click(screen.getByRole("button", { name: "Descartar minha edição" }));
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Configuração em Produção" }));
  });

  it("se apagar falha depois que o diálogo foi fechado, ele volta com o motivo", async () => {
    let release!: () => void;
    backend({ config: {} }, { deleteFails: true, deleteGate: new Promise((r) => (release = r)) });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Apagar flag" }));
    fireEvent.click(screen.getByText("Apagar"));
    fireEvent(screen.getByText("Apagar").closest("dialog")!, new Event("close"));
    expect(screen.queryByText("Apagar")).toBeNull();

    release();
    await settle();
    expect(screen.getByText("Apagar")).toBeTruthy();
    expect(screen.getByRole("alert", { hidden: true }).textContent).toBe("fora do ar");
  });

  it.each([
    { deleteFails: true, alert: "Falha ao apagar a flag a: fora do ar" },
    { deleteFails: false, alert: undefined },
  ])("quem apaga e vai para outra página fica nela, e só é avisado se falhar: %o", async ({ deleteFails, alert }) => {
    let release!: () => void;
    backend({ config: {} }, { deleteFails, deleteGate: new Promise((r) => (release = r)) });
    const { rerender } = await mount();
    fireEvent.click(screen.getByRole("button", { name: "Apagar flag" }));
    fireEvent.click(screen.getByText("Apagar"));
    rerender(tree(<p>Outra página</p>));

    release();
    await settle();
    expect(screen.queryByRole("alert")?.textContent).toBe(alert);
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    { closed: false, alert: "Falha ao apagar a flag a: fora do ar" },
    { closed: true, alert: undefined },
  ])("a falha ao apagar que mal apareceu vai para a outra página, a menos que a pessoa a tenha fechado: %o", async ({ closed, alert }) => {
    backend({ config: {} }, { deleteFails: true });
    const { rerender } = await mount();
    fireEvent.click(screen.getByRole("button", { name: "Apagar flag" }));
    fireEvent.click(screen.getByText("Apagar"));
    await settle();
    expect(screen.getByRole("alert", { hidden: true }).textContent).toBe("fora do ar");
    if (closed) fireEvent.click(screen.getByText("Cancelar"));
    rerender(tree(<p>Outra página</p>));
    expect(screen.queryByRole("alert")?.textContent).toBe(alert);
  });

  it("clique duplo em Apagar manda um pedido só e volta para a lista sem mostrar erro", async () => {
    const opts: Options = {};
    backend({ config: {} }, opts);
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Apagar flag" }));
    const confirm = screen.getByText("Apagar");
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await settle();

    expect(opts.deletes).toBe(1);
    expect(push).toHaveBeenCalledWith("/p/loja/flags?env=production");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Flag não encontrada.")).toBeNull();
  });
});
