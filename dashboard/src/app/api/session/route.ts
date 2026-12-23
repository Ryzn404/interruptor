import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { API_TIMEOUT_MS, API_URL, DEVICE_COOKIE, readBody, TOKEN_COOKIE } from "@/lib/server";

/** O mesmo prazo do token, no servidor. */
const DEVICE_MAX_AGE_S = 90 * 24 * 60 * 60;

/**
 * Endereço de quem está entrando, para o servidor não contar todos os visitantes do painel como um só. O proxy na frente
 * do painel escreve o fim de X-Forwarded-For; sem proxy, o cabeçalho inteiro pode ser do visitante. Só quem publica sabe
 * se há um proxy, e avisa definindo o segredo.
 */
function visitor(request: Request): Record<string, string> {
  const secret = process.env.INTERRUPTOR_PROXY_SECRET?.trim();
  const address = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  if (!secret || !address) return {};
  return { "X-Interruptor-Client-Address": address, "X-Interruptor-Proxy-Secret": secret };
}

export async function POST(request: Request) {
  // Formulário de outro site só consegue enviar text/plain, multipart ou urlencoded.
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ detail: "Use Content-Type: application/json." }, { status: 415 });
  }
  const body = await readBody(request);
  if (body === null) return NextResponse.json({ detail: "O pedido passa de 1 MB." }, { status: 413 });
  let credentials: { username?: string; password?: string };
  try {
    credentials = JSON.parse(body);
  } catch {
    return NextResponse.json({ detail: "Corpo inválido." }, { status: 400 });
  }
  if (!credentials || typeof credentials !== "object") {
    return NextResponse.json({ detail: "Corpo inválido." }, { status: 400 });
  }

  const jar = await cookies();
  const { username, password } = credentials;
  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...visitor(request) },
      body: JSON.stringify({ username, password, deviceToken: jar.get(DEVICE_COOKIE)?.value }),
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch {
    return NextResponse.json({ detail: "Não foi possível falar com o servidor." }, { status: 502 });
  }

  if (upstream.status === 400 || upstream.status === 401) {
    return NextResponse.json({ detail: "Usuário ou senha inválidos." }, { status: upstream.status });
  }
  if (upstream.status === 429) {
    const problem = (await upstream.json().catch(() => null)) as { detail?: string } | null;
    const retryAfter = upstream.headers.get("retry-after");
    return NextResponse.json(
      { detail: problem?.detail ?? "Muitas tentativas. Espere alguns minutos e tente de novo." },
      { status: 429, headers: retryAfter ? { "Retry-After": retryAfter } : {} },
    );
  }
  if (!upstream.ok) {
    return NextResponse.json({ detail: "O servidor não conseguiu fazer o login agora. Tente de novo em instantes." }, { status: 502 });
  }

  const { token, expiresAt, user, deviceToken } = (await upstream.json()) as {
    token: string;
    expiresAt: string;
    user: unknown;
    deviceToken: string;
  };
  const cookie = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" } as const;
  jar.set(TOKEN_COOKIE, token, { ...cookie, path: "/", expires: new Date(expiresAt) });
  // Fica depois de sair: no próximo login, separa este navegador de quem estiver errando a senha da mesma conta.
  jar.set(DEVICE_COOKIE, deviceToken, { ...cookie, path: "/api/session", maxAge: DEVICE_MAX_AGE_S });
  return NextResponse.json({ user });
}

export async function DELETE() {
  const jar = await cookies();
  jar.delete(TOKEN_COOKIE);
  return new NextResponse(null, { status: 204 });
}
