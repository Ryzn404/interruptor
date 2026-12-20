import { describe, expect, it } from "vitest";
import { buildSnippet } from "./snippet";

const opts = { sdkKey: "sdk-production-abc123", baseUrl: "https://flags.exemplo.dev", flagKey: "novo-checkout" };

describe("buildSnippet", () => {
  it("node traz chave, URL e flag reais", () => {
    const s = buildSnippet("node", opts);
    expect(s).toContain("from 'interruptor-sdk'");
    expect(s).toContain("createClient({ sdkKey: 'sdk-production-abc123', baseUrl: 'https://flags.exemplo.dev' })");
    expect(s).toContain("await client.ready()");
    expect(s).toContain("client.isEnabled('novo-checkout', { userKey: 'usuario-42' })");
  });

  it("react usa InterruptorProvider e useFlag", () => {
    const s = buildSnippet("react", opts);
    expect(s).toContain("from 'interruptor-sdk/react'");
    expect(s).toContain("<InterruptorProvider client={client}>");
    expect(s).toContain("useFlag('novo-checkout', { userKey: 'usuario-42' })");
    expect(s).toContain("sdk-production-abc123");
    expect(s).toContain("https://flags.exemplo.dev");
  });
});
