import { evaluate } from "interruptor-sdk";
import type { EvaluationContext, FlagConfig, InterruptorClient, Ruleset } from "interruptor-sdk";

/** Cliente em memória para testes: o teste publica um ruleset e dispara `change`. */
export function memoryClient(initial?: Ruleset) {
  let current = initial;
  const listeners = new Set<(keys: string[]) => void>();
  const client = {
    ready: () => Promise.resolve(),
    isEnabled: (key: string, context: EvaluationContext = {}, fallback = false) =>
      current ? evaluate(current.flags[key], context, fallback).value : fallback,
    evaluate: (key: string, context: EvaluationContext = {}, fallback = false) =>
      current ? evaluate(current.flags[key], context, fallback) : { value: fallback, reason: "CLIENT_NOT_READY" as const },
    on: (event: string, listener: (keys: string[]) => void) => {
      if (event !== "change") return () => undefined;
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getRuleset: () => current,
    close: () => undefined,
  } as unknown as InterruptorClient;
  const publish = (next: Ruleset) => {
    current = next;
    for (const listener of listeners) listener(Object.keys(next.flags));
  };
  return { client, publish };
}

export function flag(key: string, overrides: Partial<FlagConfig> = {}): FlagConfig {
  return { key, enabled: true, defaultValue: false, rolloutPercentage: 100, rules: [], ...overrides };
}

export function ruleset(version: number, flags: FlagConfig[]): Ruleset {
  return { project: "loja", environment: "production", version, flags: Object.fromEntries(flags.map((f) => [f.key, f])) };
}
