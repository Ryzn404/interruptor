import { describe, expect, it } from "vitest";
import { describeAuditEvent } from "./audit";
import type { AuditEvent } from "./types";

const cfg = { enabled: false, defaultValue: false, rolloutPercentage: 100, rules: [] as { attribute: string; operator: string; values: string[] }[] };

function event(partial: Partial<AuditEvent>): AuditEvent {
  return {
    id: 1,
    createdAt: "2026-01-01T12:00:00Z",
    actor: "admin",
    action: "FLAG_CONFIG_UPDATED",
    environment: "production",
    flagKey: "novo-checkout",
    before: null,
    after: null,
    ...partial,
  };
}

describe("describeAuditEvent", () => {
  it("ligou a flag quando só enabled muda", () => {
    const r = describeAuditEvent(event({ before: cfg, after: { ...cfg, enabled: true } }));
    expect(r.title).toBe("ligou a flag novo-checkout em production");
    expect(r.changes).toEqual([]);
  });

  it("desligou a flag", () => {
    const r = describeAuditEvent(event({ before: { ...cfg, enabled: true }, after: cfg }));
    expect(r.title).toBe("desligou a flag novo-checkout em production");
  });

  it("mostra rollout, valor padrão e regras como antes e depois", () => {
    const after = {
      ...cfg,
      rolloutPercentage: 30,
      defaultValue: true,
      rules: [{ attribute: "country", operator: "in", values: ["BR", "PT"] }],
    };
    const r = describeAuditEvent(event({ before: cfg, after }));
    expect(r.title).toBe("alterou a flag novo-checkout em production");
    expect(r.changes).toEqual([
      { field: "Rollout", before: "100%", after: "30%" },
      { field: "Valor padrão", before: "false", after: "true" },
      { field: "Regras", before: "nenhuma", after: "country está em BR, PT" },
    ]);
  });

  it("combina ligar com outras mudanças em 'alterou'", () => {
    const r = describeAuditEvent(event({ before: cfg, after: { ...cfg, enabled: true, rolloutPercentage: 10 } }));
    expect(r.title).toBe("alterou a flag novo-checkout em production");
    expect(r.changes.map((c) => c.field)).toEqual(["Ativada", "Rollout"]);
  });

  it("eventos de flag", () => {
    expect(describeAuditEvent(event({ action: "FLAG_CREATED", environment: null })).title).toBe("criou a flag novo-checkout");
    expect(describeAuditEvent(event({ action: "FLAG_UPDATED", environment: null })).title).toBe("editou a flag novo-checkout");
    expect(describeAuditEvent(event({ action: "FLAG_DELETED", environment: null })).title).toBe("apagou a flag novo-checkout");
  });

  it("FLAG_UPDATED mostra mudanças de nome e descrição", () => {
    const r = describeAuditEvent(
      event({ action: "FLAG_UPDATED", before: { key: "a", name: "Velho", description: "" }, after: { key: "a", name: "Novo", description: "" } }),
    );
    expect(r.changes).toEqual([{ field: "Nome", before: "Velho", after: "Novo" }]);
  });

  it("eventos de projeto, ambiente e chave", () => {
    expect(describeAuditEvent(event({ action: "PROJECT_CREATED", flagKey: null, environment: null, after: { key: "loja", name: "Loja" } })).title).toBe("criou o projeto Loja");
    expect(describeAuditEvent(event({ action: "PROJECT_UPDATED", flagKey: null, environment: null, before: { key: "loja", name: "A" }, after: { key: "loja", name: "B" } })).title).toBe("renomeou o projeto para B");
    expect(describeAuditEvent(event({ action: "PROJECT_DELETED", flagKey: null, environment: null, before: { key: "loja", name: "Loja" }, after: null })).title).toBe("apagou o projeto Loja");
    expect(describeAuditEvent(event({ action: "SDK_KEY_ROTATED", flagKey: null })).title).toBe("girou a chave de SDK de production");
    expect(describeAuditEvent(event({ action: "ENVIRONMENT_CREATED", flagKey: null, environment: "qa" })).title).toBe("criou o ambiente qa");
    expect(describeAuditEvent(event({ action: "ENVIRONMENT_DELETED", flagKey: null, environment: "qa" })).title).toBe("apagou o ambiente qa");
  });
});

describe("describeAuditEvent com nomes de ambiente", () => {
  const names = (key: string) => (key === "production" ? "Produção" : undefined);

  it("usa o nome do ambiente quando ele existe", () => {
    const e = event({ before: { enabled: false }, after: { enabled: true } });
    expect(describeAuditEvent(e, names).title).toBe("ligou a flag novo-checkout em Produção");
  });

  it("cai para a chave quando o ambiente não existe mais", () => {
    const e = event({ environment: "staging", before: { enabled: false }, after: { enabled: true } });
    expect(describeAuditEvent(e, names).title).toBe("ligou a flag novo-checkout em staging");
  });
});
