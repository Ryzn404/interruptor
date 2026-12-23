import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { API_TIMEOUT_MS, API_URL, readBody, TOKEN_COOKIE } from "@/lib/server";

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

  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: credentials.username, password: credentials.password }),
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch {
    return NextResponse.json({ detail: "Não foi possível falar com o servidor." }, { status: 502 });
  }

  if (upstream.status === 400 || upstream.status === 401) {
    return NextResponse.json({ detail: "Usuário ou senha inválidos." }, { status: upstream.status });
  }
  if (!upstream.ok) {
    return NextResponse.json({ detail: "O servidor não conseguiu fazer o login agora. Tente de novo em instantes." }, { status: 502 });
  }

  const { token, expiresAt, user } = (await upstream.json()) as { token: string; expiresAt: string; user: unknown };
  const jar = await cookies();
  jar.set(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
  return NextResponse.json({ user });
}

export async function DELETE() {
  const jar = await cookies();
  jar.delete(TOKEN_COOKIE);
  return new NextResponse(null, { status: 204 });
}
