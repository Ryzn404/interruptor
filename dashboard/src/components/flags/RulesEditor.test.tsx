import { cleanup, render, screen } from "@testing-library/react";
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

  it("mostra a mensagem do rollout quando não há regras", () => {
    render(<Host />);
    expect(screen.getByText("Sem regras, o rollout vale para todos os usuários.")).toBeTruthy();
  });
});
