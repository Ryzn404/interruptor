/** Endereço do login que, depois de entrar, volta para `page`. */
export const loginUrl = (page: string) => (page === "/" ? "/login" : `/login?next=${encodeURIComponent(page)}`);

/** Para onde ir depois do login. O endereço pode vir de um link malicioso: só serve se ficar neste site. */
export function pageAfterLogin(search: string, origin: string) {
  const next = new URLSearchParams(search).get("next") ?? "/";
  const url = URL.canParse(next, origin) ? new URL(next, origin) : null;
  return url?.origin === origin ? url.href : `${origin}/`;
}
