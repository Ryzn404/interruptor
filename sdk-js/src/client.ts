import { evaluate as evaluateFlag } from './evaluate';
import { readSseStream } from './sse';
import type { EvaluationContext, EvaluationResult, FlagConfig, Ruleset } from './types';

export interface ClientOptions {
  /** Chave de SDK do ambiente, criada no painel. */
  sdkKey: string;
  /** Endereço do servidor do Interruptor, por exemplo `http://localhost:8080`. */
  baseUrl: string;
  /** Recebe mudanças por SSE. Com `false`, usa só polling. Padrão: `true`. */
  streaming?: boolean;
  /** Intervalo do polling de reserva, em milissegundos. Padrão, também para 0 ou menos: 30 000. */
  pollIntervalMs?: number;
  /** Implementação de `fetch`. Padrão: o `fetch` global (Node 18+ e navegadores). */
  fetch?: typeof fetch;
}

export interface InterruptorClient {
  /**
   * Resolve quando o primeiro ruleset chega. Se uma tentativa falhar antes disso, rejeita com o
   * motivo; chamar de novo espera a próxima. Depois de 401/403 ou `close()`, sempre rejeita.
   */
  ready(): Promise<void>;
  /** Avalia a flag localmente. Antes da primeira carga, devolve `fallback`. */
  isEnabled(flagKey: string, context?: EvaluationContext, fallback?: boolean): boolean;
  /** Como `isEnabled`, mas devolve também o motivo da decisão. */
  evaluate(flagKey: string, context?: EvaluationContext, fallback?: boolean): EvaluationResult;
  on(event: 'change', listener: (changedKeys: string[]) => void): () => void;
  on(event: 'error', listener: (error: Error) => void): () => void;
  /** O stream abriu, pela primeira vez ou depois de uma queda: as mudanças chegam na hora. */
  on(event: 'connect', listener: () => void): () => void;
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

const DEFAULT_POLL_MS = 30_000;
/** O maior prazo do setTimeout. Acima dele o prazo vira 1 ms, e o polling, uma rajada. */
const MAX_TIMER_MS = 2 ** 31 - 1;
const INITIAL_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;
/** O servidor manda um comentário a cada 20 s. Sem nenhum byte por este tempo, a conexão morreu. */
const STREAM_IDLE_MS = 50_000;
/** Janelas do navegador com stream ao mesmo tempo. Em HTTP/1.1 ele só abre 6 conexões por endereço, e as buscas precisam das outras. */
const MAX_LIVE_WINDOWS = 4;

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

/** Entre metade e o total: se o servidor reinicia, os clientes não voltam todos no mesmo instante. */
const jitter = (ms: number) => ms * (0.5 + Math.random() / 2);

/**
 * Reserva uma das vagas de stream do navegador e devolve como soltá-la, ou `undefined` se estão todas em uso.
 * O Node também tem `navigator.locks`, mas não tem limite de conexões.
 */
async function reserveStream(baseUrl: string): Promise<(() => void) | undefined> {
  const unlimited = () => undefined;
  if (typeof document === 'undefined' || !navigator.locks) return unlimited;
  for (let i = 0; i < MAX_LIVE_WINDOWS; i++) {
    const release = await new Promise<(() => void) | undefined>((resolve) => {
      navigator.locks
        .request(`interruptor-stream-${i} ${baseUrl}`, { ifAvailable: true }, (lock) =>
          lock ? new Promise<void>((done) => resolve(() => done())) : resolve(undefined),
        )
        .catch(() => resolve(unlimited));
    });
    if (release) return release;
  }
  return undefined;
}

const isAuthError = (error: unknown) =>
  error instanceof InterruptorError && (error.status === 401 || error.status === 403);

export function createClient(options: ClientOptions): InterruptorClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const streaming = options.streaming ?? true;
  const pollIntervalMs =
    options.pollIntervalMs && options.pollIntervalMs > 0
      ? Math.min(options.pollIntervalMs, MAX_TIMER_MS)
      : DEFAULT_POLL_MS;
  const headers = { 'X-SDK-Key': options.sdkKey };
  const shutdown = new AbortController();
  const page = typeof document === 'undefined' ? undefined : document;
  const changeListeners = new Set<(keys: string[]) => void>();
  const errorListeners = new Set<(error: Error) => void>();
  const connectListeners = new Set<(nothing: undefined) => void>();

