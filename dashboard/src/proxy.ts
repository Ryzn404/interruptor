import { NextResponse, type NextRequest } from "next/server";
import { loginUrl, pageAfterLogin } from "@/lib/next-page";
import { TOKEN_COOKIE } from "@/lib/server";

export function proxy(request: NextRequest) {
  const { pathname, search, origin } = request.nextUrl;
  const loggedIn = request.cookies.has(TOKEN_COOKIE);
  if (pathname === "/login") {
    // Se o servidor não aceitar mais este cookie, o primeiro 401 o apaga e traz a pessoa de volta para cá.
    return loggedIn ? NextResponse.redirect(pageAfterLogin(search, origin)) : NextResponse.next();
  }
  if (!loggedIn) {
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
