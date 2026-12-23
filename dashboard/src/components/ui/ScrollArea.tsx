/** Área que rola. Recebe foco, senão quem usa só o teclado não alcança o que ficou de fora. */
export function ScrollArea({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className={`overflow-auto focus-visible:outline-2 focus-visible:outline-emerald-600 ${className}`}>
      {children}
    </div>
  );
}
