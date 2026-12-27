import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient, InterruptorError, type InterruptorClient } from '../src/index';
import { fakeServer, flag, PING, ruleset, settle, versionEvent } from './fake-server';

const RULESET = '/api/client/ruleset';
const STREAM = '/api/client/stream';

let client: InterruptorClient | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  // Sem sorteio, as esperas são exatas. O sorteio tem o próprio teste.
  vi.spyOn(Math, 'random').mockReturnValue(1);
});

afterEach(() => {
  client?.close();
  client = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function start(server: ReturnType<typeof fakeServer>, options: { streaming?: boolean; pollIntervalMs?: number } = {}) {
  client = createClient({ sdkKey: 'int-production-teste', baseUrl: 'http://api.teste/', fetch: server.fetch, ...options });
  return client;
}

/** Avança o relógio com um ping a cada 20 s no stream atual, como o servidor faz. */
async function advanceWithPings(server: ReturnType<typeof fakeServer>, ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 20_000) {
    await vi.advanceTimersByTimeAsync(20_000);
    server.state.streams.at(-1)?.push(PING);
    await settle();
  }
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

  it('segue o servidor quando a versão volta (banco restaurado de um backup)', async () => {
    const server = fakeServer(ruleset(12, [flag('novo-checkout')]));
    const c = start(server);
    await c.ready();
    await settle();

    server.state.ruleset = ruleset(6, [flag('novo-checkout', { enabled: false })]);
    server.state.streams[0]?.push(versionEvent(6));
    await settle();

    expect(c.getRuleset()?.version).toBe(6);
    expect(c.isEnabled('novo-checkout', { userKey: 'u1' })).toBe(false);
  });

  it('se a busca depois de um evento falha, tenta de novo com backoff, mesmo com o stream conectado', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server);
    await c.ready();
    await settle();

    server.state.ruleset = ruleset(2, [flag('novo-checkout', { enabled: false })]);
    server.state.rulesetStatus = 503;
    server.state.streams[0]?.push(versionEvent(2));
    await settle();
    expect(server.count(RULESET)).toBe(2);
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(server.count(RULESET)).toBe(3);

    server.state.rulesetStatus = 200;
    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    expect(c.isEnabled('novo-checkout', { userKey: 'u1' })).toBe(false);

    const calls = server.count(RULESET);
    await advanceWithPings(server, 60_000);
    expect(server.count(RULESET)).toBe(calls);
  });

  it('se a primeira carga falha, tenta de novo e fica pronto, mesmo com o stream conectado', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    server.state.rulesetStatus = 503;
    const c = start(server);
    await expect(c.ready()).rejects.toMatchObject({ status: 503 });
    await settle();

    // A versão que o stream manda ao conectar já disparou a 2ª tentativa; a 3ª vem 2 s depois.
    expect(server.count(RULESET)).toBe(2);
    server.state.rulesetStatus = 200;
    const ready = c.ready();
    await vi.advanceTimersByTimeAsync(2000);
    await settle();

    await expect(ready).resolves.toBeUndefined();
    expect(c.isEnabled('novo-checkout', { userKey: 'u1' })).toBe(true);
  });

  it('50 s sem nenhum byte no stream contam como queda: liga o polling e reconecta', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { pollIntervalMs: 5000 });
    await c.ready();
    await settle();
    await vi.advanceTimersByTimeAsync(20_000);
    server.state.streams[0]?.push(PING);
    await settle();

    await vi.advanceTimersByTimeAsync(49_999);
    await settle();
    expect(server.state.streams[0]?.aborted).toBe(false);
    server.state.ruleset = ruleset(2, [flag('novo-checkout', { enabled: false })]);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(server.state.streams[0]?.aborted).toBe(true);

    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(server.count(STREAM)).toBe(2);
    expect(c.getRuleset()?.version).toBe(2);
  });

  it('um stream que conecta e não entrega nada não desliga o polling', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    server.state.streamMute = true;
    const c = start(server, { pollIntervalMs: 5000 });
    await c.ready();
    await settle();

    server.state.ruleset = ruleset(2, [flag('novo-checkout', { enabled: false })]);
    await vi.advanceTimersByTimeAsync(5000);
    await settle();

    expect(server.count(STREAM)).toBe(1);
    expect(c.getRuleset()?.version).toBe(2);
  });

  it('se o stream abre e fecha sem entregar nada, o backoff continua crescendo', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    server.state.streamMute = true;
    const c = start(server);
    await c.ready();
    await settle();

    for (const elapsed of [1000, 2000, 4000]) {
      server.state.streams.at(-1)?.end();
      await settle();
      await vi.advanceTimersByTimeAsync(elapsed - 1);
      const before = server.count(STREAM);
      await vi.advanceTimersByTimeAsync(1);
      await settle();
      expect(server.count(STREAM)).toBe(before + 1);
    }
  });

  it('se o stream abre, manda a versão e logo fecha, o backoff também cresce; um que dura volta para 1 s', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server);
    await c.ready();
    await settle();

    const reconnectsAfter = async (ms: number) => {
      server.state.streams.at(-1)?.end();
      await settle();
      const before = server.count(STREAM);
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(server.count(STREAM)).toBe(before);
      await vi.advanceTimersByTimeAsync(1);
      await settle();
      expect(server.count(STREAM)).toBe(before + 1);
    };
    for (const wait of [1000, 2000, 4000, 8000]) await reconnectsAfter(wait);

    await advanceWithPings(server, 20_000);
    for (const wait of [1000, 2000]) await reconnectsAfter(wait);
  });

  it('um GET do polling que termina depois da reconexão não mantém o polling ligado', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { pollIntervalMs: 500 });
    await c.ready();
    await settle();
    server.state.streams[0]?.fail();
    await settle();

    let release!: () => void;
    server.state.rulesetGate = new Promise((resolve) => { release = resolve; });
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(server.count(STREAM)).toBe(2);
    release();
    server.state.rulesetGate = undefined;
    await settle();
    const calls = server.count(RULESET);

    await advanceWithPings(server, 60_000);
    expect(server.count(RULESET)).toBe(calls);
    expect(c.getRuleset()?.version).toBe(1);
  });

  it('ready() rejeita com 401 mesmo quando é chamado depois da falha', async () => {
    const server = fakeServer(ruleset(1, []));
    server.state.rulesetStatus = 401;
    const c = start(server);
    await settle();

    await expect(c.ready()).rejects.toMatchObject({ status: 401 });
  });

  it('close() durante a primeira carga rejeita ready() na hora', async () => {
    const server = fakeServer(ruleset(1, []));
    server.state.rulesetGate = new Promise(() => undefined);
    const c = start(server);
    const ready = c.ready();
    await settle();

    c.close();

    await expect(ready).rejects.toBeInstanceOf(InterruptorError);
    await expect(c.ready()).rejects.toBeInstanceOf(InterruptorError);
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

    await advanceWithPings(server, 60_000);
    expect(server.count(RULESET)).toBe(rulesetCalls);
    expect(c.getRuleset()?.version).toBe(1);
  });

  it('avisa quando o stream conecta, e de novo quando volta de uma queda', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server);
    const onConnect = vi.fn();
    c.on('connect', onConnect);
    await c.ready();
    await settle();
    expect(onConnect).toHaveBeenCalledTimes(1);

    server.state.streamStatus = 503;
    server.state.streams[0]?.fail();
    await settle();
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(onConnect).toHaveBeenCalledTimes(1);

    server.state.streamStatus = 200;
    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    expect(onConnect).toHaveBeenCalledTimes(2);

    await advanceWithPings(server, 40_000);
    expect(onConnect).toHaveBeenCalledTimes(2);
  });

  describe('no navegador, com a aba escondida', () => {
    const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const turn = async (visibilityState: 'visible' | 'hidden') => {
      page.visibilityState = visibilityState;
      page.dispatchEvent(new Event('visibilitychange'));
      await settle();
    };

    beforeEach(() => {
      page.visibilityState = 'visible';
      vi.stubGlobal('document', page);
    });
    afterEach(() => void vi.unstubAllGlobals());

    it('solta o stream, que ocupa uma das 6 conexões do HTTP/1.1, e fica no polling; ao voltar, reconecta na hora', async () => {
      const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
      const c = start(server, { pollIntervalMs: 5000 });
      const onError = vi.fn();
      c.on('error', onError);
      await c.ready();
      await settle();

      await turn('hidden');
      expect(server.state.streams[0]?.aborted).toBe(true);
      server.state.ruleset = ruleset(2, [flag('novo-checkout', { enabled: false })]);
      await vi.advanceTimersByTimeAsync(5000);
      await settle();
      expect(c.getRuleset()?.version).toBe(2);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(server.count(STREAM)).toBe(1);

      server.state.ruleset = ruleset(3, [flag('novo-checkout')]);
      await turn('visible');
      expect(server.count(STREAM)).toBe(2);
      expect(c.getRuleset()?.version).toBe(3);
      const calls = server.count(RULESET);
      await advanceWithPings(server, 60_000);
      expect(server.count(RULESET)).toBe(calls);
      expect(onError).not.toHaveBeenCalled();
    });

    it('se já nasce escondida, carrega as flags e só abre o stream quando aparece', async () => {
      page.visibilityState = 'hidden';
      const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
      const c = start(server);
      await c.ready();
      await settle();
      expect(server.count(STREAM)).toBe(0);
      await turn('visible');
      expect(server.count(STREAM)).toBe(1);
    });

    it('depois do close(), voltar não reconecta', async () => {
      const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
      const c = start(server);
      await c.ready();
      await settle();
      await turn('hidden');
      c.close();
      await turn('visible');
      await vi.advanceTimersByTimeAsync(60_000);
      expect([server.count(STREAM), server.count(RULESET)]).toEqual([1, 1]);
    });
  });

  describe('com muitas janelas abertas', () => {
    const inUse = new Set<string>();
    /** O navegador empresta cada trava a uma janela por vez, até a promessa dela terminar. */
    const locks = {
      async request(name: string, _options: unknown, use: (lock: object | null) => unknown) {
        if (inUse.has(name)) return use(null);
        inUse.add(name);
        try {
          return await use({ name });
        } finally {
          inUse.delete(name);
        }
      },
    };
    const open = async (server: ReturnType<typeof fakeServer>, count: number) => {
      const windows = Array.from({ length: count }, () => start(server, { pollIntervalMs: 5000 }));
      await Promise.all(windows.map((w) => w.ready()));
      await settle();
      return windows;
    };

    beforeEach(() => {
      inUse.clear();
      vi.stubGlobal('navigator', { locks });
    });
    afterEach(() => void vi.unstubAllGlobals());

    it('no navegador, quatro ficam com o stream; as outras ficam no polling e herdam a vaga de quem fecha', async () => {
      vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
      const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
      const windows = await open(server, 5);
      expect(server.count(STREAM)).toBe(4);

      server.state.ruleset = ruleset(2, [flag('novo-checkout', { enabled: false })]);
      await vi.advanceTimersByTimeAsync(5000);
      await settle();
      expect(windows[4]?.getRuleset()?.version).toBe(2);
      expect(server.count(STREAM)).toBe(4);

      windows[0]?.close();
      await vi.advanceTimersByTimeAsync(5000);
      await settle();
      expect(server.count(STREAM)).toBe(5);
    });

    it('se o navegador nega a trava, a janela fica com o stream', async () => {
      vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
      vi.stubGlobal('navigator', { locks: { request: () => Promise.reject(new DOMException('negada', 'SecurityError')) } });
      const server = fakeServer(ruleset(1, []));
      await open(server, 1);
      expect(server.count(STREAM)).toBe(1);
    });

    it('no Node, que também tem navigator.locks, não há limite', async () => {
      const server = fakeServer(ruleset(1, []));
      await open(server, 5);
      expect(server.count(STREAM)).toBe(5);
    });
  });

  it('sorteia a espera entre metade e o total, para os clientes não voltarem todos juntos', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const server = fakeServer(ruleset(1, []));
    const c = start(server);
    await c.ready();
    await settle();

    server.state.streamStatus = 503;
    server.state.rulesetStatus = 503;
    server.state.streams[0]?.end();
    await settle();
    await vi.advanceTimersByTimeAsync(499);
    expect(server.count(STREAM)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(server.count(STREAM)).toBe(2);
    await settle();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(server.count(STREAM)).toBe(3);
  });

  it('um stream que responde outra coisa (a página de um proxy) conta como falha, com backoff', async () => {
    const server = fakeServer(ruleset(1, []));
    server.state.streamType = 'text/html';
    const c = start(server);
    const errors: Error[] = [];
    c.on('error', (error) => errors.push(error));
    await c.ready();
    await settle();

    expect(errors[0]?.message).toContain('text/html');
    expect(server.state.streams[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    await settle();
    expect(server.count(STREAM)).toBe(2);
    await vi.advanceTimersByTimeAsync(1_000);
    await settle();
    expect(server.count(STREAM)).toBe(2);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('pollIntervalMs %s não vira uma rajada de requisições', async (pollIntervalMs) => {
    const server = fakeServer(ruleset(1, []));
    const c = start(server, { streaming: false, pollIntervalMs });
    await c.ready();

    for (let i = 0; i < 20; i++) {
      await vi.advanceTimersByTimeAsync(100);
      await settle(2);
    }
    expect(server.count(RULESET)).toBeLessThanOrEqual(3);
  });

  it('uma flag que não existe devolve o fallback, mesmo com nome de propriedade do JavaScript', async () => {
    const server = fakeServer(ruleset(1, [flag('novo-checkout')]));
    const c = start(server, { streaming: false });
    await c.ready();

    for (const key of ['constructor', 'toString', '__proto__']) {
      expect(c.evaluate(key, {}, true)).toEqual({ value: true, reason: 'FLAG_NOT_FOUND' });
      expect(c.isEnabled(key, {}, true)).toBe(true);
    }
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
