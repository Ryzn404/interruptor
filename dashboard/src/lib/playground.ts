import type { EvaluationReason } from "interruptor-sdk";

const REASONS: Record<EvaluationReason, string> = {
  OUT_OF_ROLLOUT: "Fora do rollout",
  IN_ROLLOUT: "Dentro do rollout",
  TARGETING_MISS: "Regra não bateu",
  DISABLED: "Desligada",
  FLAG_NOT_FOUND: "Flag não existe",
  CLIENT_NOT_READY: "Carregando",
};

export const reasonLabel = (reason: EvaluationReason) => REASONS[reason] ?? reason;

export const describeBucket = (bucket: number, percentage: number) => `bucket ${bucket} de 100, liberado abaixo de ${percentage}`;

export function describeChange(version: number, changedKeys: string[], first: boolean, flagCount: number) {
  if (first) return `Ruleset v${version} carregado (${flagCount} ${flagCount === 1 ? "flag" : "flags"})`;
  return changedKeys.length > 0
    ? `Ruleset v${version} carregado (mudou: ${changedKeys.join(", ")})`
    : `Ruleset v${version} carregado`;
}

export const randomUser = () => `usuario-${Math.floor(Math.random() * 9000) + 1000}`;
