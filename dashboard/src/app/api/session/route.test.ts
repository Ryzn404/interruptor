// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), delete: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

const { POST, DELETE } = await import("./route");

const login = (body: string, contentType: string | null = "application/json", headers: Record<string, string> = {}) =>
  POST(
    new Request("http://painel.local/api/session", {
      method: "POST",
      headers: contentType ? { "content-type": contentType, ...headers } : headers,
      body,
    }),
  );
const credentials = JSON.stringify({ username: "admin", password: "senha" });

const entered = () =>
  Response.json({ token: "jwt-123", expiresAt: "2030-01-01T00:00:00Z", user: { username: "admin", role: "ADMIN" }, deviceToken: "navegador-1" });

beforeEach(() => {
  jar.get.mockReset();
  jar.set.mockClear();
  jar.delete.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("/api/session", () => {
  it("login grava o token em cookie httpOnly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(entered()));

    const response = await login(credentials);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: { username: "admin", role: "ADMIN" } });
    expect(jar.set).toHaveBeenCalledWith(
      "interruptor_token",
      "jwt-123",
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/", expires: new Date("2030-01-01T00:00:00Z") }),
    );
  });

  it("INTERRUPTOR_API_URL com barra no fim não vira erro de senha", async () => {
    vi.stubEnv("INTERRUPTOR_API_URL", "http://api.test/");
    vi.resetModules();
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const route = await import("./route");
    await route.POST(new Request("http://painel.local/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: credentials }));
    expect(fetchMock.mock.calls[0][0]).toBe("http://api.test/api/auth/login");
  });

  it("credencial errada devolve 401 e não grava cookie", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "x" }, { status: 401 })));

    const response = await login(credentials);

    expect(response.status).toBe(401);
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("só culpa a senha quando é a senha", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({}, { status: 401 })).mockResolvedValueOnce(Response.json({}, { status: 500 })));
    expect((await (await login(credentials)).json()).detail).toBe("Usuário ou senha inválidos.");
    const broken = await login(credentials);
    expect(broken.status).toBe(502);
    expect((await broken.json()).detail).toMatch(/O servidor não conseguiu/);
  });

  it("com tentativas demais, repassa o aviso e o tempo de espera em vez de culpar a senha", async () => {
    const detail = "Muitas tentativas com a senha errada. Tente de novo em 12 minutos.";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail }, { status: 429, headers: { "Retry-After": "700" } })));

    const response = await login(credentials);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("700");
    expect(await response.json()).toEqual({ detail });
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("um 429 de outro proxy no caminho também vira um aviso legível", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<h1>Too many requests</h1>", { status: 429 })));

    const response = await login(credentials);

    expect(response.status).toBe(429);
    expect((await response.json()).detail).toBe("Muitas tentativas. Espere alguns minutos e tente de novo.");
  });

  it("com o segredo, informa o endereço que o proxy na frente do painel escreveu", async () => {
    vi.stubEnv("INTERRUPTOR_PROXY_SECRET", "segredo");
    const fetchMock = vi.fn().mockResolvedValue(entered());
    vi.stubGlobal("fetch", fetchMock);

    // O visitante escreve o começo da lista, e o proxy acrescenta no fim o endereço que viu.
    await login(credentials, "application/json", { "x-forwarded-for": "1.1.1.1, 203.0.113.7" });

    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({
      "X-Interruptor-Client-Address": "203.0.113.7",
      "X-Interruptor-Proxy-Secret": "segredo",
    });
  });

  it("sem o segredo, não repassa um endereço que o visitante pode ter inventado", async () => {
    vi.stubEnv("INTERRUPTOR_PROXY_SECRET", "");
    const fetchMock = vi.fn().mockResolvedValue(entered());
    vi.stubGlobal("fetch", fetchMock);

    await login(credentials, "application/json", { "x-forwarded-for": "1.1.1.1" });

    expect(fetchMock.mock.calls[0][1].headers).toEqual({ "Content-Type": "application/json" });
  });

  it("lembra o navegador que entrou, num cookie que só o login recebe", async () => {
    jar.get.mockImplementation((name: string) => (name === "interruptor_device" ? { value: "navegador-0" } : undefined));
    const fetchMock = vi.fn().mockResolvedValue(entered());
    vi.stubGlobal("fetch", fetchMock);

    await login(credentials);

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ username: "admin", password: "senha", deviceToken: "navegador-0" });
    expect(jar.set).toHaveBeenCalledWith(
      "interruptor_device",
      "navegador-1",
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/api/session", maxAge: 90 * 24 * 60 * 60 }),
    );
  });

  it("não espera para sempre por um servidor parado", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    vi.stubGlobal("fetch", fetchMock);
    expect((await login(credentials)).status).toBe(502);
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["text/plain", "text/plain"],
    ["formulário urlencoded", "application/x-www-form-urlencoded"],
    ["multipart", "multipart/form-data; boundary=x"],
    ["sem content-type", null],
  ])("recusa com 415 o login enviado como %s, sem chamar a API", async (_, type) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await login(credentials, type);

    expect(response.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("recusa com 413 um login de mais de 1 MB, sem chamar a API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await login(JSON.stringify({ username: "a".repeat(1_200_000), password: "x" }));
    expect(response.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aceita application/json com charset", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "x" }, { status: 401 })));
    const response = await login(credentials, "application/json; charset=utf-8");
    expect(response.status).toBe(401);
  });

  it("logout apaga a sessão, e o navegador continua lembrado", async () => {
    const response = await DELETE();
    expect(response.status).toBe(204);
    expect(jar.delete.mock.calls).toEqual([["interruptor_token"]]);
  });
});
