import type { ComponentProps } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const styles: Record<Variant, string> = {
  primary: "border border-transparent bg-emerald-700 text-white hover:bg-emerald-800 off:bg-emerald-700/50",
  secondary: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 off:text-slate-400",
  danger: "border border-transparent bg-red-700 text-white hover:bg-red-800 off:bg-red-700/50",
  ghost: "border border-transparent text-slate-700 hover:bg-slate-100 off:text-slate-400",
};

interface ButtonProps extends ComponentProps<"button"> {
  variant?: Variant;
  /** Para o botão que está em uso (salvando, nada a salvar): com `disabled`, o foco do teclado iria para o começo da página. */
  inactive?: boolean;
}

export function Button({
  variant = "secondary",
  className = "",
  type = "button",
  inactive = false,
  onClick,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-disabled={inactive || undefined}
      onClick={inactive ? (event) => event.preventDefault() : onClick}
      className={`inline-flex items-center justify-center rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 off:cursor-not-allowed ${styles[variant]} ${className}`}
      {...props}
    />
  );
}

/** Para chaves e valores comparados letra por letra: o teclado do celular não põe maiúscula nem corrige. */
export const exactText = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const;

/** No toque, a letra tem 16 px: com menos que isso, o Safari do iPhone aproxima a página ao entrar no campo. */
export const inputClass =
  "block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm pointer-coarse:text-base text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-emerald-600 disabled:bg-slate-100 disabled:text-slate-500";
