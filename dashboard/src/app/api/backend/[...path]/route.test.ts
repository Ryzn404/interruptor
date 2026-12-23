// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "token-do-admin" }) }),
}));

const { GET, PATCH } = await import("./route");

function call(...segments: string[]) {
  return GET(new Request(`http://painel.local/api/backend/${segments.join("/")}`), {
    params: Promise.resolve({ path: segments }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("proxy /api/backend", () => {
  it("repassa rotas admin com o token do cookie", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json([]));
    vi.stubGlobal("fetch", fetchMock);

    const response = await call("admin", "projects");

    expect(response.status).toBe(200);
    // As respostas trazem chaves de SDK.
    expect(response.headers.get("cache-control")).toBe("no-store");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/admin/projects");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-do-admin");
  });

  it.each([
    ["fora da lista", ["actuator", "env"]],
    ["do SDK", ["client", "ruleset"]],
    ["do login", ["auth", "login"]],
    ["com ..", ["admin", "..", "client", "ruleset"]],
    ["com / decodificada dentro de um segmento", ["admin/../../actuator", "env"]],
  ])("devolve 404 sem chamar a API para caminho %s", async (_, segments) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await call(...segments);

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("repassa o corpo e o content-type do PATCH", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await PATCH(
      new Request("http://painel.local/api/backend/admin/projects/loja/flags/a/environments/production", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: true }),
      }),
      { params: Promise.resolve({ path: ["admin", "projects", "loja", "flags", "a", "environments", "production"] }) },
    );

    expect(response.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/admin/projects/loja/flags/a/environments/production");
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe('{"enabled":true}');
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });

  it("recusa com 413 um corpo de mais de 1 MB, sem chamar a API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await PATCH(
      new Request("http://painel.local/api/backend/admin/projects/loja", { method: "PATCH", body: "a".repeat(1_200_000) }),
      { params: Promise.resolve({ path: ["admin", "projects", "loja"] }) },
    );
    expect(response.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("apaga o cookie quando a API responde 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "Token inválido." }), { status: 401, headers: { "content-type": "application/problem+json" } }),
      ),
    );

    const response = await call("auth", "me");

    expect(response.status).toBe(401);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("interruptor_token=;");
    expect(setCookie).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });

  it.each([
    ["não responde", () => Promise.reject(new TypeError("fetch failed"))],
    ["cai no meio da resposta", () => Promise.resolve(new Response(new ReadableStream({ start: (c) => c.error(new TypeError("terminated")) })))],
  ])("vira 502 quando a API %s", async (_, answer) => {
    vi.stubGlobal("fetch", vi.fn(answer));

    const response = await call("admin", "projects");

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ detail: "Não foi possível falar com o servidor." });
  });
});
