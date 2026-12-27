"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMe, useProjects } from "@/lib/api";
import { useCentered } from "@/lib/hooks";
import { confirmLeave, leaveTo } from "@/lib/unsaved";
import { Button } from "@/components/ui/Button";
import { MissedFailures } from "@/components/ui/MissedFailures";
import { ErrorNote } from "@/components/ui/Notice";

const SECTIONS = [
  { slug: "flags", label: "Flags" },
  { slug: "audit", label: "Auditoria" },
  { slug: "sdk-keys", label: "Chaves de SDK" },
  { slug: "playground", label: "Playground" },
];

/** Num Suspense: a página inicial é gerada no build, quando ainda não há endereço para ler. */
function SectionLinks({ project, section }: { project: string; section: string }) {
  const env = useSearchParams().get("env");
  const chosen = useCentered<HTMLAnchorElement>(section);
  return SECTIONS.map((s) => {
    const active = section === s.slug;
    return (
      <Link
        key={s.slug}
        ref={active ? chosen : undefined}
        href={`/p/${project}/${s.slug}${env ? `?env=${encodeURIComponent(env)}` : ""}`}
        aria-current={active ? "page" : undefined}
        className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-emerald-600 ${
          active ? "bg-emerald-50 text-emerald-900" : "text-slate-700 hover:bg-slate-100"
        }`}
      >
        {s.label}
      </Link>
    );
  });
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ project?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const { data: me } = useMe();
  const { data: projects } = useProjects();
  const unknown = params.project !== undefined && projects !== undefined && !projects.some((p) => p.key === params.project);
  const project = unknown ? undefined : (params.project ?? projects?.[0]?.key);
  const section = pathname.split("/")[3] ?? "flags";

  const [logoutError, setLogoutError] = useState(false);

  async function logout() {
    if (!confirmLeave()) return;
    setLogoutError(false);
    try {
      const response = await fetch("/api/session", { method: "DELETE" });
      if (!response.ok) throw new Error("logout");
    } catch {
      setLogoutError(true);
      return;
    }
    // Recarga completa: limpa o cache do SWR.
    leaveTo("/login");
  }

  function openProject(key: string) {
    if (confirmLeave()) router.push(`/p/${key}/${SECTIONS.some((s) => s.slug === section) ? section : "flags"}`);
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-slate-200 bg-white md:w-64 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center gap-2 px-5 py-4">
          <span aria-hidden="true" className="inline-block h-3 w-6 rounded-full bg-emerald-600" />
          <span className="text-lg font-semibold">Interruptor</span>
        </div>
        <div className="px-5 pb-3">
          <label htmlFor="project" className="text-xs font-medium text-slate-700">
            Projeto
          </label>
          <select
            id="project"
            value={project ?? ""}
            onChange={(e) => openProject(e.target.value)}
            disabled={!projects?.length}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm pointer-coarse:text-base focus-visible:outline-2 focus-visible:outline-emerald-600"
          >
            {unknown && <option value="">Escolha um projeto</option>}
            {projects?.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <nav aria-label="Principal" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col">
          {project && (
            <Suspense>
              <SectionLinks project={project} section={section} />
            </Suspense>
          )}
        </nav>
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-5 py-3 md:mt-auto">
          <div className="min-w-0 text-sm">
            <p className="truncate font-medium">{me?.username ?? "…"}</p>
            {me && (
              <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
                {me.role === "VIEWER" ? "VIEWER: só leitura" : me.role}
              </span>
            )}
          </div>
          <Button variant="ghost" onClick={logout}>
            Sair
          </Button>
        </div>
        {logoutError && (
          <div className="px-5 pb-3">
            <ErrorNote>Não foi possível sair. Verifique a conexão e tente de novo.</ErrorNote>
          </div>
        )}
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <MissedFailures>{unknown ? <p className="text-sm text-slate-700">Projeto não encontrado. Escolha outro no menu.</p> : children}</MissedFailures>
      </main>
    </div>
  );
}
