import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch } from "./api";

function respond(status: number, body: unknown, contentType = "application/problem+json") {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": contentType },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("apiFetch", () => {
  it("devolve o JSON em caso de sucesso e chama /api/backend", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { ok: true }, "application/json"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiFetch("admin/projects")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith("/api/backend/admin/projects", expect.anything());
  });

  it("lança ApiError com o detail do problem+json", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(403, { title: "Forbidden", detail: "Sem permissão." })));
    const error = (await apiFetch("admin/projects").catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(403);
    expect(error.detail).toBe("Sem permissão.");
  });

  it("usa mensagem genérica quando não há detail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(500, "boom", "text/plain")));
    const error = (await apiFetch("admin/projects").catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(500);
    expect(error.detail).toMatch(/erro/i);
  });

  it("em 401 vai para o login, que volta para a página atual", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(401, { detail: "Token inválido." })));
    const assign = vi.fn();
    vi.stubGlobal("location", { assign, pathname: "/p/loja/flags", search: "?env=staging" });
    await expect(apiFetch("auth/me")).rejects.toBeInstanceOf(ApiError);
    expect(assign).toHaveBeenCalledWith("/login?next=%2Fp%2Floja%2Fflags%3Fenv%3Dstaging");
  });
});
