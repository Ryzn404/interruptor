import type { ScopedMutator } from "swr";
import { ApiError, flagsKey, patchFlagConfig } from "./api";
import type { Flag, FlagConfigPatch } from "./types";

export function errorMessage(e: unknown): string {
  return e instanceof ApiError ? e.detail : "Ocorreu um erro inesperado. Tente novamente.";
}

/** PATCH da configuração de uma flag com atualização otimista da lista em cache. */
export function updateFlagConfig(
  mutate: ScopedMutator,
  project: string,
  flagKey: string,
  env: string,
  patch: FlagConfigPatch,
): Promise<unknown> {
  return mutate<Flag[]>(flagsKey(project), patchFlagConfig(project, flagKey, env, patch) as Promise<unknown> as Promise<Flag[]>, {
    // Parte da lista exibida (com otimismos pendentes), não da confirmada: vários cliques seguidos se somam.
    optimisticData: (committed?: Flag[], displayed?: Flag[]) =>
      (displayed ?? committed ?? []).map((f) =>
        f.key === flagKey && f.environments[env]
          ? { ...f, environments: { ...f.environments, [env]: { ...f.environments[env], ...patch } } }
          : f,
      ),
    // O que vale é o que o servidor devolve na revalidação; não escrevemos a resposta do PATCH no cache.
    populateCache: false,
    rollbackOnError: true,
    revalidate: true,
  });
}
