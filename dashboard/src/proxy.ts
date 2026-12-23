import { NextResponse, type NextRequest } from "next/server";
import { loginUrl } from "@/lib/next-page";
import { TOKEN_COOKIE } from "@/lib/server";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/login") return NextResponse.next();
  if (!request.cookies.has(TOKEN_COOKIE)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
    }
    return NextResponse.redirect(new URL(loginUrl(pathname + search), request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/session|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