  let ruleset: Ruleset | undefined;
  let etag: string | undefined;
  let readiness = deferred();
  let isReady = false;
  let closed = false;

  /** O stream está entregando dados: não precisa de polling. */
  let connected = false;
  let syncing = false;
  let syncAgain = false;
  let lastSyncFailed = false;
  let retryDelay = INITIAL_BACKOFF_MS;
  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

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

  /** Um AbortSignal que dispara no close() ou depois de `ms` sem `touch()`. */
  function deadline(ms: number, message: string) {
    const controller = new AbortController();
    const onShutdown = () => controller.abort(shutdown.signal.reason);
    shutdown.signal.addEventListener('abort', onShutdown, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const touch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(new InterruptorError(message)), ms);
    };
    touch();
    return {
      signal: controller.signal,
      touch,
      cancel: () => controller.abort(),
      done: () => {
        clearTimeout(timer);
        shutdown.signal.removeEventListener('abort', onShutdown);
      },
    };
  }

  async function fetchRuleset(): Promise<void> {
    const limit = deadline(REQUEST_TIMEOUT_MS, `Ruleset request timed out after ${REQUEST_TIMEOUT_MS} ms`);
    try {
      const response = await doFetch(`${baseUrl}/api/client/ruleset`, {
        headers: etag ? { ...headers, 'If-None-Match': etag } : headers,
        signal: limit.signal,
      });
      if (response.status === 304) return;
      if (!response.ok) {
        throw new InterruptorError(`Ruleset request failed with status ${response.status}`, response.status);
      }
      const next = (await response.json()) as Ruleset;
      if (closed) return;
      const first = ruleset === undefined;
      const keys = changedKeys(ruleset, next);
      ruleset = next;
      etag = response.headers.get('ETag') ?? undefined;
      if (first || keys.length > 0) notify(changeListeners, keys);
    } finally {
      limit.done();
    }
  }

  function schedule(delay: number): void {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = undefined;
      void sync();
    }, delay);
  }

  function unschedule(): void {
    clearTimeout(syncTimer);
    syncTimer = undefined;
  }

  /**
   * Busca o ruleset, um GET por vez: respostas fora de ordem não existem, e a última sempre vale.
   * Falhou? Tenta de novo com backoff, mesmo com o stream conectado. Sem stream, vira polling.
   */
  async function sync(): Promise<void> {
    if (closed) return;
    if (syncing) {
      syncAgain = true;
      return;
    }
    syncing = true;
    unschedule();
    try {
      do {
        syncAgain = false;
        await fetchRuleset();
      } while (syncAgain && !closed);
      if (closed) return;
      lastSyncFailed = false;
      retryDelay = INITIAL_BACKOFF_MS;
      if (!isReady) {
        isReady = true;
        readiness.resolve();
      }
      if (!connected) schedule(pollIntervalMs);
    } catch (error) {
      if (closed) return;
      if (!isReady) {
        const failed = readiness;
        readiness = deferred();
        failed.reject(error);
      }
      reportError(error);
      if (closed) return;
      if (isAuthError(error)) {
        stop(error);
        return;
      }
      lastSyncFailed = true;
      schedule(jitter(connected ? retryDelay : Math.min(retryDelay, pollIntervalMs)));
      retryDelay = Math.min(retryDelay * 2, MAX_BACKOFF_MS);
    } finally {
      syncing = false;
    }
  }

  function onVersion(data: string): void {
    try {
      const { version } = JSON.parse(data) as { version: number };
      if (version !== ruleset?.version) void sync();
    } catch {
      // Evento malformado: o próximo evento ou o polling corrige.
    }
  }

  function wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      reconnectTimer = setTimeout(resolve, ms);
    });
  }

  const hidden = () => page?.visibilityState === 'hidden';

  /** A aba foi escondida ou voltou. Depois do close(), não resolve mais. */
  function visibilityChange(): Promise<void> {
    return new Promise((resolve) => {
      page?.addEventListener('visibilitychange', () => resolve(), { once: true, signal: shutdown.signal });
    });
  }

  /**
   * Aba escondida não fica com o stream: ela não precisa da mudança na hora, e a conexão faz falta às outras.
   * O polling continua, e o stream volta junto com a aba. Sem vaga, a janela também fica no polling.
   */
  async function stream(): Promise<void> {
    let backoff = INITIAL_BACKOFF_MS;
    while (!closed) {
      if (hidden()) {
        await visibilityChange();
        continue;
      }
      const release = await reserveStream(baseUrl);
      if (closed || hidden()) {
        release?.();
        continue;
      }
      if (!release) {
        await wait(pollIntervalMs);
        continue;
      }
      let paused = false;
      let openedAt = Infinity;
      const limit = deadline(STREAM_IDLE_MS, `Stream sent no data for ${STREAM_IDLE_MS} ms`);
      const pause = () => {
        paused = true;
        limit.cancel();
      };
      page?.addEventListener('visibilitychange', pause);
      try {
        const response = await doFetch(`${baseUrl}/api/client/stream`, {
          headers: { ...headers, Accept: 'text/event-stream' },
          signal: limit.signal,
        });
        const type = response.headers.get('Content-Type');
        if (!response.ok || !response.body || !type?.startsWith('text/event-stream')) {
          void response.body?.cancel().catch(() => undefined);
          throw new InterruptorError(
            `Stream request failed with status ${response.status} and content type ${type}`,
            response.status,
          );
        }
        await readSseStream(
          response.body,
          (event) => {
            if (event.event === 'version') onVersion(event.data);
          },
          () => {
            limit.touch();
            if (connected) return;
            // Só conta como conectado quando chega algum byte: um proxy pode segurar a resposta.
            connected = true;
            openedAt = Date.now();
            if (!lastSyncFailed) unschedule();
            notify(connectListeners, undefined);
          },
        );
      } catch (error) {
        if (closed) return;
        if (!paused) reportError(error);
        if (isAuthError(error)) {
          stop(error);
          return;
        }
      } finally {
        page?.removeEventListener('visibilitychange', pause);
        release();
        limit.done();
        connected = false;
      }
      if (closed) return;
      if (syncTimer === undefined && !syncing) schedule(pollIntervalMs);
      if (paused) continue;
      // Só um stream que durou zera a espera: se abrir e logo fechar, vale como falha.
      if (Date.now() - openedAt > backoff) backoff = INITIAL_BACKOFF_MS;
      await wait(jitter(backoff));
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
    }
  }

  function stop(reason: unknown): void {
    if (closed) return;
    closed = true;
    shutdown.abort();
    unschedule();
    clearTimeout(reconnectTimer);
    if (!isReady) readiness.reject(reason);
  }

  /** Só as flags do ruleset: `flags['constructor']` acharia uma propriedade herdada do JavaScript. */
  function findFlag(current: Ruleset, key: string): FlagConfig | undefined {
    return Object.prototype.hasOwnProperty.call(current.flags, key) ? current.flags[key] : undefined;
  }

  void (async () => {
    await sync();
    if (!closed && streaming) void stream();
  })();

  return {
    ready: () => readiness.promise,
    isEnabled: (flagKey, context = {}, fallback = false) =>
      ruleset ? evaluateFlag(findFlag(ruleset, flagKey), context, fallback).value : fallback,
    evaluate: (flagKey, context = {}, fallback = false) =>
      ruleset
        ? evaluateFlag(findFlag(ruleset, flagKey), context, fallback)
        : { value: fallback, reason: 'CLIENT_NOT_READY' },
    on(event: 'change' | 'error' | 'connect', listener: () => void) {
      const set = { change: changeListeners, error: errorListeners, connect: connectListeners }[event] as Set<() => void>;
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
    getRuleset: () => ruleset,
    close: () => stop(new InterruptorError('Client closed before the first ruleset arrived')),
  } as InterruptorClient;
}
