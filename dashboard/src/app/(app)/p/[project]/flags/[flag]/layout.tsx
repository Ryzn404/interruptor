import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ flag: string }> }): Promise<Metadata> {
  // O título da lista de flags, um nível acima, desliga o modelo do layout raiz para quem está abaixo.
  return { title: { absolute: `${(await params).flag} · Interruptor` } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
