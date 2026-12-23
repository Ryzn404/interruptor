import { useEffect } from "react";

let dirtyPage = false;

export const hasUnsaved = () => dirtyPage;
export const confirmLeave = () => !dirtyPage || window.confirm("Há alterações não salvas. Sair sem salvar?");

/** Recarrega em `url`, sem que o navegador repita a pergunta que `confirmLeave` já fez. */
export function leaveTo(url: string) {
  dirtyPage = false;
  window.location.assign(url);
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (dirtyPage) event.preventDefault();
}

function onClick(event: MouseEvent) {
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
  const otherTab = event.ctrlKey || event.metaKey || event.shiftKey || link?.target === "_blank";
  if (link && !otherTab && !confirmLeave()) event.preventDefault();
}

/** O Voltar do navegador. Só dá para segurar onde existe a Navigation API. */
function onNavigate(event: NavigateEvent) {
  if (event.navigationType === "traverse" && event.cancelable && !confirmLeave()) event.preventDefault();
}

/** Enquanto a página tiver uma edição não salva, nada sai dela sem perguntar. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    dirtyPage = true;
    const { navigation } = window as Partial<Window>;
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("click", onClick, true);
    navigation?.addEventListener("navigate", onNavigate);
    return () => {
      dirtyPage = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("click", onClick, true);
      navigation?.removeEventListener("navigate", onNavigate);
    };
  }, [dirty]);
}
