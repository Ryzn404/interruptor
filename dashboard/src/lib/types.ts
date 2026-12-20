export type Role = "ADMIN" | "VIEWER";

export interface Me {
  username: string;
  role: Role;
}

export interface EnvironmentSummary {
  key: string;
  name: string;
}

export interface Project {
  key: string;
  name: string;
  createdAt: string;
  environments: EnvironmentSummary[];
}

export interface Environment {
  key: string;
  name: string;
  sdkKey: string;
  version: number;
}

export type Operator = "equals" | "in" | "contains" | "greaterThan" | "lessThan";

export interface Rule {
  attribute: string;
  operator: string;
  values: string[];
}

export interface FlagConfig {
  enabled: boolean;
  defaultValue: boolean;
  rolloutPercentage: number;
  rules: Rule[];
  updatedAt: string;
}

export interface Flag {
  key: string;
  name: string;
  description: string;
  createdAt: string;
  environments: Record<string, FlagConfig>;
}

export type FlagConfigPatch = Partial<Pick<FlagConfig, "enabled" | "defaultValue" | "rolloutPercentage" | "rules">>;

export type AuditAction =
  | "PROJECT_CREATED"
  | "PROJECT_UPDATED"
  | "ENVIRONMENT_CREATED"
  | "ENVIRONMENT_DELETED"
  | "SDK_KEY_ROTATED"
  | "FLAG_CREATED"
  | "FLAG_UPDATED"
  | "FLAG_DELETED"
  | "FLAG_CONFIG_UPDATED";

export interface AuditEvent {
  id: number;
  createdAt: string;
  actor: string;
  action: AuditAction;
  environment: string | null;
  flagKey: string | null;
  before: unknown;
  after: unknown;
}

export interface AuditPage {
  items: AuditEvent[];
  page: number;
  size: number;
  totalItems: number;
}
