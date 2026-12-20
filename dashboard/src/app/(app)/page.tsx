"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useProjects } from "@/lib/api";
import { ErrorNote, Loading } from "@/components/ui/Notice";

export default function Home() {
  const router = useRouter();
  const { data, error } = useProjects();
  const first = data?.[0]?.key;

  useEffect(() => {
    if (first) router.replace(`/p/${first}/flags`);
  }, [first, router]);

  if (error) return <ErrorNote>Não foi possível carregar os projetos.</ErrorNote>;
  if (data && data.length === 0) return <p className="text-sm text-slate-600">Nenhum projeto ainda. Crie um pela API para começar.</p>;
  return <Loading />;
}
