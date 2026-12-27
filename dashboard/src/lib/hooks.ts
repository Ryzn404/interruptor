import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useMe } from "./api";
import type { EnvironmentSummary } from "./types";

/** VIEWER só lê; ADMIN também escreve. Enquanto carrega, não libera escrita. */
export function useCanWrite() {
  const { data } = useMe();
  return data?.role === "ADMIN";
}

const never = () => () => {};

/** `false` no HTML que vem do servidor e `true` quando o JavaScript assume a página. */
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

/** `current` diz se o componente ainda está na tela: quem espera um pedido pode ter saído antes da resposta. */
export function useOnScreen() {
  const onScreen = useRef(false);
  useLayoutEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  return onScreen;
}

/** Numa fileira que rola, como as abas no celular, traz o item escolhido para o meio. */
export function useCentered<E extends HTMLElement>(chosen: string) {
  const ref = useRef<E>(null);
  useEffect(() => {
    const item = ref.current;
    const row = item?.parentElement;
    if (item && row) row.scrollLeft = item.offsetLeft - row.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
  }, [chosen]);
  return ref;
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
