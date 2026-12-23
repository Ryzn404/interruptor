import { describe, expect, it } from "vitest";
import { describeRule, formatValues, parseValues, validateRules } from "./rules";
import type { Rule } from "./types";

const rule = (o: Partial<Rule> = {}): Rule => ({ attribute: "plan", operator: "in", values: ["pro"], ...o });

describe("valores de uma regra", () => {
  it("separa por vírgula, sem espaços em volta nem valores vazios", () => {
    expect(parseValues(" BR, PT,  ,São Paulo ,")).toEqual(["BR", "PT", "São Paulo"]);
    expect(parseValues("  ")).toEqual([]);
  });

  it("aspas guardam a vírgula que faz parte do valor", () => {
    expect(parseValues('"São Paulo, SP", Recife')).toEqual(["São Paulo, SP", "Recife"]);
    expect(parseValues('5" de tela, "aberta')).toEqual(['5" de tela', '"aberta']);
  });

  it("o texto mostrado volta a ser os mesmos valores", () => {
    const values = ["BR", "", "São Paulo, SP", 'tela de 5"', '"', " com espaço ", "👩‍💻", ",", '","'];
    expect(parseValues(formatValues(values))).toEqual(values);
    expect(formatValues(["BR", "PT"])).toBe("BR, PT");
  });
});

describe("validateRules", () => {
  it("diz qual regra está errada", () => {
    expect(validateRules([rule(), rule({ values: [] })])).toBe("Regra 2: informe ao menos um valor.");
  });

  it("tem os mesmos limites do servidor", () => {
    expect(validateRules([rule({ attribute: "a".repeat(65) })])).toBe("Regra 1: o atributo pode ter até 64 caracteres.");
    expect(validateRules([rule({ values: Array.from({ length: 101 }, (_, i) => `v${i}`) })])).toBe("Regra 1: use no máximo 100 valores.");
    expect(validateRules([rule({ values: ["a".repeat(256)] })])).toBe("Regra 1: cada valor pode ter até 255 caracteres.");
    expect(validateRules([rule({ attribute: "a".repeat(64), values: ["a".repeat(255)] })])).toBeNull();
  });
});

describe("describeRule", () => {
  it("fala português", () => {
    expect(describeRule(rule({ values: ["pro", "vip"] }))).toBe("plan está em pro, vip");
    expect(describeRule(rule({ attribute: "email", operator: "contains", values: ["@x.com"] }))).toBe("email contém @x.com");
  });
});
