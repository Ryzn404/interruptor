import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { API_TIMEOUT_MS, API_URL, readBody, TOKEN_COOKIE } from "@/lib/server";

type Context = { params: Promise<{ path: string[] }> };

function allowed(path: string) {
  return path === "auth/me" || path.startsWith("admin/");
}

async function forward(request: Request, { params }: Context) {
  const { path: segments } = await params;
  // Cada segmento volta codificado: uma "/" decodificada não vira um nível a mais no caminho da API.
  const path = segments.map(encodeURIComponent).join("/");
  if (!allowed(path) || segments.some((segment) => segment === ".." || segment === ".")) {
    return NextResponse.json({ detail: "Não encontrado." }, { status: 404 });
  }

  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const contentType = request.headers.get("content-type");
  if (contentType) headers["Content-Type"] = contentType;

  const hasBody = request.method !== "GET" && request.method !== "DELETE";
  const requestBody = hasBody ? await readBody(request) : undefined;
  if (requestBody === null) return NextResponse.json({ detail: "O pedido passa de 1 MB." }, { status: 413 });
  const search = new URL(request.url).search;
  let upstream: Response;
  let body: ArrayBuffer | null;
  try {
    upstream = await fetch(`${API_URL}/api/${path}${search}`, {
      method: request.method,
      headers,
      body: requestBody,
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    body = [204, 205, 304].includes(upstream.status) ? null : await upstream.arrayBuffer();
  } catch {
    return NextResponse.json({ detail: "Não foi possível falar com o servidor." }, { status: 502 });
  }

  // As respostas trazem chaves de SDK: nada de cópia no navegador ou em proxies.
  const responseHeaders = new Headers({ "cache-control": "no-store" });
  const upstreamType = upstream.headers.get("content-type");
  if (upstreamType) responseHeaders.set("content-type", upstreamType);
  const response = new NextResponse(body, { status: upstream.status, headers: responseHeaders });
  // Token expirado ou revogado: limpa o cookie para o login não entrar em laço.
  if (upstream.status === 401) response.cookies.delete(TOKEN_COOKIE);
  return response;
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
