import { afterEach, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("o next dev atende pelos outros endereços deste computador, não só por localhost", () => {
  expect(nextConfig.allowedDevOrigins).toContain("127.0.0.1");
});

it("aberto pelo IP da rede, o Playground procura o servidor nesse mesmo IP", async () => {
  vi.stubGlobal("location", { hostname: "192.168.0.5" });
  expect((await import("./public-url")).PUBLIC_API_URL).toBe("http://192.168.0.5:8080");
});

it("a variável de ambiente vence", async () => {
  vi.stubEnv("NEXT_PUBLIC_INTERRUPTOR_API_URL", "https://api.exemplo.test");
  expect((await import("./public-url")).PUBLIC_API_URL).toBe("https://api.exemplo.test");
});
