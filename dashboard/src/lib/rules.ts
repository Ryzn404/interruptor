import type { Rule } from "./types";

export const OPERATORS = [
  { value: "equals", label: "é igual a" },
  { value: "in", label: "está em" },
  { value: "contains", label: "contém" },
  { value: "greaterThan", label: "é maior que" },
  { value: "lessThan", label: "é menor que" },
] as const;

export const operatorLabel = (op: string) => OPERATORS.find((o) => o.value === op)?.label ?? op;

const NUMERIC = /^-?\d+(\.\d+)?$/;

export function parseValues(text: string): string[] {
  return text
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v !== "");
}

/** Mesma validação do servidor; devolve a mensagem de erro ou null. */
export function validateRule(rule: Rule): string | null {
  if (rule.attribute.trim() === "") return "Informe o atributo.";
  if (rule.values.length === 0) return "Informe ao menos um valor.";
  const single = rule.operator === "equals" || rule.operator === "greaterThan" || rule.operator === "lessThan";
  if (single && rule.values.length !== 1) return "Este operador aceita exatamente um valor.";
  if ((rule.operator === "greaterThan" || rule.operator === "lessThan") && !NUMERIC.test(rule.values[0])) {
    return "Use um valor numérico, como 18 ou 2.5.";
  }
  return null;
}

export function validateRules(rules: Rule[]): string | null {
  if (rules.length > 20) return "Use no máximo 20 regras.";
  for (const rule of rules) {
    if (validateRule(rule)) return validateRule(rule);
  }
  return null;
}

export function describeRule(rule: Rule): string {
  const values = rule.values.join(", ");
  switch (rule.operator) {
    case "equals":
      return `${rule.attribute} = ${values}`;
    case "in":
      return `${rule.attribute} in [${values}]`;
    case "contains":
      return `${rule.attribute} contains ${values}`;
    case "greaterThan":
      return `${rule.attribute} > ${values}`;
    case "lessThan":
      return `${rule.attribute} < ${values}`;
    default:
      return `${rule.attribute} ${rule.operator} [${values}]`;
  }
}
