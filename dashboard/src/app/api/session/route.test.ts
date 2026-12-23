// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ set: vi.fn(), delete: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

const { POST, DELETE } = await import("./route");

const login = (body: string, contentType: string | null = "application/json") =>
  POST(
    new Request("http://painel.local/api/session", {
      method: "POST",
      headers: contentType ? { "content-type": contentType } : {},
      body,
    }),
  );
const credentials = JSON.stringify({ username: "admin", password: "senha" });

beforeEach(() => {
  jar.set.mockClear();
  jar.delete.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("/api/session", () => {
  it("login grava o token em cookie httpOnly", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ token: "jwt-123", expiresAt: "2030-01-01T00:00:00Z", user: { username: "admin", role: "ADMIN" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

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

  it("logout apaga o cookie", async () => {
    const response = await DELETE();
    expect(response.status).toBe(204);
    expect(jar.delete).toHaveBeenCalledWith("interruptor_token");
  });
});
