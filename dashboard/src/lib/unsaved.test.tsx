import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUnsaved } from "./unsaved";

function Page({ dirty = true }: { dirty?: boolean }) {
  useUnsaved(dirty);
  return <a href="#outra">outra página</a>;
}

const confirm = vi.fn<(message?: string) => boolean>();
const navigation = new EventTarget();
/** `fireEvent` e `dispatchEvent` devolvem false quando alguém impede a ação do navegador. */
const click = (init?: MouseEventInit) => fireEvent.click(screen.getByRole("link"), init);
const reload = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
const traverse = (navigationType: string) => navigation.dispatchEvent(Object.assign(new Event("navigate", { cancelable: true }), { navigationType }));

beforeEach(() => {
  confirm.mockReset().mockReturnValue(false);
  vi.stubGlobal("confirm", confirm);
  vi.stubGlobal("navigation", navigation);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("edição não salva", () => {
  it("pergunta antes de seguir um link, e recusar fica na página", () => {
    render(<Page />);
    expect(click()).toBe(false);
    confirm.mockReturnValue(true);
    expect(click()).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("abrir em outra aba não pergunta", () => {
    render(<Page />);
    expect(click({ ctrlKey: true })).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("recarregar ou fechar pede a confirmação do navegador", () => {
    render(<Page />);
    expect(reload()).toBe(false);
  });

  it("o Voltar do navegador também pergunta", () => {
    render(<Page />);
    expect(traverse("traverse")).toBe(false);
    expect(traverse("replace")).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("sem edição, ou depois de salvar, ninguém pergunta nada", () => {
    const { rerender } = render(<Page />);
    rerender(<Page dirty={false} />);
    expect([click(), reload(), traverse("traverse")]).toEqual([true, true, true]);
    expect(confirm).not.toHaveBeenCalled();
  });
});
