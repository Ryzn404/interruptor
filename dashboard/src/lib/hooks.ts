import { useSearchParams } from "next/navigation";
import { useMe } from "./api";
import type { EnvironmentSummary } from "./types";

/** VIEWER só lê; ADMIN também escreve. Enquanto carrega, não libera escrita. */
export function useCanWrite() {
  const { data } = useMe();
  return data?.role === "ADMIN";
}

/**
 * Ambiente escolhido, guardado em `?env=`: vale ao recarregar e ao ir da lista para uma flag. Um
 * ambiente que não existe mais cai no `preferred` e, sem ele, no primeiro. `query` vai nos links.
 */
export function useEnvChoice<E extends EnvironmentSummary>(environments: E[], preferred?: string) {
  const asked = useSearchParams().get("env");
  const find = (key?: string | null) => environments.find((e) => e.key === key);
  const env: E | undefined = find(asked) ?? find(preferred) ?? environments[0];
  return {
    env,
    query: env ? `?env=${env.key}` : "",
    choose: (key: string) => window.history.replaceState(null, "", `?env=${key}`),
  };
}
