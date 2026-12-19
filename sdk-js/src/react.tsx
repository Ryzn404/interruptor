import { createContext, useCallback, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { InterruptorClient } from './client';
import type { EvaluationContext } from './types';

const ClientContext = createContext<InterruptorClient | null>(null);

/** Disponibiliza o cliente do Interruptor para os componentes abaixo dele. */
export function InterruptorProvider({ client, children }: { client: InterruptorClient; children: ReactNode }) {
  return <ClientContext.Provider value={client}>{children}</ClientContext.Provider>;
}

export function useInterruptorClient(): InterruptorClient {
  const client = useContext(ClientContext);
  if (!client) {
    throw new Error('useFlag/useInterruptorClient precisam estar dentro de um <InterruptorProvider client={...}>.');
  }
  return client;
}

/**
 * Valor da flag para o contexto, sempre atualizado: o componente renderiza de novo
 * quando o ruleset muda (SSE ou polling). Antes da primeira carga, devolve `fallback`.
 */
export function useFlag(flagKey: string, context: EvaluationContext = {}, fallback = false): boolean {
  const client = useInterruptorClient();
  const subscribe = useCallback((onChange: () => void) => client.on('change', onChange), [client]);
  return useSyncExternalStore(
    subscribe,
    () => client.isEnabled(flagKey, context, fallback),
    () => fallback,
  );
}
