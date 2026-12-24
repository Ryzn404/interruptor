import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { loginUrl } from "./next-page";
import { hasUnsaved } from "./unsaved";
import type { AuditPage, Environment, Flag, FlagConfigPatch, Me, Project } from "./types";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string,
  ) {
    super(detail);
    this.name = "ApiError";
  }
}

const GENERIC_ERROR = "Ocorreu um erro inesperado. Tente novamente.";

export async function readDetail(response: Response): Promise<string> {
  const type = response.headers.get("content-type") ?? "";
  if (type.includes("json")) {
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string" && body.detail) return body.detail;
    } catch {
      // corpo inválido: cai na mensagem genérica
    }
  }
  return GENERIC_ERROR;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/backend/${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(0, "Não foi possível falar com o servidor.");
  }
  if (response.status === 401) {
    if (hasUnsaved()) throw new ApiError(401, "Sua sessão terminou. Entre de novo em outra aba e salve outra vez.");
    // Recarga completa: limpa o cache do SWR.
    window.location.assign(loginUrl(window.location.pathname + window.location.search));
    throw new ApiError(401, await readDetail(response));
  }
  if (!response.ok) {
    throw new ApiError(response.status, await readDetail(response));
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

const jsonBody = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const flagsKey = (project: string) => `admin/projects/${project}/flags`;
const flagPath = (project: string, flag: string) => `${flagsKey(project)}/${flag}`;

export function useMe() {
  return useSWR<Me>("auth/me", apiFetch);
}

export function useProjects() {
  return useSWR<Project[]>("admin/projects", apiFetch);
}

export function useFlags(project: string) {
  return useSWR<Flag[]>(flagsKey(project), apiFetch);
}

export function useEnvironments(project: string) {
  return useSWR<Environment[]>(`admin/projects/${project}/environments`, apiFetch);
}

const AUDIT_PAGE_SIZE = 50;

/** Cada página continua do último evento da anterior; trocar `flagKey` recomeça do início. */
export function useAudit(project: string, flagKey?: string) {
  const { data, error, size, setSize, isValidating } = useSWRInfinite<AuditPage>((_index, previous: AuditPage | null) => {
    if (previous && !previous.hasMore) return null;
    const filter = flagKey ? `&flagKey=${encodeURIComponent(flagKey)}` : "";
    const before = previous ? `&before=${previous.items[previous.items.length - 1].id}` : "";
    return `admin/projects/${project}/audit?size=${AUDIT_PAGE_SIZE}${filter}${before}`;
  }, apiFetch);
  return {
    items: data?.flatMap((p) => p.items) ?? [],
    loaded: data !== undefined,
    error,
    hasMore: data?.[data.length - 1]?.hasMore ?? false,
    loadingMore: isValidating && size > (data?.length ?? 0),
    loadMore: () => setSize((data?.length ?? 0) + 1),
  };
}

/** Chaves das flags que aparecem no histórico, inclusive as que já foram apagadas. */
export function useAuditFlags(project: string) {
  return useSWR<string[]>(`admin/projects/${project}/audit/flags`, apiFetch);
}

export function patchFlagConfig(project: string, flag: string, env: string, patch: FlagConfigPatch) {
  return apiFetch<Flag>(`${flagPath(project, flag)}/environments/${env}`, jsonBody("PATCH", patch));
}

export function createFlag(project: string, body: { key: string; name: string; description: string }) {
  return apiFetch<Flag>(flagsKey(project), jsonBody("POST", body));
}

export function deleteFlag(project: string, flag: string) {
  return apiFetch<void>(flagPath(project, flag), { method: "DELETE" });
}

export function rotateSdkKey(project: string, env: string) {
  return apiFetch<Environment>(`admin/projects/${project}/environments/${env}/sdk-key`, { method: "POST" });
}
