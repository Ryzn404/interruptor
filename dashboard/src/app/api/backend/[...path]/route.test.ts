// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "token-do-admin" }) }),
}));

const { GET } = await import("./route");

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
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/api/admin/projects");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-do-admin");
  });

  it.each([
    ["fora da lista", ["actuator", "env"]],
    ["com ..", ["admin", "..", "client", "ruleset"]],
    ["com / decodificada dentro de um segmento", ["admin/../../actuator", "env"]],
  ])("devolve 404 sem chamar a API para caminho %s", async (_, segments) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await call(...segments);

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
