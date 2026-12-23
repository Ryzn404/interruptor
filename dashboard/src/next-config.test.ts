import { expect, it } from "vitest";
import nextConfig from "../next.config";

it("nenhuma página abre dentro de outro site nem conta para fora o endereço do painel", async () => {
  const [{ source, headers }] = (await nextConfig.headers?.()) ?? [];
  expect(source).toBe("/:path*");
  expect(Object.fromEntries(headers.map((h) => [h.key, h.value]))).toEqual({
    "Content-Security-Policy": "frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
});
