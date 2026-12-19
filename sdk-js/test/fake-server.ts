import { vi } from 'vitest';
import type { FlagConfig, Ruleset } from '../src/index';

export const flag = (key: string, overrides: Partial<FlagConfig> = {}): FlagConfig => ({
  key,
  enabled: true,
  defaultValue: false,
  rolloutPercentage: 100,
  rules: [],
  ...overrides,
});

export const ruleset = (version: number, flags: FlagConfig[]): Ruleset => ({
  project: 'loja-exemplo',
  environment: 'production',
  version,
  flags: Object.fromEntries(flags.map((f) => [f.key, f])),
});

interface FakeStream {
  push(text: string): void;
  fail(): void;
  end(): void;
  aborted: boolean;
}

/** Servidor falso: responde ao ruleset com ETag e abre streams SSE controlados pelo teste. */
export function fakeServer(initial: Ruleset) {
  const state = {
    ruleset: initial,
    rulesetStatus: 200,
    streamStatus: 200,
    streams: [] as FakeStream[],
    requests: [] as Array<{ path: string; headers: Headers }>,
  };
  const encoder = new TextEncoder();

  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    state.requests.push({ path: url.pathname, headers });

    if (url.pathname === '/api/client/ruleset') {
      if (state.rulesetStatus !== 200) return new Response('{}', { status: state.rulesetStatus });
      const etag = `"${state.ruleset.version}"`;
      if (headers.get('If-None-Match') === etag) return new Response(null, { status: 304 });
      return new Response(JSON.stringify(state.ruleset), {
        status: 200,
        headers: { ETag: etag, 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/api/client/stream') {
      if (state.streamStatus !== 200) return new Response('', { status: state.streamStatus });
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const stream: FakeStream = {
        aborted: false,
        push: (text) => controller.enqueue(encoder.encode(text)),
        fail: () => controller.error(new TypeError('conexão perdida')),
        end: () => controller.close(),
      };
      const body = new ReadableStream<Uint8Array>({ start: (c) => { controller = c; } });
      init?.signal?.addEventListener('abort', () => {
        stream.aborted = true;
        try { controller.error(new DOMException('aborted', 'AbortError')); } catch { /* já fechado */ }
      });
      state.streams.push(stream);
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }

    return new Response('não encontrado', { status: 404 });
  });

  const count = (path: string) => state.requests.filter((r) => r.path === path).length;
  return { state, fetch, count };
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Deixa as promessas pendentes (fetch, json, leitura do stream) terminarem. */
export async function settle(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) await tick();
}
