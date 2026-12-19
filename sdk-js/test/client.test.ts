import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient, InterruptorError, type InterruptorClient } from '../src/index';
import { fakeServer, flag, ruleset, settle } from './fake-server';

const RULESET = '/api/client/ruleset';
const STREAM = '/api/client/stream';

let client: InterruptorClient | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  client?.close();
  client = undefined;
  vi.useRealTimers();
});

function start(server: ReturnType<typeof fakeServer>, options: { streaming?: boolean; pollIntervalMs?: number } = {}) {
  client = createClient({ sdkKey: 'int-production-teste', baseUrl: 'http://api.teste/', fetch: server.fetch, ...options });
  return client;
}

describe('createClient', () => {
  it('ready() resolve depois do primeiro GET do ruleset, enviando a chave de SDK', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { streaming: false });

    await c.ready();

    expect(server.count(RULESET)).toBe(1);
    expect(server.state.requests[0]?.headers.get('X-SDK-Key')).toBe('int-production-teste');
    expect(c.getRuleset()?.version).toBe(1);
  });

  it('antes da primeira carga, isEnabled devolve o fallback e evaluate diz CLIENT_NOT_READY', () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { streaming: false });

    expect(c.isEnabled('novo-checkout', { userKey: 'u1' })).toBe(false);
    expect(c.isEnabled('novo-checkout', { userKey: 'u1' }, true)).toBe(true);
    expect(c.evaluate('novo-checkout')).toEqual({ value: false, reason: 'CLIENT_NOT_READY' });
  });

  it('avalia localmente: checar flags não faz novas requisições', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout'), flag('frete-gratis', { enabled: false })]));
    const c = start(server, { streaming: false });
    await c.ready();

    for (let i = 0; i < 100; i++) c.isEnabled('novo-checkout', { userKey: `u${i}` });

    expect(c.isEnabled('novo-checkout', { userKey: 'u1' })).toBe(true);
    expect(c.evaluate('frete-gratis')).toEqual({ value: false, reason: 'DISABLED' });
    expect(c.evaluate('nao-existe', {}, true)).toEqual({ value: true, reason: 'FLAG_NOT_FOUND' });
    expect(server.count(RULESET)).toBe(1);
  });

  it('chave inválida (401) rejeita ready() com InterruptorError e para de tentar', async () => {
    const server = fakeServer(ruleset(1, []));
    server.state.rulesetStatus = 401;
    const c = start(server, { pollIntervalMs: 1000 });
    const errors: Error[] = [];
    c.on('error', (e) => errors.push(e));

    const failure = await c.ready().catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(InterruptorError);
    expect((failure as InterruptorError).status).toBe(401);
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();
    expect(server.state.requests).toHaveLength(1);
    expect(errors).toHaveLength(1);
  });

  it('evento version mais novo busca o ruleset com If-None-Match e emite change só com as chaves alteradas', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout'), flag('banner-promocao')]));
    const c = start(server);
    await c.ready();
    await settle();
    const changes: string[][] = [];
    c.on('change', (keys) => changes.push(keys));

    server.state.ruleset = ruleset(2, [flag('novo-checkout', { enabled: false }), flag('banner-promocao'), flag('tema-escuro')]);
    server.state.streams[0]?.push('event: version\ndata: {"version":2}\n\n');
    await settle();

    const lastRulesetRequest = server.state.requests.filter((r) => r.path === RULESET).at(-1);
    expect(lastRulesetRequest?.headers.get('If-None-Match')).toBe('"1"');
    expect(changes).toEqual([['novo-checkout', 'tema-escuro']]);
    expect(c.isEnabled('novo-checkout', { userKey: 'u1' })).toBe(false);
  });

  it('evento version igual ao atual não busca nada', async () => {
    const server = fakeServer(ruleset(5, [flag('novo-checkout')]));
    const c = start(server);
    await c.ready();
    await settle();

    server.state.streams[0]?.push('event: version\ndata: {"version":5}\n\n');
    await settle();

    expect(server.count(RULESET)).toBe(1);
  });

  it('resposta 304 no polling não emite change', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { streaming: false, pollIntervalMs: 1000 });
    await c.ready();
    const changes: string[][] = [];
    c.on('change', (keys) => changes.push(keys));

    await vi.advanceTimersByTimeAsync(1000);
    await settle();

    expect(server.count(RULESET)).toBe(2);
    expect(changes).toEqual([]);
  });

  it('sem streaming, o polling com ETag aplica mudanças', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { streaming: false, pollIntervalMs: 1000 });
    await c.ready();
    const changes: string[][] = [];
    c.on('change', (keys) => changes.push(keys));

    server.state.ruleset = ruleset(2, [flag('novo-checkout', { rolloutPercentage: 0 })]);
    await vi.advanceTimersByTimeAsync(1000);
    await settle();

    expect(changes).toEqual([['novo-checkout']]);
    expect(server.count(STREAM)).toBe(0);
  });

  it('ignora um ruleset com versão menor que a atual', async () => {
    const server = fakeServer(ruleset(3, [flag('novo-checkout')]));
    const c = start(server, { streaming: false, pollIntervalMs: 1000 });
    await c.ready();

    server.state.ruleset = ruleset(2, [flag('novo-checkout', { enabled: false })]);
    await vi.advanceTimersByTimeAsync(1000);
    await settle();

    expect(c.getRuleset()?.version).toBe(3);
    expect(c.isEnabled('novo-checkout', { userKey: 'u1' })).toBe(true);
  });

  it('quando o stream cai, faz polling e reconecta com backoff de 1 s, 2 s e 4 s; reconectar desliga o polling', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { pollIntervalMs: 4500 });
    await c.ready();
    await settle();
    expect(server.count(STREAM)).toBe(1);

    server.state.streamStatus = 503;
    server.state.streams[0]?.fail();
    await settle();

    await vi.advanceTimersByTimeAsync(999);
    expect(server.count(STREAM)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(server.count(STREAM)).toBe(2);
    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    expect(server.count(STREAM)).toBe(3);
    await vi.advanceTimersByTimeAsync(1500);
    await settle();
    expect(server.count(RULESET)).toBe(2);
    await vi.advanceTimersByTimeAsync(2500);
    await settle();
    expect(server.count(STREAM)).toBe(4);
    expect(server.count(RULESET)).toBe(2);

    server.state.streamStatus = 200;
    await vi.advanceTimersByTimeAsync(8000);
    await settle();
    expect(server.count(STREAM)).toBe(5);
    const rulesetCalls = server.count(RULESET);
    expect(rulesetCalls).toBe(4);

    await vi.advanceTimersByTimeAsync(60_000);
    await settle();
    expect(server.count(RULESET)).toBe(rulesetCalls);
    expect(c.getRuleset()?.version).toBe(1);
  });

  it('close() aborta o stream e para os timers', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { pollIntervalMs: 1000 });
    await c.ready();
    await settle();

    c.close();
    await settle();
    const requests = server.state.requests.length;
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();

    expect(server.state.streams[0]?.aborted).toBe(true);
    expect(server.state.requests).toHaveLength(requests);
  });
});
