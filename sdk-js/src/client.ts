import { evaluate as evaluateFlag } from './evaluate';
import { readSseStream } from './sse';
import type { EvaluationContext, EvaluationResult, Ruleset } from './types';

export interface ClientOptions {
  /** Chave de SDK do ambiente, criada no painel. */
  sdkKey: string;
  /** Endereço do servidor do Interruptor, por exemplo `http://localhost:8080`. */
  baseUrl: string;
  /** Recebe mudanças por SSE. Com `false`, usa só polling. Padrão: `true`. */
  streaming?: boolean;
  /** Intervalo do polling de reserva, em milissegundos. Padrão: 30 000. */
  pollIntervalMs?: number;
  /** Implementação de `fetch`. Padrão: o `fetch` global (Node 18+ e navegadores). */
  fetch?: typeof fetch;
}

export interface InterruptorClient {
  /** Resolve quando o primeiro ruleset chega. Se a primeira carga falhar, rejeita com o motivo. */
  ready(): Promise<void>;
  /** Avalia a flag localmente. Antes da primeira carga, devolve `fallback`. */
  isEnabled(flagKey: string, context?: EvaluationContext, fallback?: boolean): boolean;
  /** Como `isEnabled`, mas devolve também o motivo da decisão. */
  evaluate(flagKey: string, context?: EvaluationContext, fallback?: boolean): EvaluationResult;
  on(event: 'change', listener: (changedKeys: string[]) => void): () => void;
  on(event: 'error', listener: (error: Error) => void): () => void;
  getRuleset(): Ruleset | undefined;
  /** Encerra o stream e os timers. */
  close(): void;
}

export class InterruptorError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'InterruptorError';
  }
}

const INITIAL_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;

interface Deferred {
  promise: Promise<void>;
  resolve(): void;
  reject(error: unknown): void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // Evita "unhandled rejection" quando ninguém chamou ready().
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

function changedKeys(previous: Ruleset | undefined, next: Ruleset): string[] {
  const keys = new Set([...Object.keys(previous?.flags ?? {}), ...Object.keys(next.flags)]);
  return [...keys].filter(
    (key) => JSON.stringify(previous?.flags[key]) !== JSON.stringify(next.flags[key]),
  );
}

const isAuthError = (error: unknown) =>
  error instanceof InterruptorError && (error.status === 401 || error.status === 403);

export function createClient(options: ClientOptions): InterruptorClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const streaming = options.streaming ?? true;
  const pollIntervalMs = options.pollIntervalMs ?? 30_000;
  const headers = { 'X-SDK-Key': options.sdkKey };
  const abort = new AbortController();
  const changeListeners = new Set<(keys: string[]) => void>();
  const errorListeners = new Set<(error: Error) => void>();

  let ruleset: Ruleset | undefined;
  let etag: string | undefined;
  let readiness = deferred();
  let isReady = false;
  let closed = false;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let backoffTimer: ReturnType<typeof setTimeout> | undefined;

  function notify<T>(listeners: Set<(value: T) => void>, value: T): void {
    for (const listener of listeners) {
      try {
        listener(value);
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }

  function reportError(error: unknown): void {
    if (closed) return;
    notify(errorListeners, error instanceof Error ? error : new InterruptorError(String(error)));
  }

  async function fetchRuleset(): Promise<void> {
    const response = await doFetch(`${baseUrl}/api/client/ruleset`, {
      headers: etag ? { ...headers, 'If-None-Match': etag } : headers,
      signal: abort.signal,
    });
    if (response.status === 304) return;
    if (!response.ok) {
      throw new InterruptorError(`Ruleset request failed with status ${response.status}`, response.status);
    }
    const next = (await response.json()) as Ruleset;
    if (closed || (ruleset && next.version < ruleset.version)) return;
    const first = ruleset === undefined;
    const keys = changedKeys(ruleset, next);
    ruleset = next;
    etag = response.headers.get('ETag') ?? undefined;
    if (first || keys.length > 0) notify(changeListeners, keys);
  }

  /** Busca o ruleset; trata prontidão, erros e chave inválida. */
  async function sync(): Promise<void> {
    try {
      await fetchRuleset();
      if (!isReady) {
        isReady = true;
        readiness.resolve();
      }
    } catch (error) {
      if (closed) return;
      if (!isReady) {
        const failed = readiness;
        readiness = deferred();
        failed.reject(error);
      }
      reportError(error);
      if (isAuthError(error)) stop();
    }
  }

  function startPolling(): void {
    if (closed || pollTimer !== undefined) return;
    pollTimer = setTimeout(async () => {
      pollTimer = undefined;
      await sync();
      startPolling();
    }, pollIntervalMs);
  }

  function stopPolling(): void {
    clearTimeout(pollTimer);
    pollTimer = undefined;
  }

  function wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      backoffTimer = setTimeout(resolve, ms);
    });
  }

  function onVersion(data: string): void {
    try {
      const { version } = JSON.parse(data) as { version: number };
      if (!ruleset || version > ruleset.version) void sync();
    } catch {
      // Evento malformado: o próximo evento ou o polling corrige.
    }
  }

  async function stream(): Promise<void> {
    let backoff = INITIAL_BACKOFF_MS;
    while (!closed) {
      try {
        const response = await doFetch(`${baseUrl}/api/client/stream`, {
          headers: { ...headers, Accept: 'text/event-stream' },
          signal: abort.signal,
        });
        if (!response.ok || !response.body) {
          throw new InterruptorError(`Stream request failed with status ${response.status}`, response.status);
        }
        stopPolling();
        backoff = INITIAL_BACKOFF_MS;
        await readSseStream(response.body, (event) => {
          if (event.event === 'version') onVersion(event.data);
        });
      } catch (error) {
        if (closed) return;
        reportError(error);
        if (isAuthError(error)) {
          stop();
          return;
        }
      }
      if (closed) return;
      startPolling();
      await wait(backoff);
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
    }
  }

  function stop(): void {
    closed = true;
    abort.abort();
    stopPolling();
    clearTimeout(backoffTimer);
  }

  void (async () => {
    await sync();
    if (closed) return;
    if (streaming) void stream();
    else startPolling();
  })();

  return {
    ready: () => (isReady ? Promise.resolve() : readiness.promise),
    isEnabled: (flagKey, context = {}, fallback = false) =>
      ruleset ? evaluateFlag(ruleset.flags[flagKey], context, fallback).value : fallback,
    evaluate: (flagKey, context = {}, fallback = false) =>
      ruleset
        ? evaluateFlag(ruleset.flags[flagKey], context, fallback)
        : { value: fallback, reason: 'CLIENT_NOT_READY' },
    on(event: 'change' | 'error', listener: ((keys: string[]) => void) | ((error: Error) => void)) {
      const set = (event === 'change' ? changeListeners : errorListeners) as Set<typeof listener>;
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
    getRuleset: () => ruleset,
    close: stop,
  } as InterruptorClient;
}
