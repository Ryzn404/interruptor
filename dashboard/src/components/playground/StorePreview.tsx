"use client";

import { useFlag } from "interruptor-sdk/react";
import type { EvaluationContext } from "interruptor-sdk";
import { useState } from "react";

const PRODUCTS = [
  { emoji: "👕", name: "Camiseta Básica", priceCents: 5990, rating: 4.7, reviews: 128 },
  { emoji: "👟", name: "Tênis Urbano", priceCents: 28990, rating: 4.5, reviews: 342 },
  { emoji: "🎒", name: "Mochila Executiva", priceCents: 17900, rating: 4.8, reviews: 76 },
];

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function StorePreview({ context }: { context: EvaluationContext }) {
  const banner = useFlag("banner-promocao", context);
  const dark = useFlag("tema-escuro", context);
  const freeShipping = useFlag("frete-gratis", context);
  const reviews = useFlag("avaliacoes", context);
  const oneClick = useFlag("novo-checkout", context);
  const [cart, setCart] = useState(0);
  const [order, setOrder] = useState<string | null>(null);

  return (
    <div
      data-testid="store"
      className={`overflow-hidden rounded-lg border ${dark ? "border-slate-700 bg-slate-900 text-slate-100" : "border-slate-200 bg-white text-slate-900"}`}
    >
      {banner && (
        <div className="bg-amber-400 px-4 py-2 text-center text-sm font-semibold text-amber-950">
          Promoção de verão: 20% de desconto em tudo!
        </div>
      )}
      <header className={`flex items-center justify-between border-b px-4 py-3 ${dark ? "border-slate-700" : "border-slate-200"}`}>
        <span className="font-semibold">Loja Exemplo</span>
        <span role="status" className={`text-xs ${dark ? "text-slate-300" : "text-slate-600"}`}>
          {oneClick && order ? `Compra simulada: ${order}` : `Carrinho (${cart})`}
        </span>
      </header>
      <ul className="grid gap-4 p-4 grid-cols-2 sm:grid-cols-3">
        {PRODUCTS.map((p) => (
          <li key={p.name} className={`flex flex-col gap-2 rounded-md border p-3 ${dark ? "border-slate-700 bg-slate-800" : "border-slate-200 bg-slate-50"}`}>
            <div aria-hidden="true" className={`flex h-20 items-center justify-center rounded text-4xl ${dark ? "bg-slate-700" : "bg-slate-200"}`}>
              {p.emoji}
            </div>
            <p className="text-sm font-medium">{p.name}</p>
            {reviews && (
              <p className={`text-xs ${dark ? "text-slate-300" : "text-slate-600"}`}>
                <span aria-hidden="true" className="text-amber-500">★★★★★</span> {p.rating.toLocaleString("pt-BR")} ({p.reviews} avaliações)
              </p>
            )}
            <p className="text-base font-semibold">{brl(p.priceCents)}</p>
            {freeShipping && (
              <span className={`w-fit rounded-full px-2 py-0.5 text-xs font-medium ${dark ? "bg-emerald-900 text-emerald-200" : "bg-emerald-100 text-emerald-800"}`}>Frete grátis</span>
            )}
            <button
              type="button"
              onClick={() => (oneClick ? setOrder(p.name) : setCart((n) => n + 1))}
              className={`mt-auto rounded-md px-2 py-2 text-sm leading-tight font-medium text-balance ${
                oneClick ? "bg-emerald-700 text-white hover:bg-emerald-800" : dark ? "bg-slate-600 text-white hover:bg-slate-500" : "bg-slate-800 text-white hover:bg-slate-700"
              }`}
            >
              {oneClick ? "Comprar em 1 clique" : "Adicionar ao carrinho"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
