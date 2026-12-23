// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { GET, PATCH } from "./backend/[...path]/route";
import { POST } from "./session/route";

const jar = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (jar.token ? { value: jar.token } : undefined),
    set: (_name: string, value: string) => (jar.token = value),
  }),
}));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const login = () =>
  POST(
    new Request("http://painel/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "ana", password: "segredo" }),
    }),
  );
const call = (handler: typeof GET, path: string[], init?: RequestInit) =>
  handler(new Request(`http://painel/api/backend/${path.join("/")}?size=5`, init), { params: Promise.resolve({ path }) });

let api: Mock<typeof fetch>;
beforeEach(() => {
  jar.token = undefined;
  api = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", api);
});
afterEach(() => vi.unstubAllGlobals());

describe("login", () => {
  it("guarda o token num cookie e não o devolve para a página", async () => {
    api.mockResolvedValue(json(200, { token: "jwt", expiresAt: "2030-01-01T00:00:00Z", user: { username: "ana" } }));
    const response = await login();
    expect(jar.token).toBe("jwt");
    expect(await response.text()).not.toContain("jwt");
  });

  it("só culpa a senha quando é a senha", async () => {
    api.mockResolvedValue(json(401, {}));
    expect(await (await login()).json()).toEqual({ detail: "Usuário ou senha inválidos." });

    api.mockResolvedValue(json(500, {}));
    const broken = await login();
    expect(broken.status).toBe(502);
    expect((await broken.json()).detail).toMatch(/O servidor não conseguiu/);
  });

  it("não espera para sempre por um servidor parado", async () => {
    api.mockResolvedValue(json(401, {}));
    await login();
    expect(api.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("proxy da API", () => {
  it("repassa o pedido com o token do cookie", async () => {
    jar.token = "jwt";
    api.mockResolvedValue(json(200, { ok: true }));
    await call(PATCH, ["admin", "projects", "loja"], { method: "PATCH", body: "{}", headers: { "Content-Type": "application/json" } });
    const [url, init] = api.mock.calls[0];
    expect(url).toMatch(/\/api\/admin\/projects\/loja\?size=5$/);
    expect(init).toMatchObject({ method: "PATCH", body: "{}", headers: { Authorization: "Bearer jwt" } });
  });

  it("não alcança o que não é da administração", async () => {
    for (const path of [["sdk", "ruleset"], ["admin", "..", "sdk", "ruleset"], ["auth", "login"], ["admin%2F..%2Fsdk"]]) {
      expect((await call(GET, path)).status).toBe(404);
    }
    expect(api).not.toHaveBeenCalled();
  });

  it("servidor parado ou fora do ar vira 502, sem espera infinita", async () => {
    api.mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    expect((await call(GET, ["admin", "projects"])).status).toBe(502);
    expect(api.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("respostas com chaves de SDK não ficam guardadas, e a sessão vencida apaga o cookie", async () => {
    api.mockResolvedValue(json(401, {}));
    const response = await call(GET, ["auth", "me"]);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toMatch(/interruptor_token=;/);
  });
});
