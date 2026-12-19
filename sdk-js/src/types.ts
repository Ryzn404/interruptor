/** Operadores aceitos nas regras de público-alvo. */
export type RuleOperator = 'equals' | 'in' | 'contains' | 'greaterThan' | 'lessThan';

/** Uma condição sobre um atributo do contexto, por exemplo `country in [BR, PT]`. */
export interface FlagRule {
  attribute: string;
  operator: RuleOperator;
  values: string[];
}

/** Configuração de uma flag em um ambiente, como o servidor publica no ruleset. */
export interface FlagConfig {
  key: string;
  enabled: boolean;
  defaultValue: boolean;
  rolloutPercentage: number;
  rules: FlagRule[];
}

/** Tudo o que o SDK precisa para avaliar as flags de um ambiente sem ir à rede. */
export interface Ruleset {
  project: string;
  environment: string;
  version: number;
  flags: Record<string, FlagConfig>;
}

export type ContextValue = string | number | boolean | null | undefined;

/** Quem está usando a aplicação. `userKey` identifica o usuário no rollout. */
export interface EvaluationContext {
  userKey?: string;
  [attribute: string]: ContextValue;
}

export type EvaluationReason =
  | 'FLAG_NOT_FOUND'
  | 'DISABLED'
  | 'TARGETING_MISS'
  | 'IN_ROLLOUT'
  | 'OUT_OF_ROLLOUT'
  | 'CLIENT_NOT_READY';

export interface EvaluationResult {
  value: boolean;
  reason: EvaluationReason;
}
