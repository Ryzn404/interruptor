import { cleanup, render, screen, within } from "@testing-library/react";
import { bucketOf } from "interruptor-sdk";
import { afterEach, describe, expect, it } from "vitest";
import { FlagTable } from "./FlagTable";
import { flag, memoryClient, ruleset } from "./fake-client";

afterEach(cleanup);

function rowOf(key: string) {
  return screen.getByText(key).closest("tr") as HTMLElement;
}

describe("FlagTable", () => {
  it("traduz os motivos e mostra o bucket do rollout", () => {
    const userKey = "usuario-37";
    const bucket = bucketOf("a-rollout", userKey);
    // Um rollout que deixa o usuário dentro e outro que o deixa fora.
    const inside = Math.min(100, bucket + 1);
    const outside = bucket; // bucket < pct é falso quando pct == bucket
    const rs = ruleset(3, [
      flag("a-rollout", { rolloutPercentage: inside }),
      flag("b-fora", { rolloutPercentage: outside }),
      flag("c-desligada", { enabled: false }),
      flag("d-regra", { rules: [{ attribute: "country", operator: "equals", values: ["PT"] }] }),
    ]);
    const { client } = memoryClient(rs);
    render(<FlagTable client={client} ruleset={rs} context={{ userKey, country: "BR" }} />);

    expect(within(rowOf("a-rollout")).getByText("Dentro do rollout")).toBeTruthy();
    expect(within(rowOf("a-rollout")).getByText(`bucket ${bucket} de 100, liberado até ${inside}`)).toBeTruthy();
    expect(within(rowOf("b-fora")).getByText("Fora do rollout")).toBeTruthy();
    // Valor "Desligada" e motivo "Desligada" aparecem na mesma linha.
    expect(within(rowOf("c-desligada")).getAllByText("Desligada")).toHaveLength(2);
    expect(within(rowOf("d-regra")).getByText("Regra não bateu")).toBeTruthy();
  });

  it("sem userKey não mostra bucket", () => {
    const rs = ruleset(1, [flag("a", { rolloutPercentage: 50 })]);
    const { client } = memoryClient(rs);
    render(<FlagTable client={client} ruleset={rs} context={{ country: "BR" }} />);
    expect(screen.queryByText(/bucket/)).toBeNull();
  });

  it("antes do ruleset mostra Carregando", () => {
    const { client } = memoryClient();
    render(<FlagTable client={client} ruleset={undefined} context={{ userKey: "u" }} />);
    expect(screen.getByText("Carregando")).toBeTruthy();
  });
});
