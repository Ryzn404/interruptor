import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { startTransition, useEffect, useState } from "react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useMissedFailure } from "@/components/ui/MissedFailures";
import { useUnsaved } from "@/lib/unsaved";
import AppLayout from "./layout";

const project = vi.hoisted(() => ({ key: "loja" }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async () => ({
  ...(await import("@/test/navigation")),
  useParams: () => ({ project: project.key }),
  usePathname: () => `/p/${project.key}/flags`,
  useRouter: () => ({ push }),
}));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const assign = vi.fn();
let logout: Mock<() => Promise<Response>>;
let role: string;

beforeEach(() => {
  assign.mockClear();
  project.key = "loja";
  role = "ADMIN";
  logout = vi.fn<() => Promise<Response>>();
  vi.stubGlobal("location", { assign, search: "?env=staging" });
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") return logout();
      if (url.endsWith("auth/me")) return Promise.resolve(json({ username: "ana", role }));
      return Promise.resolve(json(["Loja", "Outra"].map((name) => ({ key: name.toLowerCase(), name, createdAt: "2026-01-01T00:00:00Z", environments: [] }))));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const tree = (children: React.ReactNode) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    <AppLayout>{children}</AppLayout>
  </SWRConfig>
);
const renderLayout = (children: React.ReactNode = "conteúdo") => render(tree(children));
function Editing() {
  useUnsaved(true);
  return null;
}

describe("AppLayout", () => {
  it("as falhas de uma tela que já saiu ficam na próxima até serem fechadas, e o foco não se perde", async () => {
    let missed!: (failure: string) => void;
    function Asking() {
      const [, setFailure] = useState("");
      const report = useMissedFailure(null);
      useEffect(() => {
        missed = (failure) => {
          setFailure(failure);
          report(failure);
        };
      });
      return null;
    }
    const { rerender } = renderLayout(<Asking />);
    act(() => missed("ainda na tela"));
    expect(screen.queryByRole("alert")).toBeNull();

    rerender(tree("outra página"));
    act(() => missed("primeira"));
    act(() => missed("segunda"));
    expect(screen.getByRole("alert").textContent).toBe("primeirasegunda");
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("main").contains(document.activeElement)).toBe(true);
  });

  it("a falha que chega com a próxima página já sendo desenhada aparece nela", async () => {
    let fail!: () => void;
    const request = new Promise<void>((_, reject) => (fail = () => reject(new Error())));
    function Asking() {
      const [failure, setFailure] = useState<string | null>(null);
      const missed = useMissedFailure(failure);
      useEffect(() => {
        request.catch(() => {
          setFailure("não deu");
          missed("não deu");
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return null;
    }
    // Página demorada: o React para no meio para atender o navegador, e é aí que a falha chega.
    const drawSlowly = () => {
      for (const end = performance.now() + 20; performance.now() < end; );
      fail();
    };
    function Next() {
      drawSlowly();
      return <p>outra página</p>;
    }
    function Pages() {
      const [next, setNext] = useState(false);
      return (
        <>
          <button onClick={() => startTransition(() => setNext(true))}>Trocar</button>
          {next ? <Next /> : <Asking />}
        </>
      );
    }
    renderLayout(<Pages />);
    // Sem `act`, que desenharia a página de uma vez.
    screen.getByRole("button", { name: "Trocar" }).click();
    await screen.findByText("outra página");
    expect(screen.getByRole("alert").textContent).toBe("não deu");
  });

  it("Sair vai para o login quando o servidor apaga a sessão", async () => {
    logout.mockResolvedValue(new Response(null, { status: 204 }));
    renderLayout();
    await userEvent.click(screen.getByRole("button", { name: "Sair" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
  });

  it("Sair com a rede fora avisa e mantém a sessão", async () => {
    logout.mockRejectedValue(new TypeError("Failed to fetch"));
    renderLayout();
    await userEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível sair. Verifique a conexão e tente de novo.");
    expect(assign).not.toHaveBeenCalled();
  });

  it("com uma edição não salva, sair e trocar de projeto pedem confirmação", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    logout.mockResolvedValue(new Response(null, { status: 204 }));
    renderLayout(<Editing />);
    await screen.findByRole("option", { name: "Outra" });

    await userEvent.selectOptions(screen.getByLabelText("Projeto"), "outra");
    await userEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(push).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Projeto") as HTMLSelectElement).value).toBe("loja");

    confirm.mockReturnValue(true);
    await userEvent.selectOptions(screen.getByLabelText("Projeto"), "outra");
    expect(push).toHaveBeenCalledWith("/p/outra/flags");
    await userEvent.click(screen.getByRole("button", { name: "Sair" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
  });

  it("conta para quem só lê por que os botões não funcionam", async () => {
    role = "VIEWER";
    renderLayout();
    expect(await screen.findByText("VIEWER: só leitura")).toBeTruthy();
  });

  it("os links do menu levam o ambiente escolhido", async () => {
    renderLayout();
    expect((await screen.findByRole("link", { name: "Playground" })).getAttribute("href")).toBe("/p/loja/playground?env=staging");
  });

  it("projeto que não existe avisa e deixa escolher outro", async () => {
    project.key = "nao-existe";
    renderLayout();
    expect(await screen.findByText(/Projeto não encontrado/)).toBeTruthy();
    expect(screen.queryByText("conteúdo")).toBeNull();
    expect((screen.getByLabelText("Projeto") as HTMLSelectElement).value).toBe("");
    expect(screen.queryByRole("link", { name: "Playground" })).toBeNull();
  });
});
