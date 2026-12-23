import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InterruptorProvider } from "interruptor-sdk/react";
import { afterEach, describe, expect, it } from "vitest";
import { flag, memoryClient, ruleset } from "./fake-client";
import { StorePreview } from "./StorePreview";

const context = { userKey: "usuario-1", country: "BR", plan: "free" };

function renderStore() {
  const { client, publish } = memoryClient();
  render(
    <InterruptorProvider client={client}>
      <StorePreview context={context} />
    </InterruptorProvider>,
  );
  return publish;
}

afterEach(cleanup);

describe("StorePreview", () => {
  it("com tudo desligado mostra a loja antiga", () => {
    const publish = renderStore();
    act(() => publish(ruleset(1, [flag("banner-promocao", { enabled: false }), flag("novo-checkout", { enabled: false })])));
    expect(screen.queryByText(/promoção/i)).toBeNull();
    expect(screen.queryByText("Frete grátis")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Adicionar ao carrinho" }).length).toBeGreaterThan(0);
  });

  it("formata os preços a partir de centavos inteiros", () => {
    renderStore();
    expect(screen.getByText(/59,90/)).toBeTruthy();
    expect(screen.getByText(/289,90/)).toBeTruthy();
    expect(screen.getByText(/179,00/)).toBeTruthy();
  });

  it("os botões da loja somam no carrinho", async () => {
    renderStore();
    expect(screen.getByText(/carrinho \(0\)/i)).toBeTruthy();
    for (const button of screen.getAllByRole("button", { name: "Adicionar ao carrinho" })) await userEvent.click(button);
    expect(screen.getByText(/carrinho \(3\)/i)).toBeTruthy();
  });

  it("Comprar em 1 clique mostra a compra, e o carrinho volta com a flag desligada", async () => {
    const publish = renderStore();
    act(() => publish(ruleset(1, [flag("novo-checkout")])));
    await userEvent.click(screen.getAllByRole("button", { name: "Comprar em 1 clique" })[1]);
    expect(screen.getByText("Compra simulada: Tênis Urbano")).toBeTruthy();

    act(() => publish(ruleset(2, [flag("novo-checkout", { enabled: false })])));
    expect(screen.getByText("Carrinho (0)")).toBeTruthy();
  });

  it("mostra a faixa e o botão novo quando as flags estão ligadas, e reage à mudança", () => {
    const publish = renderStore();
    act(() =>
      publish(
        ruleset(1, [
          flag("banner-promocao"),
          flag("novo-checkout"),
          flag("frete-gratis"),
          flag("avaliacoes"),
          flag("tema-escuro"),
        ]),
      ),
    );
    expect(screen.getByText(/promoção/i)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Comprar em 1 clique" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Adicionar ao carrinho" })).toBeNull();
    expect(screen.getAllByText("Frete grátis").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/avaliações/).length).toBeGreaterThan(0);
    expect(screen.getByTestId("store").className).toContain("bg-slate-900");

    act(() => publish(ruleset(2, [flag("banner-promocao", { enabled: false }), flag("novo-checkout", { enabled: false })])));
    expect(screen.queryByText(/promoção/i)).toBeNull();
    expect(screen.getAllByRole("button", { name: "Adicionar ao carrinho" }).length).toBeGreaterThan(0);
  });
});
