// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

const request = (path: string, cookie?: string) =>
  new NextRequest(`http://painel.local${path}`, { headers: cookie ? { cookie } : {} });

describe("proxy", () => {
  it("sem cookie, redireciona páginas para /login", () => {
    const response = proxy(request("/p/loja/flags"));
    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.status).toBeLessThan(400);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/login");
  });

  it("o login sabe para onde voltar", () => {
    const target = (path: string) => new URL(proxy(request(path)).headers.get("location") ?? "").searchParams.get("next");
    expect(target("/p/loja/flags/a?env=staging")).toBe("/p/loja/flags/a?env=staging");
    expect(target("/")).toBeNull();
  });

  it("sem cookie, responde 401 para rotas de API", () => {
    expect(proxy(request("/api/backend/admin/projects")).status).toBe(401);
  });

  it("com cookie, deixa passar", () => {
    const response = proxy(request("/p/loja/flags", "interruptor_token=abc"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("a tela de login passa sem cookie", () => {
    expect(proxy(request("/login")).headers.get("x-middleware-next")).toBe("1");
  });

  it("quem já entrou não vê a tela de login: vai para a página pedida ou para o começo", () => {
    const target = (path: string) => proxy(request(path, "interruptor_token=abc")).headers.get("location");
    expect(target("/login")).toBe("http://painel.local/");
    expect(target("/login?next=%2Fp%2Floja%2Fflags%3Fenv%3Dstaging")).toBe("http://painel.local/p/loja/flags?env=staging");
    expect(target("/login?next=https%3A%2F%2Foutro.site%2Fp")).toBe("http://painel.local/");
  });
});
