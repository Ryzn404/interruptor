import { bucketOf } from './murmur3';
import type { ContextValue, EvaluationContext, EvaluationResult, FlagConfig, FlagRule } from './types';

/** Formato numérico aceito nas regras e em textos do contexto. Sem espaços, sem expoente. */
const NUMERIC = /^-?\d+(\.\d+)?$/;

function toNumber(value: ContextValue): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && NUMERIC.test(value)) return Number(value);
  return undefined;
}

function same(actual: string | number | boolean, expected: string): boolean {
  if (typeof actual === 'string') return actual === expected;
  if (typeof actual === 'boolean') return expected === String(actual);
  return NUMERIC.test(expected) && Number(expected) === actual;
}

/** Diz se o contexto satisfaz uma regra. Atributo ausente, `null` ou operador desconhecido nunca batem. */
export function matchesRule(rule: FlagRule, context: EvaluationContext): boolean {
  const actual = context[rule.attribute];
  if (actual === undefined || actual === null) return false;
  const values = rule.values ?? [];

  switch (rule.operator) {
    case 'equals':
      return values.length > 0 && same(actual, values[0]!);
    case 'in':
      return values.some((value) => same(actual, value));
    case 'contains':
      return typeof actual === 'string' && values.some((value) => actual.includes(value));
    case 'greaterThan':
    case 'lessThan': {
      const left = toNumber(actual);
      const right = toNumber(values[0]);
      if (left === undefined || right === undefined) return false;
      return rule.operator === 'greaterThan' ? left > right : left < right;
    }
    default:
      return false;
  }
}

/** Diz se o usuário está dentro da porcentagem de rollout desta flag. */
export function isInRollout(flagKey: string, userKey: ContextValue, percentage: number): boolean {
  if (percentage >= 100) return true;
  if (percentage <= 0) return false;
  if (typeof userKey !== 'string' || userKey === '') return false;
  return bucketOf(flagKey, userKey) < percentage;
}

/**
 * Avalia uma flag para um contexto. A ordem é a mesma do servidor Java:
 * inexistente → fallback; desligada → false; regra falha → valor padrão;
 * dentro do rollout → true; senão → false.
 */
export function evaluate(
  flag: FlagConfig | undefined,
  context: EvaluationContext = {},
  fallback = false,
): EvaluationResult {
  if (!flag) return { value: fallback, reason: 'FLAG_NOT_FOUND' };
  if (!flag.enabled) return { value: false, reason: 'DISABLED' };
  if (!(flag.rules ?? []).every((rule) => matchesRule(rule, context))) {
    return { value: flag.defaultValue, reason: 'TARGETING_MISS' };
  }
  return isInRollout(flag.key, context.userKey, flag.rolloutPercentage)
    ? { value: true, reason: 'IN_ROLLOUT' }
    : { value: false, reason: 'OUT_OF_ROLLOUT' };
}
