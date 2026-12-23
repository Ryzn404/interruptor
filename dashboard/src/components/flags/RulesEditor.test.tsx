import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Rule } from "@/lib/types";
import { RulesEditor } from "./RulesEditor";

function Host({ initial = [] as Rule[] }: { initial?: Rule[] }) {
  const [rules, setRules] = useState<Rule[]>(initial);
  return (
    <>
      <RulesEditor rules={rules} onChange={setRules} />
      <pre data-testid="out">{JSON.stringify(rules)}</pre>
    </>
  );
}

const out = () => JSON.parse(screen.getByTestId("out").textContent ?? "[]") as Rule[];

afterEach(cleanup);

describe("RulesEditor", () => {
  it("adiciona uma regra", async () => {
    render(<Host />);
    await userEvent.click(screen.getByRole("button", { name: "Adicionar regra" }));
    expect(screen.getByLabelText("Atributo")).toBeTruthy();
    expect(out()).toHaveLength(1);
    expect(out()[0].operator).toBe("equals");
  });

  it("o teclado do celular não muda maiúsculas nem corrige: a regra compara letra por letra", () => {
    render(<Host initial={[{ attribute: "country", operator: "equals", values: ["BR"] }]} />);
    for (const label of ["Atributo", "Valores"]) {
      const input = screen.getByLabelText(label);
      expect(["autocapitalize", "autocorrect", "spellcheck"].map((name) => input.getAttribute(name))).toEqual(["none", "off", "false"]);
    }
  });

  it("troca o operador e separa valores por vírgula", async () => {
    render(<Host />);
    await userEvent.click(screen.getByRole("button", { name: "Adicionar regra" }));
    await userEvent.type(screen.getByLabelText("Atributo"), "country");
    await userEvent.selectOptions(screen.getByLabelText("Operador"), "in");
    await userEvent.type(screen.getByLabelText("Valores"), "BR, PT,  ,US");
    expect(out()).toEqual([{ attribute: "country", operator: "in", values: ["BR", "PT", "US"] }]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("remove a regra", async () => {
    render(<Host initial={[{ attribute: "plan", operator: "equals", values: ["pro"] }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Remover regra 1" }));
    expect(out()).toEqual([]);
    expect(screen.queryByLabelText("Atributo")).toBeNull();
  });

  it("mostra erro para greaterThan não numérico", async () => {
    render(<Host initial={[{ attribute: "age", operator: "greaterThan", values: ["18"] }]} />);
    const values = screen.getByLabelText("Valores");
    await userEvent.clear(values);
    await userEvent.type(values, "abc");
    expect((screen.getByRole("alert")).textContent).toMatch(/numérico/i);
  });

  it("exige exatamente um valor para equals", async () => {
    render(<Host initial={[{ attribute: "plan", operator: "equals", values: ["pro"] }]} />);
    await userEvent.type(screen.getByLabelText("Valores"), ", free");
    expect((screen.getByRole("alert")).textContent).toMatch(/exatamente um valor/i);
  });

  it("editar uma regra não refaz o split dos valores de outra com vírgula", async () => {
    render(
      <Host
        initial={[
          { attribute: "city", operator: "in", values: ["São Paulo, SP"] },
          { attribute: "country", operator: "in", values: ["BR"] },
        ]}
      />,
    );
    await userEvent.type(screen.getAllByLabelText("Valores")[1], ", PT");
    expect(out()).toEqual([
      { attribute: "city", operator: "in", values: ["São Paulo, SP"] },
      { attribute: "country", operator: "in", values: ["BR", "PT"] },
    ]);
  });

  it("aceita a vírgula decimal do teclado brasileiro em maior e menor que", async () => {
    render(<Host initial={[{ attribute: "nota", operator: "greaterThan", values: ["4"] }]} />);
    await userEvent.type(screen.getByLabelText("Valores"), ",5");
    expect(out()[0].values).toEqual(["4.5"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("um valor com vírgula continua inteiro ao editar os valores da regra", async () => {
    render(<Host initial={[{ attribute: "city", operator: "in", values: ["São Paulo, SP"] }]} />);
    await userEvent.type(screen.getByLabelText("Valores"), ", Recife");
    expect(out()[0].values).toEqual(["São Paulo, SP", "Recife"]);
  });

  it("remover a última regra leva o foco para Adicionar regra", async () => {
    render(<Host initial={[{ attribute: "plan", operator: "equals", values: ["pro"] }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Remover regra 1" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar regra" }));
  });

  it("adicionar regra leva o foco para o atributo dela, e abrir a página não rouba o foco", async () => {
    render(<Host initial={[{ attribute: "country", operator: "equals", values: ["BR"] }]} />);
    expect(document.activeElement).toBe(document.body);
    await userEvent.click(screen.getByRole("button", { name: "Adicionar regra" }));
    expect(document.activeElement).toBe(screen.getAllByLabelText("Atributo")[1]);
  });

  it("cada regra é um grupo com nome, para saber de qual são os campos", () => {
    render(<Host initial={["pro", "free"].map((plan) => ({ attribute: "plan", operator: "equals", values: [plan] }))} />);
    const second = within(screen.getByRole("group", { name: "Regra 2" }));
    expect((second.getByLabelText("Valores") as HTMLInputElement).value).toBe("free");
  });

  it("mostra a mensagem do rollout quando não há regras", () => {
    render(<Host />);
    expect(screen.getByText("Sem regras, o rollout vale para todos os usuários.")).toBeTruthy();
  });
});
