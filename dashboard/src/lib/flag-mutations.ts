import type { ScopedMutator } from "swr";
import { ApiError, flagsKey, patchFlagConfig } from "./api";
import type { Flag, FlagConfigPatch } from "./types";

export function errorMessage(e: unknown): string {
  return e instanceof ApiError ? e.detail : "Ocorreu um erro inesperado. Tente novamente.";
}

/** Quantas mudanças de cada lista de flags ainda não tiveram resposta. */
const unanswered = new Map<string, number>();

/** PATCH da configuração de uma flag com atualização otimista da lista em cache. */
export async function updateFlagConfig(
  mutate: ScopedMutator,
  project: string,
  flagKey: string,
  env: string,
  patch: FlagConfigPatch,
): Promise<void> {
  const list = flagsKey(project);
  const count = (change: number) => unanswered.set(list, (unanswered.get(list) ?? 0) + change);
  count(1);
  const request = patchFlagConfig(project, flagKey, env, patch).finally(() => count(-1));
  let failed = true;
  try {
    await mutate<Flag[]>(list, request as Promise<unknown> as Promise<Flag[]>, {
      // Parte da lista exibida (com otimismos pendentes), não da confirmada: vários cliques seguidos se somam.
      optimisticData: (committed?: Flag[], displayed?: Flag[]) =>
        (displayed ?? committed ?? []).map((f) =>
          f.key === flagKey && f.environments[env]
            ? { ...f, environments: { ...f.environments, [env]: { ...f.environments[env], ...patch } } }
            : f,
        ),
      // O que vale é a lista relida do servidor; não escrevemos a resposta do PATCH no cache.
      populateCache: false,
      rollbackOnError: true,
      revalidate: false,
    });
    failed = false;
  } finally {
    // O SWR releria no fim da mudança que começou por último. Uma anterior ainda sem resposta voltaria atrás na tela e
    // ficaria assim, então quem relê é a última a terminar. Só a falha não espera, para aparecer na hora.
    if (failed || !unanswered.get(list)) void mutate(list);
  }
}
