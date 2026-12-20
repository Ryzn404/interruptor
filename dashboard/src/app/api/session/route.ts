import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { API_URL, TOKEN_COOKIE } from "@/lib/server";

export async function POST(request: Request) {
  let credentials: { username?: string; password?: string };
  try {
    credentials = await request.json();
  } catch {
    return NextResponse.json({ detail: "Corpo inválido." }, { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: credentials.username, password: credentials.password }),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ detail: "Não foi possível falar com o servidor." }, { status: 502 });
  }

  if (!upstream.ok) {
    return NextResponse.json({ detail: "Usuário ou senha inválidos." }, { status: upstream.status === 401 ? 401 : upstream.status });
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
