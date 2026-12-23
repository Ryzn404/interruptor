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
const DECIMAL_COMMA = /^\s*(-?\d+),(\d+)\s*$/;
const VALUE = /\s*(?:"((?:[^"]|"")*)"\s*|([^,]*))(?:,|$)/g;

const isNumeric = (operator?: string) => operator === "greaterThan" || operator === "lessThan";

/** Valores separados por vírgula. Aspas guardam a vírgula que faz parte do valor; nos números, ela é decimal. */
export function parseValues(text: string, operator?: string): string[] {
  const decimal = isNumeric(operator) ? DECIMAL_COMMA.exec(text) : null;
  if (decimal) return [`${decimal[1]}.${decimal[2]}`];
  return [...text.matchAll(VALUE)]
    .map(([, quoted, plain]) => (quoted === undefined ? plain.trim() || null : quoted.replaceAll('""', '"')))
    .filter((v) => v !== null);
}

/** O contrário de `parseValues`. */
export const formatValues = (values: string[]) =>
  values.map((v) => (v === "" || /[",]|^\s|\s$/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)).join(", ");

/** Mesma validação do servidor; devolve a mensagem de erro ou null. */
export function validateRule(rule: Rule): string | null {
  if (rule.attribute.trim() === "") return "Informe o atributo.";
  if (rule.attribute.length > 64) return "O atributo pode ter até 64 caracteres.";
  if (rule.values.length === 0) return "Informe ao menos um valor.";
  if (rule.values.length > 100) return "Use no máximo 100 valores.";
  if (rule.values.some((v) => v.length > 255)) return "Cada valor pode ter até 255 caracteres.";
  if ((rule.operator === "equals" || isNumeric(rule.operator)) && rule.values.length !== 1) {
    return "Este operador aceita exatamente um valor.";
  }
  if (isNumeric(rule.operator) && !NUMERIC.test(rule.values[0])) return "Use um valor numérico, como 18 ou 2.5.";
  return null;
}

export function validateRules(rules: Rule[]): string | null {
  if (rules.length > 20) return "Use no máximo 20 regras.";
  for (const [i, rule] of rules.entries()) {
    const error = validateRule(rule);
    if (error) return `Regra ${i + 1}: ${error[0].toLowerCase()}${error.slice(1)}`;
  }
  if (JSON.stringify(rules).length > 60_000) return "As regras desta flag passam de 60.000 caracteres no total. Use menos valores.";
  return null;
}

export function describeRule(rule: Rule): string {
  const values = formatValues(rule.values);
  switch (rule.operator) {
    case "equals":
      return `${rule.attribute} = ${values}`;
    case "in":
      return `${rule.attribute} está em ${values}`;
    case "contains":
      return `${rule.attribute} contém ${values}`;
    case "greaterThan":
      return `${rule.attribute} > ${values}`;
    case "lessThan":
      return `${rule.attribute} < ${values}`;
    default:
      return `${rule.attribute} ${rule.operator} [${values}]`;
  }
}
