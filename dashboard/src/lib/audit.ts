import { describeRule } from "./rules";
import type { AuditEvent, Rule } from "./types";

export interface AuditDescription {
  title: string;
  changes: { field: string; before: string; after: string }[];
}

interface ConfigShape {
  enabled?: boolean;
  defaultValue?: boolean;
  rolloutPercentage?: number;
  rules?: Rule[];
}

const asObject = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const rulesText = (rules?: Rule[]) => (rules && rules.length > 0 ? rules.map(describeRule).join("; ") : "nenhuma");
const onOff = (v?: boolean) => (v ? "ligada" : "desligada");

function configChanges(before: ConfigShape, after: ConfigShape) {
  const changes: AuditDescription["changes"] = [];
  if (before.enabled !== after.enabled) {
    changes.push({ field: "Ativada", before: onOff(before.enabled), after: onOff(after.enabled) });
  }
  if (before.rolloutPercentage !== after.rolloutPercentage) {
    changes.push({ field: "Rollout", before: `${before.rolloutPercentage ?? 100}%`, after: `${after.rolloutPercentage ?? 100}%` });
  }
  if (before.defaultValue !== after.defaultValue) {
    changes.push({ field: "Valor padrão", before: String(before.defaultValue ?? false), after: String(after.defaultValue ?? false) });
  }
  if (rulesText(before.rules) !== rulesText(after.rules)) {
    changes.push({ field: "Regras", before: rulesText(before.rules), after: rulesText(after.rules) });
  }
  return changes;
}

/** `envName` traduz a chave do ambiente em nome; sem ele (ou se o ambiente sumiu), mostra a chave. */
export function describeAuditEvent(e: AuditEvent, envName?: (key: string) => string | undefined): AuditDescription {
  const flag = e.flagKey ?? "";
  const env = e.environment ? (envName?.(e.environment) ?? e.environment) : "";
  const before = asObject(e.before);
  const after = asObject(e.after);

  switch (e.action) {
    case "FLAG_CONFIG_UPDATED": {
      const b = before as ConfigShape;
      const a = after as ConfigShape;
      const all = configChanges(b, a);
      if (all.length === 1 && all[0].field === "Ativada") {
        return { title: `${a.enabled ? "ligou" : "desligou"} a flag ${flag} em ${env}`, changes: [] };
      }
      return { title: `alterou a flag ${flag} em ${env}`, changes: all };
    }
    case "FLAG_CREATED":
      return { title: `criou a flag ${flag}`, changes: [] };
    case "FLAG_UPDATED": {
      const changes: AuditDescription["changes"] = [];
      if (before.name !== after.name) changes.push({ field: "Nome", before: String(before.name ?? ""), after: String(after.name ?? "") });
      if (before.description !== after.description) {
        changes.push({ field: "Descrição", before: String(before.description ?? ""), after: String(after.description ?? "") });
      }
      return { title: `editou a flag ${flag}`, changes };
    }
    case "FLAG_DELETED":
      return { title: `apagou a flag ${flag}`, changes: [] };
    case "PROJECT_CREATED":
      return { title: `criou o projeto ${String(after.name ?? after.key ?? "")}`, changes: [] };
    case "PROJECT_UPDATED":
      return {
        title: `renomeou o projeto para ${String(after.name ?? "")}`,
        changes: before.name !== after.name ? [{ field: "Nome", before: String(before.name ?? ""), after: String(after.name ?? "") }] : [],
      };
    case "PROJECT_DELETED":
      return { title: `apagou o projeto ${String(before.name ?? before.key ?? "")}`, changes: [] };
    case "SDK_KEY_ROTATED":
      return {
        title: `girou a chave de SDK de ${env}`,
        changes: [{ field: "Chave", before: String(before.sdkKey ?? ""), after: String(after.sdkKey ?? "") }],
      };
    case "ENVIRONMENT_CREATED":
      return { title: `criou o ambiente ${env}`, changes: [] };
    case "ENVIRONMENT_DELETED":
      return { title: `apagou o ambiente ${env}`, changes: [] };
    default:
      return { title: String(e.action), changes: [] };
  }
}
